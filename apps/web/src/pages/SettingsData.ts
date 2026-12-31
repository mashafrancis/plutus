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
import { accounts, categories, data, type Account, type ExportTransaction, type ImportDataResult } from "../data/client"
import type { ImportType, StatementDraft } from "../import/types"
import type { ExportPeriod } from "../import/export"
import { NativeSelect } from "../kit/primitives/Controls"
import { Field } from "../kit/primitives/Input"
import { Icon } from "../kit/Icon"
import { Button } from "../kit/primitives/Button"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert } from "../kit/primitives/EmptyState"
import { Input, Label } from "../kit/primitives/Input"
import { errorMessage } from "./data"

export const FILE_INPUT_ID = "plutus-import-file"

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

type ImportUi = typeof import("./SettingsImport")
type ImportRuntime = {
	readonly parseCsv: typeof import("../import/csv").parseCsv
	readonly matchAccount: typeof import("../import/suggest").matchAccount
	readonly detectSubscriptions: typeof import("../import/subscriptions").detectSubscriptions
	readonly isFrequency: typeof import("../import/subscriptions").isFrequency
}

let importUi: ImportUi | null = null
let importRuntime: ImportRuntime | null = null

const loadImportRuntime = async (): Promise<ImportRuntime> => {
	if (importRuntime) return importRuntime
	const [csv, suggest, subscriptions] = await Promise.all([
		import("../import/csv"),
		import("../import/suggest"),
		import("../import/subscriptions"),
	])
	importRuntime = {
		parseCsv: csv.parseCsv,
		matchAccount: suggest.matchAccount,
		detectSubscriptions: subscriptions.detectSubscriptions,
		isFrequency: subscriptions.isFrequency,
	}
	return importRuntime
}

const LoadImportUi = Command.make("LoadImportUi", {}, () =>
	Effect.promise(async () => {
		try {
			await loadImportRuntime()
			importUi = await import("./SettingsImport")
			return toParent(DataMessage.ImportUiReady())
		} catch (error) {
			return toParent(DataMessage.DataFailed({ message: errorMessage(error) }))
		}
	}),
)

const ImportRowSchema = Schema.Struct({
	date: Schema.String,
	note: Schema.String,
	amount: Schema.Number,
	category: Schema.String,
	type: Schema.Literals(["income", "expense", "deposit", "withdrawal"]),
})

export const NEW_ACCOUNT = "__new__"
export const NO_FUNDING = "__none__"

const AccountTypeSchema = Schema.Literals(["checking", "savings", "credit", "cash", "investment"])

const ImportAccount = Schema.Struct({
	id: Schema.String,
	name: Schema.String,
	currency: Schema.String,
	type: AccountTypeSchema,
})

const SourceSchema = Schema.Struct({
	institution: Schema.NullOr(Schema.String),
	currency: Schema.NullOr(Schema.String),
	suggestedType: AccountTypeSchema,
	suggestedName: Schema.NullOr(Schema.String),
})

const GroupEdit = Schema.Struct({
	key: Schema.String,
	category: Schema.String,
	type: Schema.Literals(["income", "expense", "deposit", "withdrawal"]),
})

const ImportResultSchema = Schema.Struct({
	imported: Schema.Number,
	skipped: Schema.Number,
	categoriesCreated: Schema.Number,
	subscriptionsCreated: Schema.Number,
	subscriptionsMatched: Schema.Number,
	subscriptionsLinked: Schema.Number,
	accountId: Schema.String,
	accountName: Schema.String,
	accountCreated: Schema.Boolean,
	openingBalanceApplied: Schema.Boolean,
	transfersMatched: Schema.Number,
	transfersCreated: Schema.Number,
	holdingUpdated: Schema.Boolean,
	balance: Schema.Number,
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
	detail: Schema.String,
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
	/** An account id, or NEW_ACCOUNT to create `newAccountName`. */
	accountId: Schema.String,
	importAccounts: Schema.Array(ImportAccount),
	newAccountName: Schema.String,
	newAccountType: AccountTypeSchema,
	source: Schema.NullOr(SourceSchema),
	openingBalance: Schema.NullOr(Schema.Number),
	closingBalance: Schema.NullOr(Schema.Number),
	asOf: Schema.NullOr(Schema.String),
	fundingAccountId: Schema.String,
	groupEdits: Schema.Array(GroupEdit),
	categoryNames: Schema.Array(Schema.Struct({ name: Schema.String, type: Schema.Literals(["income", "expense"]) })),
	error: Schema.NullOr(Schema.String),
	result: Schema.NullOr(ImportResultSchema),
	exporting: Schema.NullOr(Schema.Literals(["csv", "pdf"])),
	exportPeriod: Schema.Literals(["all", "year", "month"]),
	importUiReady: Schema.Boolean,
	eraseConfirm: Schema.String,
	erasing: Schema.Boolean,
})
export type DataModel = typeof DataModel.Type

export const DataMessage = UiSchema.TaggedEnum({
	OpenImport: {},
	ImportUiReady: {},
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
		accounts: Schema.Array(ImportAccount),
		accountId: Schema.String,
		newAccountName: Schema.String,
		newAccountType: AccountTypeSchema,
		source: Schema.NullOr(SourceSchema),
		openingBalance: Schema.NullOr(Schema.Number),
		closingBalance: Schema.NullOr(Schema.Number),
		asOf: Schema.NullOr(Schema.String),
		fundingAccountId: Schema.String,
		categoryNames: Schema.Array(Schema.Struct({ name: Schema.String, type: Schema.Literals(["income", "expense"]) })),
	},
	ImportAccountChanged: { value: Schema.String },
	NewAccountNameChanged: { value: Schema.String },
	NewAccountTypeChanged: { value: Schema.String },
	FundingAccountChanged: { value: Schema.String },
	GroupCategoryChanged: { key: Schema.String, value: Schema.String },
	GroupTypeChanged: { key: Schema.String, value: Schema.String },
	SubscriptionToggled: { index: Schema.Number, checked: Schema.Boolean },
	SubscriptionFrequencyChanged: { index: Schema.Number, value: Schema.String },
	ConfirmImport: {},
	ImportFinished: { result: ImportResultSchema },
	DataFailed: { message: Schema.String },
	ExportCsv: {},
	ExportPdf: {},
	ExportPeriodChanged: { value: Schema.String },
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
	newAccountName: "",
	newAccountType: "checking",
	source: null,
	openingBalance: null,
	closingBalance: null,
	asOf: null,
	fundingAccountId: NO_FUNDING,
	groupEdits: [],
	categoryNames: [],
	error: null,
	result: null,
	exporting: null,
	exportPeriod: "all",
	importUiReady: false,
	eraseConfirm: "",
	erasing: false,
})

/** Command results are delivered to the Settings page, which handles them as `Data`. */
type ParentDataMessage = { readonly _tag: "Data"; readonly message: DataMessage }
const toParent = (message: DataMessage): ParentDataMessage => ({ _tag: "Data", message })

/** Bytes of the chosen PDF, kept outside the model so a password retry can reuse them. */
let pendingPdf: Uint8Array | null = null

const loadAccounts = async (): Promise<ReadonlyArray<Account>> => (await accounts.list()).accounts

const isAccountType = (value: string): value is DataModel["newAccountType"] =>
	["checking", "savings", "credit", "cash", "investment"].includes(value)

const parsedMessage = async (draft: StatementDraft, defaultAccountId: string | null): Promise<ParentDataMessage> => {
	const [list, categoryList] = await Promise.all([
		loadAccounts(),
		categories.list().then(
			(response) => response.categories,
			() => [],
		),
	])
	const { source } = draft
	const matched = (await loadImportRuntime()).matchAccount(source, list)
	const fallback = list.find((account) => account.id === defaultAccountId)?.id ?? list[0]?.id ?? NEW_ACCOUNT
	let accountId = fallback
	if (matched) accountId = matched.id
	else if (source.suggestedName && source.suggestedType === "investment") accountId = NEW_ACCOUNT
	else if (source.institution === "M-PESA") {
		accountId = list.find((account) => /m-?pesa/i.test(account.name))?.id ?? fallback
	}

	const categoryNames = new Map<string, { name: string; type: "income" | "expense" }>()
	for (const category of categoryList) {
		categoryNames.set(`${category.type}:${category.name.toLowerCase()}`, {
			name: category.name,
			type: category.type,
		})
	}

	return toParent(
		DataMessage.FileParsed({
			rows: [...draft.rows],
			reconciliation: draft.reconciliation,
			unmatched: draft.unmatched,
			accounts: list.map((account) => ({
				id: account.id,
				name: account.name,
				currency: account.currency,
				type: account.type,
			})),
			accountId,
			newAccountName: source.suggestedName ?? "",
			newAccountType: source.suggestedType,
			source: {
				institution: source.institution,
				currency: source.currency,
				suggestedType: source.suggestedType,
				suggestedName: source.suggestedName,
			},
			openingBalance: draft.openingBalance,
			closingBalance: draft.closingBalance,
			asOf: draft.asOf,
			fundingAccountId: NO_FUNDING,
			categoryNames: [...categoryNames.values()],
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
			return parsedMessage(outcome.result.draft, defaultAccountId)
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
					const parsed = (await loadImportRuntime()).parseCsv(await file.text())
					if (!parsed.ok) return toParent(DataMessage.DataFailed({ message: parsed.error }))
					return await parsedMessage(parsed.draft, defaultAccountId)
				}
				if (lower.endsWith(".pdf") || file.type === "application/pdf") {
					pendingPdf = new Uint8Array(await file.arrayBuffer())
					return await readPdf(pendingPdf, undefined, defaultAccountId)
				}
				return toParent(DataMessage.DataFailed({ message: "Choose a CSV file or a statement PDF." }))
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

export const groupKey = (row: { readonly note: string; readonly type: string }): string =>
	`${row.type}:${row.note.trim().toLowerCase()}`

const isImportType = (value: string): value is ImportType =>
	value === "income" || value === "expense" || value === "deposit" || value === "withdrawal"

/** Applies the category and kind edits made per group in the preview. */
export const applyGroupEdits = (
	rows: ReadonlyArray<typeof ImportRowSchema.Type>,
	edits: ReadonlyArray<typeof GroupEdit.Type>,
): Array<typeof ImportRowSchema.Type> =>
	rows.map((row) => {
		const edit = edits.find((item) => item.key === groupKey(row))
		if (!edit) return row
		return { ...row, category: edit.category.trim() || row.category, type: edit.type }
	})

export const targetAccountType = (model: DataModel): DataModel["newAccountType"] | null =>
	model.accountId === NEW_ACCOUNT
		? model.newAccountType
		: (model.importAccounts.find((account) => account.id === model.accountId)?.type ?? null)

const RunImport = Command.make(
	"RunImport",
	{
		args: {
			model: DataModel,
		},
	},
	({ model }) =>
		Effect.promise(async () => {
			try {
				const rows = applyGroupEdits(model.rows, model.groupEdits)
				const subscriptions = model.subscriptions
				const account =
					model.accountId === NEW_ACCOUNT
						? ({
								_tag: "new",
								name: model.newAccountName.trim(),
								type: model.newAccountType,
								currency: model.source?.currency ?? "KES",
							} as const)
						: ({ _tag: "existing", id: model.accountId } as const)
				const investment = targetAccountType(model) === "investment"
				const fundingAccountId =
					model.fundingAccountId === NO_FUNDING || model.fundingAccountId === model.accountId
						? null
						: model.fundingAccountId
				const holdingName =
					model.accountId === NEW_ACCOUNT
						? model.newAccountName.trim()
						: (model.importAccounts.find((item) => item.id === model.accountId)?.name ?? "Investment")
				const { result } = await data.import({
					account,
					fundingAccountId,
					openingBalance: model.openingBalance,
					institution: model.source?.institution ?? null,
					holding:
						investment && model.source?.suggestedType === "investment"
							? {
									name: holdingName,
									type: /sacco/i.test(model.source?.institution ?? "") ? "other" : "mutual_fund",
									asOf: model.asOf ?? new Date().toISOString(),
								}
							: null,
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

const RunExport = Command.make(
	"RunExport",
	{ args: { format: Schema.Literals(["csv", "pdf"]), period: Schema.Literals(["all", "year", "month"]) } },
	({ format, period }) =>
	Effect.promise(async () => {
		try {
			const exported = await data.export()
			const exportKit = await import("../import/export")
			const transactions = [...exportKit.filterExportPeriod(exported.transactions, period)]
			if (format === "csv") {
				const transfers = transactions.filter((t: ExportTransaction) => t.type === "transfer").length
				exportKit.downloadText(exportKit.exportFileName("csv"), exportKit.exportToCsv(transactions), "text/csv;charset=utf-8")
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
			printWindow.document.write(exportKit.buildPdfReport(transactions))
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
			return next(
				{ ...initialDataModel(), dialog: "import", importUiReady: importUi !== null },
				importUi ? [] : [LoadImportUi.make()],
			)
		case "ImportUiReady":
			return next({ ...model, importUiReady: true })
		case "OpenExport":
			return next({ ...initialDataModel(), dialog: "export" })
		case "OpenErase":
			return next({ ...initialDataModel(), dialog: "erase" })
		case "CloseDataDialog":
			pendingPdf = null
			return next({ ...model, dialog: "none", password: "", eraseConfirm: "" })
		case "FileChosen":
			return next({ ...model, step: "reading", fileName: message.name, error: null, passwordError: null }, [
				ReadFile.make({ name: message.name, defaultAccountId: context.defaultAccountId }),
			])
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
				subscriptions: (importRuntime?.detectSubscriptions(message.rows) ?? []).map((subscription) => ({
					...subscription,
					rowIndexes: [...subscription.rowIndexes],
					include: true,
				})),
				reconciliation: message.reconciliation,
				unmatched: message.unmatched,
				importAccounts: message.accounts,
				accountId: message.accountId,
				newAccountName: message.newAccountName,
				newAccountType: message.newAccountType,
				source: message.source,
				openingBalance: message.openingBalance,
				closingBalance: message.closingBalance,
				asOf: message.asOf,
				fundingAccountId: message.fundingAccountId,
				groupEdits: [],
				categoryNames: message.categoryNames,
			})
		case "ImportAccountChanged":
			return next({
				...model,
				accountId: message.value,
				fundingAccountId: model.fundingAccountId === message.value ? NO_FUNDING : model.fundingAccountId,
			})
		case "NewAccountNameChanged":
			return next({ ...model, newAccountName: message.value })
		case "NewAccountTypeChanged":
			return next({
				...model,
				newAccountType: isAccountType(message.value) ? message.value : model.newAccountType,
			})
		case "FundingAccountChanged":
			return next({ ...model, fundingAccountId: message.value || NO_FUNDING })
		case "GroupCategoryChanged": {
			const group = model.rows.find((row) => groupKey(row) === message.key)
			if (!group) return next(model)
			const existing = model.groupEdits.find((edit) => edit.key === message.key)
			const edit = {
				key: message.key,
				category: message.value,
				type: existing?.type ?? group.type,
			}
			return next({
				...model,
				groupEdits: [...model.groupEdits.filter((item) => item.key !== message.key), edit],
			})
		}
		case "GroupTypeChanged": {
			const group = model.rows.find((row) => groupKey(row) === message.key)
			if (!group || !isImportType(message.value)) return next(model)
			const existing = model.groupEdits.find((edit) => edit.key === message.key)
			const edit = {
				key: message.key,
				category: existing?.category ?? group.category,
				type: message.value,
			}
			return next({
				...model,
				groupEdits: [...model.groupEdits.filter((item) => item.key !== message.key), edit],
			})
		}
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
				subscriptions: model.subscriptions.map((subscription, index) => {
					const frequency = message.value
					if (index !== message.index || !importRuntime?.isFrequency(frequency)) return subscription
					return { ...subscription, frequency }
				}),
			})
		case "ConfirmImport":
			if (!model.accountId) return next({ ...model, error: "Choose the account to import into." })
			if (model.accountId === NEW_ACCOUNT && model.newAccountName.trim().length === 0) {
				return next({ ...model, error: "Enter a name for the new account." })
			}
			return next({ ...model, step: "importing", error: null }, [RunImport.make({ model })])
		case "ImportFinished":
			return next({ ...model, step: "done", result: message.result satisfies ImportDataResult })
		case "DataFailed":
			return next({
				...model,
				error: message.message,
				step:
					model.step === "reading" || model.step === "importing"
						? model.step === "importing"
							? "preview"
							: "choose"
						: model.step,
				exporting: null,
				erasing: false,
			})
		case "ExportPeriodChanged":
			return next({
				...model,
				exportPeriod: (["all", "year", "month"] as ExportPeriod[]).find((period) => period === message.value) ?? "all",
			})
		case "ExportCsv":
			return next({ ...model, exporting: "csv", error: null }, [RunExport.make({ format: "csv", period: model.exportPeriod })])
		case "ExportPdf":
			// Open the window inside the click so the browser treats it as user-initiated.
			printWindow = window.open("", "_blank")
			if (printWindow) {
				printWindow.document.write('<p style="font-family:sans-serif">Preparing your report…</p>')
			}
			return next({ ...model, exporting: "pdf", error: null }, [RunExport.make({ format: "pdf", period: model.exportPeriod })])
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

export const dataDialogs = <M>(
	h: Html.H<M>,
	model: DataModel,
	toMessage: (message: DataMessage) => M,
): View.Content<M>[] => [
	DialogView(h, {
		key: "import-data",
		open: model.dialog === "import",
		title: "Import Transactions",
		className: "md:max-w-2xl",
		onClose: toMessage(DataMessage.CloseDataDialog()),
		content:
			model.importUiReady && importUi
				? h.div.class("flex flex-col gap-4").children(...importUi.importContent(h, model, toMessage))
				: h.div.class("h-24").children(model.error ? Alert(h, { tone: "error", message: model.error }) : null),
		footer: model.importUiReady && importUi ? importUi.importFooter(h, model, toMessage) : undefined,
	}),
	DialogView(h, {
		key: "export-data",
		open: model.dialog === "export",
		title: "Export Transactions",
		onClose: toMessage(DataMessage.CloseDataDialog()),
		content: h.div.class("flex flex-col gap-4").children(
			model.error ? Alert(h, { tone: "error", message: model.error }) : null,
			Field(
				h,
				{ label: "Period", for: "exportPeriod" },
				NativeSelect(h, {
					name: "exportPeriod",
					value: model.exportPeriod,
					options: [
						{ value: "all", label: "All time" },
						{ value: "year", label: `This year (${new Date().getFullYear()})` },
						{
							value: "month",
							label: `This month (${new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" })})`,
						},
					],
					onChange: (value) => toMessage(DataMessage.ExportPeriodChanged({ value })),
				}),
			),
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
		content: h.div.class("flex flex-col gap-2").children(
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
						h.p.class("text-title").children("Import transactions"),
						h.p.class("text-muted-foreground text-sm").children("From a CSV file or a statement PDF"),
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
						h.p.class("text-title").children("Export transactions"),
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
						h.p.class("text-title").children("Erase all data"),
						h.p.class("text-muted-foreground text-sm").children("Delete all financial data and keep your login"),
					),
					Button(h, { variant: "destructive" }, [Icon(h, { name: "trash" }), "Erase all data"]).on(
						"click",
						toMessage(DataMessage.OpenErase()),
					),
				),
		)
