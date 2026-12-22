/**
 * Settings > Data: import CSV or M-PESA PDF statements, export, and erase.
 *
 * Files are read and PDFs are decrypted in the browser. Only parsed rows are
 * sent to the API.
 */
import { Effect, Schema } from "effect"
import type { View } from "effect/ui"
import { Command, UiSchema } from "effect/ui"
import type { Html } from "effect/ui/html"
import {
	accounts,
	data,
	type Account,
	type ExportTransaction,
	type ImportDataResult,
} from "../data/client"
import { parseDimeCsv } from "../import/csv"
import { buildPdfReport, downloadText, exportFileName, exportToCsv } from "../import/export"
import {
	detectSubscriptions,
	FREQUENCY_OPTIONS,
	isFrequency,
} from "../import/subscriptions"
import { formatCents } from "../import/statement"
import type { ImportRow } from "../import/types"
import { Icon, type IconName } from "../kit/Icon"
import { Button } from "../kit/primitives/Button"
import { CheckboxView, NativeSelect } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert } from "../kit/primitives/EmptyState"
import { Input, Label } from "../kit/primitives/Input"
import { formatCurrency } from "../kit/format"
import { errorMessage } from "./data"

const FILE_INPUT_ID = "plutus-import-file"

const ImportRowSchema = Schema.Struct({
	date: Schema.String,
	note: Schema.String,
	amount: Schema.Number,
	category: Schema.String,
	type: Schema.Literals(["income", "expense"]),
})

const SubscriptionChoice = Schema.Struct({
	name: Schema.String,
	amount: Schema.Number,
	frequency: Schema.Literals(["daily", "weekly", "monthly", "quarterly", "yearly"]),
	rowIndexes: Schema.Array(Schema.Number),
	include: Schema.Boolean,
})
type SubscriptionChoice = typeof SubscriptionChoice.Type

const Reconciliation = Schema.Struct({
	reconciled: Schema.Boolean,
	summaryPaidInCents: Schema.Number,
	summaryPaidOutCents: Schema.Number,
	computedPaidInCents: Schema.Number,
	computedPaidOutCents: Schema.Number,
})

export const DataModel = Schema.Struct({
	dialog: Schema.Literals(["none", "import", "export", "erase"]),
	step: Schema.Literals(["choose", "reading", "password", "preview", "importing", "done"]),
	fileName: Schema.String,
	password: Schema.String,
	passwordError: Schema.NullOr(Schema.String),
	rows: Schema.Array(ImportRowSchema),
	subscriptions: Schema.Array(SubscriptionChoice),
	reconciliation: Schema.NullOr(Reconciliation),
	unmatched: Schema.Number,
	accountId: Schema.String,
	importAccounts: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, currency: Schema.String })),
	error: Schema.NullOr(Schema.String),
	result: Schema.NullOr(
		Schema.Struct({
			imported: Schema.Number,
			skipped: Schema.Number,
			categoriesCreated: Schema.Number,
			subscriptionsCreated: Schema.Number,
			subscriptionsMatched: Schema.Number,
			subscriptionsLinked: Schema.Number,
		}),
	),
	exporting: Schema.NullOr(Schema.Literals(["csv", "pdf"])),
	eraseConfirm: Schema.String,
	erasing: Schema.Boolean,
})
export type DataModel = typeof DataModel.Type

export const DataMessage = UiSchema.TaggedEnum({
	OpenImport: {},
	OpenExport: {},
	OpenErase: {},
	CloseDataDialog: {},
	FileChosen: { name: Schema.String },
	PdfNeedsPassword: { wrong: Schema.Boolean },
	PasswordChanged: { value: Schema.String },
	SubmitPassword: {},
	FileParsed: {
		rows: Schema.Array(ImportRowSchema),
		reconciliation: Schema.NullOr(Reconciliation),
		unmatched: Schema.Number,
		accounts: Schema.Array(Schema.Struct({ id: Schema.String, name: Schema.String, currency: Schema.String })),
		accountId: Schema.String,
	},
	ImportAccountChanged: { value: Schema.String },
	SubscriptionToggled: { index: Schema.Number, checked: Schema.Boolean },
	SubscriptionFrequencyChanged: { index: Schema.Number, value: Schema.String },
	ConfirmImport: {},
	ImportFinished: {
		result: Schema.Struct({
			imported: Schema.Number,
			skipped: Schema.Number,
			categoriesCreated: Schema.Number,
			subscriptionsCreated: Schema.Number,
			subscriptionsMatched: Schema.Number,
			subscriptionsLinked: Schema.Number,
		}),
	},
	DataFailed: { message: Schema.String },
	ExportCsv: {},
	ExportPdf: {},
	ExportFinished: { format: Schema.Literals(["csv", "pdf"]), count: Schema.Number },
	EraseConfirmChanged: { value: Schema.String },
	ConfirmErase: {},
	EraseFinished: {},
})
export type DataMessage = typeof DataMessage.Type

export const initialDataModel = (): DataModel => ({
	dialog: "none",
	step: "choose",
	fileName: "",
	password: "",
	passwordError: null,
	rows: [],
	subscriptions: [],
	reconciliation: null,
	unmatched: 0,
	accountId: "",
	importAccounts: [],
	error: null,
	result: null,
	exporting: null,
	eraseConfirm: "",
	erasing: false,
})

/** Command results are delivered to the Settings page, which handles them as `Data`. */
type ParentDataMessage = { readonly _tag: "Data"; readonly message: DataMessage }
const toParent = (message: DataMessage): ParentDataMessage => ({ _tag: "Data", message })

/** Bytes of the chosen PDF, kept outside the model so a password retry can reuse them. */
let pendingPdf: Uint8Array | null = null

const loadAccounts = async (): Promise<ReadonlyArray<Account>> => (await accounts.list()).accounts

const parsedMessage = async (
	rows: ReadonlyArray<ImportRow>,
	reconciliation: DataModel["reconciliation"],
	unmatched: number,
	defaultAccountId: string | null,
): Promise<ParentDataMessage> => {
	const list = await loadAccounts()
	const preferred =
		list.find((account) => account.id === defaultAccountId)?.id ?? list[0]?.id ?? ""
	return toParent(
		DataMessage.FileParsed({
			rows: [...rows],
			reconciliation,
			unmatched,
			accounts: list.map((account) => ({ id: account.id, name: account.name, currency: account.currency })),
			accountId: preferred,
		}),
	)
}

const readPdf = async (
	bytes: Uint8Array,
	password: string | undefined,
	defaultAccountId: string | null,
): Promise<ParentDataMessage> => {
	const { readStatementPdf } = await import("../import/pdf")
	const outcome = await readStatementPdf(bytes, password)
	switch (outcome._tag) {
		case "NeedsPassword":
			return toParent(DataMessage.PdfNeedsPassword({ wrong: false }))
		case "WrongPassword":
			return toParent(DataMessage.PdfNeedsPassword({ wrong: true }))
		case "Failed":
			return toParent(DataMessage.DataFailed({ message: outcome.message }))
		case "Parsed": {
			if (!outcome.result.ok) return toParent(DataMessage.DataFailed({ message: outcome.result.error }))
			pendingPdf = null
			return parsedMessage(
				outcome.result.rows,
				outcome.result.reconciliation,
				outcome.result.unmatched,
				defaultAccountId,
			)
		}
	}
}

const ReadFile = Command.make(
	"ReadImportFile",
	{ args: { name: Schema.String, defaultAccountId: Schema.NullOr(Schema.String) } },
	({ name, defaultAccountId }) =>
		Effect.promise(async () => {
			try {
				const input = document.getElementById(FILE_INPUT_ID)
				const file = input instanceof HTMLInputElement ? input.files?.[0] : undefined
				if (input instanceof HTMLInputElement) input.value = ""
				if (!file) return toParent(DataMessage.DataFailed({ message: "No file was selected." }))
				const lower = name.toLowerCase()
				if (lower.endsWith(".csv") || file.type === "text/csv") {
					pendingPdf = null
					const parsed = parseDimeCsv(await file.text())
					if (!parsed.ok) return toParent(DataMessage.DataFailed({ message: parsed.error }))
					return await parsedMessage(parsed.rows, null, 0, defaultAccountId)
				}
				if (lower.endsWith(".pdf") || file.type === "application/pdf") {
					pendingPdf = new Uint8Array(await file.arrayBuffer())
					return await readPdf(pendingPdf, undefined, defaultAccountId)
				}
				return toParent(DataMessage.DataFailed({ message: "Choose a CSV file or an M-PESA statement PDF." }))
			} catch (error) {
				return toParent(DataMessage.DataFailed({ message: errorMessage(error) }))
			}
		}),
)

const UnlockPdf = Command.make(
	"UnlockImportPdf",
	{ args: { password: Schema.String, defaultAccountId: Schema.NullOr(Schema.String) } },
	({ password, defaultAccountId }) =>
		Effect.promise(async () => {
			try {
				if (!pendingPdf) return toParent(DataMessage.DataFailed({ message: "Choose the PDF file again." }))
				return await readPdf(pendingPdf, password, defaultAccountId)
			} catch (error) {
				return toParent(DataMessage.DataFailed({ message: errorMessage(error) }))
			}
		}),
)

const RunImport = Command.make(
	"RunImport",
	{
		args: {
			accountId: Schema.String,
			rows: Schema.Array(ImportRowSchema),
			subscriptions: Schema.Array(SubscriptionChoice),
		},
	},
	({ accountId, rows, subscriptions }) =>
		Effect.promise(async () => {
			try {
				const { result } = await data.import({
					accountId,
					rows: [...rows],
					subscriptions: subscriptions
						.filter((subscription) => subscription.include)
						.map(({ name, amount, frequency, rowIndexes }) => ({
							name,
							amount,
							frequency,
							rowIndexes: [...rowIndexes],
						})),
				})
				return toParent(DataMessage.ImportFinished({ result }))
			} catch (error) {
				return toParent(DataMessage.DataFailed({ message: errorMessage(error) }))
			}
		}),
)

let printWindow: Window | null = null

const RunExport = Command.make("RunExport", { args: { format: Schema.Literals(["csv", "pdf"]) } }, ({ format }) =>
	Effect.promise(async () => {
		try {
			const { transactions } = await data.export()
			if (format === "csv") {
				const transfers = transactions.filter((t: ExportTransaction) => t.type === "transfer").length
				downloadText(exportFileName("csv"), exportToCsv(transactions), "text/csv;charset=utf-8")
				return toParent(DataMessage.ExportFinished({ format: "csv", count: transactions.length - transfers }))
			}
			if (!printWindow || printWindow.closed) {
				return toParent(
					DataMessage.DataFailed({
						message: "Your browser blocked the report window. Allow pop-ups for Plutus and try again.",
					}),
				)
			}
			// Reuse the window opened during the click so pop-up blockers allow it.
			printWindow.document.open()
			printWindow.document.write(buildPdfReport(transactions))
			printWindow.document.close()
			return toParent(DataMessage.ExportFinished({ format: "pdf", count: transactions.length }))
		} catch (error) {
			printWindow?.close()
			return toParent(DataMessage.DataFailed({ message: errorMessage(error) }))
		} finally {
			printWindow = null
		}
	}),
)

const RunErase = Command.make("RunErase", {}, () =>
	Effect.promise(async () => {
		try {
			await data.erase()
			return toParent(DataMessage.EraseFinished())
		} catch (error) {
			return toParent(DataMessage.DataFailed({ message: errorMessage(error) }))
		}
	}),
)

export interface DataUpdateContext {
	readonly defaultAccountId: string | null
}

const next = (model: DataModel, commands: ReadonlyArray<unknown> = []) => ({ model, commands })

/** Handles data messages. Returns the next data model and commands to run. */
export const updateData = (
	model: DataModel,
	message: DataMessage,
	context: DataUpdateContext,
): { readonly model: DataModel; readonly commands: ReadonlyArray<unknown> } => {
	switch (message._tag) {
		case "OpenImport":
			pendingPdf = null
			return next({ ...initialDataModel(), dialog: "import" })
		case "OpenExport":
			return next({ ...initialDataModel(), dialog: "export" })
		case "OpenErase":
			return next({ ...initialDataModel(), dialog: "erase" })
		case "CloseDataDialog":
			pendingPdf = null
			return next({ ...model, dialog: "none", password: "", eraseConfirm: "" })
		case "FileChosen":
			return next(
				{ ...model, step: "reading", fileName: message.name, error: null, passwordError: null },
				[ReadFile.make({ name: message.name, defaultAccountId: context.defaultAccountId })],
			)
		case "PdfNeedsPassword":
			return next({
				...model,
				step: "password",
				password: "",
				passwordError: message.wrong ? "That password did not unlock the PDF. Try again." : null,
			})
		case "PasswordChanged":
			return next({ ...model, password: message.value })
		case "SubmitPassword":
			if (!model.password) return next({ ...model, passwordError: "Enter the PDF password." })
			return next({ ...model, step: "reading", password: "", passwordError: null }, [
				UnlockPdf.make({ password: model.password, defaultAccountId: context.defaultAccountId }),
			])
		case "FileParsed":
			return next({
				...model,
				step: "preview",
				password: "",
				rows: message.rows,
				subscriptions: detectSubscriptions(message.rows).map((subscription) => ({
					...subscription,
					rowIndexes: [...subscription.rowIndexes],
					include: true,
				})),
				reconciliation: message.reconciliation,
				unmatched: message.unmatched,
				importAccounts: message.accounts,
				accountId: message.accountId,
			})
		case "ImportAccountChanged":
			return next({ ...model, accountId: message.value })
		case "SubscriptionToggled":
			return next({
				...model,
				subscriptions: model.subscriptions.map((subscription, index) =>
					index === message.index ? { ...subscription, include: message.checked } : subscription,
				),
			})
		case "SubscriptionFrequencyChanged":
			return next({
				...model,
				subscriptions: model.subscriptions.map((subscription, index) =>
					index === message.index && isFrequency(message.value)
						? { ...subscription, frequency: message.value }
						: subscription,
				),
			})
		case "ConfirmImport":
			if (!model.accountId) return next({ ...model, error: "Choose the account to import into." })
			return next({ ...model, step: "importing", error: null }, [
				RunImport.make({
					accountId: model.accountId,
					rows: model.rows,
					subscriptions: model.subscriptions,
				}),
			])
		case "ImportFinished":
			return next({ ...model, step: "done", result: message.result satisfies ImportDataResult })
		case "DataFailed":
			return next({
				...model,
				error: message.message,
				step: model.step === "reading" || model.step === "importing" ? (model.step === "importing" ? "preview" : "choose") : model.step,
				exporting: null,
				erasing: false,
			})
		case "ExportCsv":
			return next({ ...model, exporting: "csv", error: null }, [RunExport.make({ format: "csv" })])
		case "ExportPdf":
			// Open the window inside the click so the browser treats it as user-initiated.
			printWindow = window.open("", "_blank")
			if (printWindow) {
				printWindow.document.write("<p style=\"font-family:sans-serif\">Preparing your report…</p>")
			}
			return next({ ...model, exporting: "pdf", error: null }, [RunExport.make({ format: "pdf" })])
		case "ExportFinished":
			return next({ ...model, dialog: "none", exporting: null })
		case "EraseConfirmChanged":
			return next({ ...model, eraseConfirm: message.value })
		case "ConfirmErase":
			if (model.eraseConfirm !== "ERASE") return next(model)
			return next({ ...model, erasing: true, error: null }, [RunErase.make()])
		case "EraseFinished":
			return next(initialDataModel())
	}
}

/** Status text shown on the Settings page after an export. */
export const exportMessage = (format: "csv" | "pdf", count: number): string =>
	format === "csv"
		? `Exported ${plural(count, "transaction")} to CSV.`
		: "The report opened in a new tab. Choose Save as PDF in the print dialog."

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

const explainer = <M>(h: Html.H<M>, icon: IconName, title: string, description: string) =>
	h.div.class("flex items-start gap-3").children(
		h.div
			.class(
				"flex size-10 shrink-0 items-center justify-center rounded-xl border bg-background text-foreground shadow-xs",
			)
			.children(Icon(h, { name: icon, className: "size-5" })),
		h.div.children(
			h.p.class("font-semibold").children(title),
			h.p.class("text-muted-foreground text-sm").children(description),
		),
	)

const importContent = <M>(h: Html.H<M>, model: DataModel, toMessage: (message: DataMessage) => M) => {
	switch (model.step) {
		case "choose":
			return [
				h.p
					.class("text-muted-foreground")
					.children(
						"Bring in your history from a spreadsheet, another app, or an M-PESA statement PDF. Plutus reads CSV files and works out the columns for you.",
					),
				h.div
					.class("flex flex-col gap-4")
					.children(
						explainer(h, "calendar", "Date", "Any common format, with or without a time."),
						explainer(h, "currency-dollar", "Amount", "Currency symbols, separators and negative amounts are fine."),
						explainer(h, "squares-four", "Category", "Matched to your categories, or created for you."),
						explainer(h, "note-pencil", "Note", "Optional."),
					),
				model.error ? Alert(h, { tone: "error", message: model.error }) : null,
			]
		case "reading":
			return [
				h.div
					.class("flex items-center gap-2 text-muted-foreground")
					.children(
						h.div.class("animate-spin").children(Icon(h, { name: "spinner" })),
						`Reading ${model.fileName || "file"}…`,
					),
			]
		case "password":
			return [
				h.form
					.class("flex flex-col gap-3")
					.on("submit", toMessage(DataMessage.SubmitPassword()))
					.children(
						h.p
							.class("text-muted-foreground")
							.children(
								`${model.fileName} is password protected. Enter its password to unlock it. The password and the file stay on this device.`,
							),
						Label(h, { for: "pdf-password" }, ["PDF password"]),
						Input(h, {
							name: "pdf-password",
							id: "pdf-password",
							type: "password",
							value: model.password,
							onInput: (value) => toMessage(DataMessage.PasswordChanged({ value })),
						}).attrs({ autocomplete: "off", autocapitalize: "off", spellcheck: "false", autofocus: "" }),
						model.passwordError ? Alert(h, { tone: "error", message: model.passwordError }) : null,
						h.button.attrs({ type: "submit", class: "hidden", tabindex: "-1", "aria-hidden": "true" }),
					),
			]
		case "preview":
		case "importing": {
			const income = model.rows.filter((row) => row.type === "income")
			const expenses = model.rows.filter((row) => row.type === "expense")
			const sum = (rows: ReadonlyArray<ImportRow>) => rows.reduce((total, row) => total + row.amount, 0)
			const account = model.importAccounts.find((item) => item.id === model.accountId)
			const currency = account?.currency ?? "KES"
			const reconciliation = model.reconciliation
			return [
				h.div
					.class("grid grid-cols-2 gap-3")
					.children(
						h.div
							.class("rounded-lg border p-3")
							.children(
								h.p.class("text-muted-foreground text-xs").children(`Income · ${plural(income.length, "row")}`),
								h.p.class("font-semibold text-success").children(formatCurrency(sum(income), currency)),
							),
						h.div
							.class("rounded-lg border p-3")
							.children(
								h.p.class("text-muted-foreground text-xs").children(`Expenses · ${plural(expenses.length, "row")}`),
								h.p.class("font-semibold text-destructive").children(formatCurrency(sum(expenses), currency)),
							),
					),
				reconciliation
					? Alert(h, {
							tone: reconciliation.reconciled ? "success" : "info",
							message: reconciliation.reconciled
								? `Totals match the statement summary. Paid in ${formatCents(reconciliation.summaryPaidInCents)}, paid out ${formatCents(reconciliation.summaryPaidOutCents)}.`
								: `Totals differ from the statement summary. Read paid in ${formatCents(reconciliation.computedPaidInCents)} of ${formatCents(reconciliation.summaryPaidInCents)}, paid out ${formatCents(reconciliation.computedPaidOutCents)} of ${formatCents(reconciliation.summaryPaidOutCents)}.`,
						})
					: null,
				model.unmatched > 0
					? h.p
							.class("text-muted-foreground text-sm")
							.children(`${plural(model.unmatched, "transaction")} matched no category rule and went to Other.`)
					: null,
				model.importAccounts.length > 0
					? h.div
							.class("flex flex-col gap-2")
							.children(
								Label(h, { for: "import-account" }, ["Import into account"]),
								NativeSelect(h, {
									name: "import-account",
									value: model.accountId,
									options: model.importAccounts.map((item) => ({
										value: item.id,
										label: `${item.name} (${item.currency})`,
									})),
									disabled: model.step === "importing",
									onChange: (value) => toMessage(DataMessage.ImportAccountChanged({ value })),
								}),
							)
					: Alert(h, {
							tone: "error",
							message: "Create an account on the Accounts page before importing.",
						}),
				model.subscriptions.length > 0
					? h.div
							.class("flex flex-col gap-2")
							.children(
								h.p.class("font-medium").children(`Detected subscriptions (${model.subscriptions.length})`),
								h.p
									.class("text-muted-foreground text-sm")
									.children("Untick any that are not subscriptions. Ticked ones are added and linked to their charges."),
								h.div
									.class("flex max-h-56 flex-col gap-3 overflow-y-auto rounded-lg border p-3")
									.children(
										model.subscriptions.map((subscription, index) =>
											h.div
												.key(subscription.name)
												.class("flex items-center justify-between gap-3")
												.children(
													CheckboxView(h, {
														key: `subscription-${index}`,
														checked: subscription.include,
														label: subscription.name,
														description: `${formatCurrency(subscription.amount, currency)} · ${plural(subscription.rowIndexes.length, "charge")}`,
														onToggle: (checked) =>
															toMessage(DataMessage.SubscriptionToggled({ index, checked })),
													}),
													h.div.class("w-32 shrink-0").children(
														NativeSelect(h, {
															name: `subscription-frequency-${index}`,
															value: subscription.frequency,
															options: FREQUENCY_OPTIONS,
															disabled: !subscription.include || model.step === "importing",
															onChange: (value) =>
																toMessage(
																	DataMessage.SubscriptionFrequencyChanged({ index, value }),
																),
														}),
													),
												),
										),
									),
							)
					: null,
				h.p
					.class("text-muted-foreground text-xs")
					.children("Transactions already in the account with the same date, amount and note are skipped."),
				model.error ? Alert(h, { tone: "error", message: model.error }) : null,
			]
		}
		case "done": {
			const result = model.result
			if (!result) return []
			const subscriptionCount = result.subscriptionsCreated + result.subscriptionsMatched
			return [
				Alert(h, {
					tone: "success",
					message: `Imported ${plural(result.imported, "transaction")}.`,
				}),
				h.ul
					.class("flex list-disc flex-col gap-1 pl-5 text-muted-foreground text-sm")
					.children(
						h.li.children(`${plural(result.skipped, "duplicate")} skipped`),
						h.li.children(
							`${result.categoriesCreated} ${result.categoriesCreated === 1 ? "category" : "categories"} created`,
						),
						subscriptionCount > 0
							? h.li.children(
									`${plural(result.subscriptionsCreated, "subscription")} added, ${result.subscriptionsMatched} matched to existing ones, ${plural(result.subscriptionsLinked, "charge")} linked`,
								)
							: null,
					),
			]
		}
	}
}

const importFooter = <M>(h: Html.H<M>, model: DataModel, toMessage: (message: DataMessage) => M) => {
	const close = Button(h, { variant: "outline" }, [model.step === "done" ? "Done" : "Cancel"]).on(
		"click",
		toMessage(DataMessage.CloseDataDialog()),
	)
	switch (model.step) {
		case "choose":
			return [
				h.a
					.attrs({
						href: "/sample-import.csv",
						download: "sample-import.csv",
						class:
							"inline-flex h-8 items-center justify-center rounded-lg bg-muted px-3 font-medium text-sm hover:bg-muted/80",
					})
					.children("Get a Sample File"),
				h.label
					.attrs({
						for: FILE_INPUT_ID,
						class:
							"inline-flex h-8 cursor-pointer items-center justify-center rounded-lg bg-primary px-3 font-medium text-primary-foreground text-sm hover:bg-primary/80",
					})
					.children("Choose CSV or PDF File"),
				h.input
					.attrs({
						id: FILE_INPUT_ID,
						type: "file",
						accept: ".csv,.pdf,text/csv,application/pdf",
						class: "sr-only",
						tabindex: "-1",
					})
					.on("change", ((event: { readonly target?: EventTarget | null }) => {
						const target = event.target ?? document.getElementById(FILE_INPUT_ID)
						const name = target instanceof HTMLInputElement ? (target.files?.[0]?.name ?? "") : ""
						return toMessage(DataMessage.FileChosen({ name }))
					}) as never),
				close,
			]
		case "password":
			return [
				close,
				Button(h, { disabled: model.password.length === 0 }, ["Unlock"]).on(
					"click",
					toMessage(DataMessage.SubmitPassword()),
				),
			]
		case "preview":
		case "importing":
			return [
				close,
				Button(
					h,
					{ disabled: model.step === "importing" || !model.accountId || model.rows.length === 0 },
					[model.step === "importing" ? "Importing…" : `Import ${plural(model.rows.length, "transaction")}`],
				).on("click", toMessage(DataMessage.ConfirmImport())),
			]
		case "reading":
		case "done":
			return [close]
	}
}

export const dataDialogs = <M>(
	h: Html.H<M>,
	model: DataModel,
	toMessage: (message: DataMessage) => M,
): View.Content<M>[] => [
	DialogView(h, {
		key: "import-data",
		open: model.dialog === "import",
		title: "Import Transactions",
		className: "sm:max-w-lg",
		onClose: toMessage(DataMessage.CloseDataDialog()),
		content: h.div.class("flex flex-col gap-4").children(...importContent(h, model, toMessage)),
		footer: importFooter(h, model, toMessage),
	}),
	DialogView(h, {
		key: "export-data",
		open: model.dialog === "export",
		title: "Export Transactions",
		description: "Download all your transactions as a CSV file or save them as a PDF report.",
		onClose: toMessage(DataMessage.CloseDataDialog()),
		content: model.error
			? Alert(h, { tone: "error", message: model.error })
			: h.p
					.class("text-muted-foreground text-sm")
					.children(
						"The CSV uses the same Date, Note, Amount, Category and Type columns as the import file. The PDF opens a report that you can save from the print dialog.",
					),
		footer: [
			Button(h, { variant: "outline" }, ["Cancel"]).on("click", toMessage(DataMessage.CloseDataDialog())),
			Button(h, { variant: "outline", disabled: model.exporting !== null }, [
				Icon(h, { name: "download" }),
				model.exporting === "pdf" ? "Preparing…" : "Export as PDF",
			]).on("click", toMessage(DataMessage.ExportPdf())),
			Button(h, { disabled: model.exporting !== null }, [
				Icon(h, { name: "download" }),
				model.exporting === "csv" ? "Exporting…" : "Export as CSV",
			]).on("click", toMessage(DataMessage.ExportCsv())),
		],
	}),
	DialogView(h, {
		key: "erase-data",
		open: model.dialog === "erase",
		title: "Erase all data",
		description:
			"This permanently deletes your transactions, subscriptions, accounts, categories, goals, investments, notifications and activity. Your login stays. This cannot be undone.",
		onClose: toMessage(DataMessage.CloseDataDialog()),
		content: h.div
			.class("flex flex-col gap-2")
			.children(
				Label(h, { for: "erase-confirm" }, ["Type ERASE to confirm"]),
				Input(h, {
					name: "erase-confirm",
					id: "erase-confirm",
					value: model.eraseConfirm,
					placeholder: "ERASE",
					onInput: (value) => toMessage(DataMessage.EraseConfirmChanged({ value })),
				}).attrs({ autocomplete: "off" }),
				model.error ? Alert(h, { tone: "error", message: model.error }) : null,
			),
		footer: [
			Button(h, { variant: "outline" }, ["Cancel"]).on("click", toMessage(DataMessage.CloseDataDialog())),
			Button(h, { variant: "destructive", disabled: model.eraseConfirm !== "ERASE" || model.erasing }, [
				model.erasing ? "Erasing…" : "Erase all data",
			]).on("click", toMessage(DataMessage.ConfirmErase())),
		],
	}),
]

export const dataActions = <M>(h: Html.H<M>, toMessage: (message: DataMessage) => M) =>
	h.div
		.class("flex flex-col gap-3")
		.children(
			h.div
				.class("flex items-center justify-between gap-4")
				.children(
					h.div.children(
						h.p.class("font-medium text-sm").children("Import transactions"),
						h.p.class("text-muted-foreground text-sm").children("From a CSV file or an M-PESA statement PDF"),
					),
					Button(h, { variant: "outline" }, [Icon(h, { name: "arrow-down-right" }), "Import"]).on(
						"click",
						toMessage(DataMessage.OpenImport()),
					),
				),
			h.div
				.class("flex items-center justify-between gap-4")
				.children(
					h.div.children(
						h.p.class("font-medium text-sm").children("Export transactions"),
						h.p.class("text-muted-foreground text-sm").children("Download as CSV or save as PDF"),
					),
					Button(h, { variant: "outline" }, [Icon(h, { name: "download" }), "Export"]).on(
						"click",
						toMessage(DataMessage.OpenExport()),
					),
				),
			h.div
				.class("flex items-center justify-between gap-4")
				.children(
					h.div.children(
						h.p.class("font-medium text-sm").children("Erase all data"),
						h.p.class("text-muted-foreground text-sm").children("Delete all financial data and keep your login"),
					),
					Button(h, { variant: "destructive" }, [Icon(h, { name: "trash" }), "Erase all data"]).on(
						"click",
						toMessage(DataMessage.OpenErase()),
					),
				),
		)
