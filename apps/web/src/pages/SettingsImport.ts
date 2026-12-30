/**
 * Settings > Data > Import: the steps of the import dialog.
 */
import type { Html } from "effect/ui/html"
import { FREQUENCY_OPTIONS } from "../import/subscriptions"
import type { ImportRow, ImportType } from "../import/types"
import { Icon, type IconName } from "../kit/Icon"
import { Button } from "../kit/primitives/Button"
import { CheckboxView, NativeSelect } from "../kit/primitives/Controls"
import { Alert } from "../kit/primitives/EmptyState"
import { Drawing } from "../kit/isometric"
import { Input, Label } from "../kit/primitives/Input"
import { figureContent } from "../kit/figures"
import { formatCurrency } from "../kit/format"
import {
	applyGroupEdits,
	DataMessage,
	FILE_INPUT_ID,
	groupKey,
	NEW_ACCOUNT,
	NO_FUNDING,
	targetAccountType,
	type DataModel,
} from "./SettingsData"

export const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`

const explainer = <M>(h: Html.H<M>, icon: IconName, title: string, description: string) =>
	h.div
		.class("flex items-start gap-3")
		.children(
			h.div
				.class(
					"flex size-10 shrink-0 items-center justify-center rounded-xl border border-border bg-background text-foreground shadow-xs",
				)
				.children(Icon(h, { name: icon, className: "size-5" })),
			h.div.children(
				h.p.class("text-title").children(title),
				h.p.class("text-muted-foreground text-sm").children(description),
			),
		)

export const importContent = <M>(h: Html.H<M>, model: DataModel, toMessage: (message: DataMessage) => M) => {
	switch (model.step) {
		case "choose":
			return [
				h.div.class("flex justify-center").children(
					Drawing(h, { name: "invoice", animated: true, className: "w-28", title: "Import" }),
				),
				h.p
					.class("text-muted-foreground")
					.children(
						"Bring in your history from a spreadsheet, another app, or a statement PDF from M-PESA, a bank, a fund or a Sacco. Plutus works out the columns, categories and account for you.",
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
						}).attrs({
							autocomplete: "off",
							autocapitalize: "off",
							spellcheck: "false",
							autofocus: "",
						}),
						model.passwordError ? Alert(h, { tone: "error", message: model.passwordError }) : null,
						h.button.attrs({
							type: "submit",
							class: "hidden",
							tabindex: "-1",
							"aria-hidden": "true",
						}),
					),
			]
		case "preview":
		case "importing": {
			const rows = applyGroupEdits(model.rows, model.groupEdits)
			const income = rows.filter((row) => row.type === "income" || row.type === "deposit")
			const expenses = rows.filter((row) => row.type === "expense" || row.type === "withdrawal")
			const sum = (items: ReadonlyArray<ImportRow>) => items.reduce((total, row) => total + row.amount, 0)
			const account = model.importAccounts.find((item) => item.id === model.accountId)
			const currency = account?.currency ?? model.source?.currency ?? "KES"
			const reconciliation = model.reconciliation
			const disabled = model.step === "importing"
			const groups = new Map<
				string,
				{
					key: string
					note: string
					category: string
					type: ImportType
					count: number
					total: number
				}
			>()
			rows.forEach((row, index) => {
				const original = model.rows[index] ?? row
				const key = groupKey(original)
				const group = groups.get(key) ?? {
					key,
					note: row.note,
					category: row.category,
					type: row.type,
					count: 0,
					total: 0,
				}
				group.count++
				group.total += row.amount
				groups.set(key, group)
			})
			const hasMovements = rows.some((row) => row.type === "deposit" || row.type === "withdrawal")
			const investmentTarget = targetAccountType(model) === "investment"
			const newAccountLabel = model.newAccountName.trim() || model.source?.suggestedName || "new account"
			return [
				h.div
					.class("grid grid-cols-2 gap-3")
					.children(
						h.div
							.class("rounded-lg border border-border p-3")
							.children(
								h.p.class("text-muted-foreground text-xs").children(`Income · ${plural(income.length, "row")}`),
								h.p.class("text-kpi text-success").children(formatCurrency(sum(income), currency)),
							),
						h.div
							.class("rounded-lg border border-border p-3")
							.children(
								h.p.class("text-muted-foreground text-xs").children(`Expenses · ${plural(expenses.length, "row")}`),
								h.p.class("text-kpi text-destructive").children(formatCurrency(sum(expenses), currency)),
							),
					),
				model.source?.institution
					? h.p
							.class("text-muted-foreground text-sm")
							.children(
								`Read as a statement from ${model.source.institution}${model.source.suggestedType === "investment" ? ", an investment account" : ""}.`,
							)
					: null,
				reconciliation
					? Alert(h, {
							tone: reconciliation.reconciled ? "success" : "info",
							message: reconciliation.detail,
						})
					: null,
				model.unmatched > 0
					? h.p
							.class("text-muted-foreground text-sm")
							.children(`${plural(model.unmatched, "transaction")} matched no category rule and went to Other.`)
					: null,
				h.div.class("flex flex-col gap-2").children(
					Label(h, { for: "import-account" }, ["Import into account"]),
					NativeSelect(h, {
						name: "import-account",
						value: model.accountId,
						options: [
							...model.importAccounts.map((item) => ({
								value: item.id,
								label: `${item.name} (${item.currency}${item.type === "investment" ? ", investment" : ""})`,
							})),
							{
								value: NEW_ACCOUNT,
								label: `Create "${newAccountLabel}" (${model.newAccountType}, ${model.source?.currency ?? "KES"})`,
							},
						],
						disabled,
						onChange: (value) => toMessage(DataMessage.ImportAccountChanged({ value })),
					}),
					model.accountId === NEW_ACCOUNT
						? h.div.class("grid grid-cols-2 gap-2").children(
								Input(h, {
									name: "new-account-name",
									value: model.newAccountName,
									placeholder: "Account name",
									label: "New account name",
									disabled,
									onInput: (value) => toMessage(DataMessage.NewAccountNameChanged({ value })),
								}),
								NativeSelect(h, {
									name: "new-account-type",
									value: model.newAccountType,
									options: [
										{ value: "investment", label: "Investment" },
										{ value: "checking", label: "Checking" },
										{ value: "savings", label: "Savings" },
										{ value: "credit", label: "Credit" },
										{ value: "cash", label: "Cash" },
									],
									disabled,
									onChange: (value) => toMessage(DataMessage.NewAccountTypeChanged({ value })),
								}),
							)
						: null,
					model.openingBalance !== null
						? h.p
								.class("text-muted-foreground text-xs")
								.children(
									...figureContent(
										h,
										`Sets opening balance to ${formatCurrency(model.openingBalance, currency)} if the account has no transactions yet. If it already has transactions, the opening balance is ignored.${model.closingBalance !== null ? ` The statement closes at ${formatCurrency(model.closingBalance, currency)}.` : ""}`,
									),
								)
						: null,
					investmentTarget && model.source?.suggestedType === "investment"
						? h.p
								.class("text-muted-foreground text-xs")
								.children("The import adds or updates this account's holding on the Investments page.")
						: null,
				),
				hasMovements
					? h.div.class("flex flex-col gap-2").children(
							Label(h, { for: "funding-account" }, ["Deposits and withdrawals move to and from"]),
							NativeSelect(h, {
								name: "funding-account",
								value: model.fundingAccountId,
								options: [
									{ value: NO_FUNDING, label: "None (record as income and expense)" },
									...model.importAccounts
										.filter((item) => item.id !== model.accountId)
										.map((item) => ({ value: item.id, label: `${item.name} (${item.currency})` })),
								],
								disabled,
								onChange: (value) => toMessage(DataMessage.FundingAccountChanged({ value })),
							}),
							h.p
								.class("text-muted-foreground text-xs")
								.children("Matching rows already in that account become transfers, so the money is counted once."),
						)
					: null,
				h.div.class("flex flex-col gap-2").children(
					h.p.class("text-title").children("Suggested categories"),
					h.p
						.class("text-muted-foreground text-sm")
						.children("Change a category or kind to update every row with the same description."),
					h.datalist
						.attrs({ id: "import-category-options" })
						.children(
							[...new Set([...model.categoryNames.map((item) => item.name), ...rows.map((row) => row.category)])]
								.sort()
								.map((name) => h.option.key(name).attrs({ value: name })),
						),
					h.div.class("flex max-h-72 flex-col gap-3 overflow-y-auto rounded-lg border border-border p-3").children(
						[...groups.values()].map((group) =>
							h.div
								.key(group.key)
								.class("grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_8.5rem] items-center gap-2")
								.children(
									h.div
										.class("min-w-0")
										.children(
											h.p.class("truncate text-sm").attrs({ title: group.note }).children(group.note),
											h.p
												.class("text-muted-foreground text-xs")
												.children(...figureContent(h, `${plural(group.count, "row")} · ${formatCurrency(group.total, currency)}`)),
										),
									Input(h, {
										name: `group-category-${group.key}`,
										value: group.category,
										label: `Category for ${group.note}`,
										disabled,
										onInput: (value) => toMessage(DataMessage.GroupCategoryChanged({ key: group.key, value })),
									}).attrs({ list: "import-category-options" }),
									NativeSelect(h, {
										name: `group-type-${group.key}`,
										value: group.type,
										options: [
											{ value: "income", label: "Income" },
											{ value: "expense", label: "Expense" },
											{ value: "deposit", label: "Deposit" },
											{ value: "withdrawal", label: "Withdrawal" },
										],
										disabled,
										onChange: (value) => toMessage(DataMessage.GroupTypeChanged({ key: group.key, value })),
									}),
								),
						),
					),
				),
				model.subscriptions.length > 0
					? h.div.class("flex flex-col gap-2").children(
							h.p.class("text-title").children(`Detected subscriptions (${model.subscriptions.length})`),
							h.p
								.class("text-muted-foreground text-sm")
								.children("Untick any that are not subscriptions. Ticked ones are added and linked to their charges."),
							h.div.class("flex max-h-56 flex-col gap-3 overflow-y-auto rounded-lg border border-border p-3").children(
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
												onToggle: (checked) => toMessage(DataMessage.SubscriptionToggled({ index, checked })),
											}),
											h.div.class("w-32 shrink-0").children(
												NativeSelect(h, {
													name: `subscription-frequency-${index}`,
													value: subscription.frequency,
													options: FREQUENCY_OPTIONS,
													disabled: !subscription.include || model.step === "importing",
													onChange: (value) => toMessage(DataMessage.SubscriptionFrequencyChanged({ index, value })),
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
						result.accountCreated
							? h.li.children(`Account "${result.accountName}" created`)
							: h.li.children(
									...figureContent(
										h,
										`Imported into "${result.accountName}", balance now ${formatCurrency(
											result.balance,
											model.importAccounts.find((item) => item.id === result.accountId)?.currency ??
												model.source?.currency ??
												"KES",
										)}`,
									),
								),
						result.openingBalanceApplied ? h.li.children("Opening balance set from the statement") : null,
						result.transfersMatched > 0
							? h.li.children(
									`${plural(result.transfersMatched, "deposit or withdrawal")} matched to existing transactions and saved as transfers`,
								)
							: null,
						result.transfersCreated > 0
							? h.li.children(`${plural(result.transfersCreated, "new transfer")} added`)
							: null,
						result.holdingUpdated ? h.li.children("Investment holding updated on the Investments page") : null,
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

export const importFooter = <M>(h: Html.H<M>, model: DataModel, toMessage: (message: DataMessage) => M) => {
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
					{
						disabled:
							model.step === "importing" ||
							!model.accountId ||
							(model.accountId === NEW_ACCOUNT && model.newAccountName.trim().length === 0) ||
							model.rows.length === 0,
					},
					[model.step === "importing" ? "Importing…" : `Import ${plural(model.rows.length, "transaction")}`],
				).on("click", toMessage(DataMessage.ConfirmImport())),
			]
		case "reading":
		case "done":
			return [close]
	}
}
