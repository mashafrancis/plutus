import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	accounts,
	categories,
	transactions,
	type Account,
	type Category,
	type Transaction,
} from "../data/client"
import { cn } from "../kit/cn"
import { formatCurrency, formatDate, todayInput } from "../kit/format"
import { Icon } from "../kit/Icon"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { NativeSelect, TabsView } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input, Textarea } from "../kit/primitives/Input"
import { MenuView } from "../kit/primitives/Menu"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "../kit/primitives/Table"
import {
	DialogFooterButtons,
	ErrorState,
	menuTriggerClass,
	PageSkeleton,
	TransactionIcon,
	transactionBgClass,
	transactionTextClass,
} from "../kit/composites/shared"
import { attempt, errorMessage, failed, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"

interface TransactionsData {
	readonly transactions: ReadonlyArray<Transaction>
	readonly total: number
	readonly accounts: ReadonlyArray<Account>
	readonly categories: ReadonlyArray<Category>
}

type Form = Readonly<Record<string, string>>
type Filter = "all" | "expense" | "income" | "transfer"
type SortKey = "description" | "date" | "amount"

const PAGE_SIZE = 50

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	filter: Schema.Literals(["all", "expense", "income", "transfer"]),
	search: Schema.String,
	sortKey: Schema.Literals(["description", "date", "amount"]),
	sortDirection: Schema.Literals(["asc", "desc"]),
	page: Schema.Number,
	accountFilter: Schema.String,
	dialog: Schema.Literals(["none", "create", "edit"]),
	editingId: Schema.NullOr(Schema.String),
	form: Schema.Record(Schema.String, Schema.String),
	openMenu: Schema.NullOr(Schema.String),
	deleteId: Schema.NullOr(Schema.String),
	pending: Schema.Boolean,
	formError: Schema.NullOr(Schema.String),
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Loaded: { result: Schema.Unknown },
	Retry: {},
	FilterChanged: { filter: Schema.String },
	SearchChanged: { value: Schema.String },
	AccountFilterChanged: { value: Schema.String },
	SortChanged: { key: Schema.String },
	PageChanged: { page: Schema.Number },
	OpenCreate: {},
	OpenEdit: { id: Schema.String },
	CloseDialog: {},
	FieldChanged: { name: Schema.String, value: Schema.String },
	Submit: {},
	Saved: {},
	SaveFailed: { error: Schema.String },
	MenuChanged: { id: Schema.NullOr(Schema.String) },
	MenuPicked: { id: Schema.String, action: Schema.String },
	CancelDelete: {},
	ConfirmDelete: {},
})
type Message = typeof Message.Type

const loadData = async (): Promise<TransactionsData> => {
	const [transactionResult, accountResult, categoryResult] = await Promise.all([
		transactions.list({ limit: 500 }),
		accounts.list(true),
		categories.list(),
	])
	return {
		transactions: transactionResult.transactions,
		total: transactionResult.total,
		accounts: accountResult.accounts,
		categories: categoryResult.categories,
	}
}

const Load = Command.make("LoadTransactions", {}, () =>
	attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
)

const createForm = (): Form => ({
	type: "expense",
	accountId: "",
	toAccountId: "",
	categoryId: "",
	amount: "",
	description: "",
	date: todayInput(),
	notes: "",
})

const Save = Command.make(
	"SaveTransaction",
	{
		args: {
			id: Schema.NullOr(Schema.String),
			form: Schema.Record(Schema.String, Schema.String),
			currency: Schema.String,
		},
	},
	({ id, form, currency }) =>
		Effect.promise(async () => {
			try {
				const amount = numberFrom(form.amount ?? "")
				if (id) {
					await transactions.update(id, {
						description: (form.description ?? "").trim(),
						categoryId: form.categoryId,
						date: new Date(form.date ?? todayInput()).toISOString(),
						notes: form.notes ? form.notes : null,
					})
				} else {
					const type = form.type === "income" || form.type === "transfer" ? form.type : "expense"
					await transactions.create({
						accountId: form.accountId ?? "",
						categoryId: form.categoryId ?? "",
						type,
						amount,
						currency,
						convertedAmount: amount,
						description: (form.description ?? "").trim(),
						date: new Date(form.date ?? todayInput()).toISOString(),
						toAccountId: type === "transfer" ? form.toAccountId || null : null,
						subscriptionId: null,
						notes: form.notes ? form.notes : null,
					})
				}
				return Message.Saved()
			} catch (error) {
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const Delete = Command.make("DeleteTransaction", { args: { id: Schema.String } }, ({ id }) =>
	Effect.promise(async () => {
		try {
			await transactions.delete(id)
			const data = await loadData()
			return Message.Loaded({ result: { _tag: "Success", value: data } })
		} catch (error) {
			return Message.Loaded({ result: failed(errorMessage(error)) })
		}
	}),
)

const dataOf = (model: Model) => valueOf(model.data as Loaded<TransactionsData>)

const validate = (model: Model): string | null => {
	const form = model.form
	if (!(form.description ?? "").trim()) return "Description is required"
	if (!form.categoryId) return "Select a category"
	if (!form.date) return "Select a date"
	if (model.dialog === "create") {
		if (!form.accountId) return "Select an account"
		if (!(numberFrom(form.amount ?? "") > 0)) return "Enter an amount greater than zero"
		if (form.type === "transfer" && !form.toAccountId) return "Select a destination account"
	}
	return null
}

export const TransactionsPage = Html.component({
	name: "TransactionsPage",
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<TransactionsData>(),
		filter: "all",
		search: "",
		sortKey: "date",
		sortDirection: "desc",
		page: 0,
		accountFilter: "",
		dialog: "none",
		editingId: null,
		form: createForm(),
		openMenu: null,
		deleteId: null,
		pending: false,
		formError: null,
	}),
	update: {
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<TransactionsData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<TransactionsData>() }).run(Load.make()),
		FilterChanged: ($, { filter }) =>
			$.evolve({
				filter: (["all", "expense", "income", "transfer"] as const).find((value) => value === filter) ?? "all",
				page: 0,
			}),
		SearchChanged: ($, { value }) => $.evolve({ search: value, page: 0 }),
		AccountFilterChanged: ($, { value }) => $.evolve({ accountFilter: value, page: 0 }),
		SortChanged: ($, { key }) => {
			const sortKey: SortKey = key === "description" || key === "amount" ? key : "date"
			return $.evolve({
				sortKey,
				sortDirection:
					$.model.sortKey === sortKey && $.model.sortDirection === "desc"
						? "asc"
						: $.model.sortKey === sortKey
							? "desc"
							: sortKey === "description"
								? "asc"
								: "desc",
			})
		},
		PageChanged: ($, { page }) => $.evolve({ page: Math.max(0, page) }),
		OpenCreate: ($) => $.evolve({ dialog: "create", editingId: null, form: createForm(), formError: null }),
		OpenEdit: ($, { id }) => {
			const transaction = dataOf($.model)?.transactions.find((item) => item.id === id)
			if (!transaction) return $.model
			return $.evolve({
				dialog: "edit",
				editingId: id,
				openMenu: null,
				formError: null,
				form: {
					...createForm(),
					type: transaction.type,
					accountId: transaction.accountId,
					categoryId: transaction.categoryId,
					amount: String(transaction.amount),
					description: transaction.description,
					date: transaction.date.slice(0, 10),
					notes: transaction.notes ?? "",
				},
			})
		},
		CloseDialog: ($) => $.evolve({ dialog: "none", editingId: null, formError: null }),
		FieldChanged: ($, { name, value }) => {
			const form = { ...$.model.form, [name]: value }
			if (name === "type") form.categoryId = ""
			return $.evolve({ form })
		},
		Submit: ($) => {
			const problem = validate($.model)
			if (problem) return $.evolve({ formError: problem })
			const data = dataOf($.model)
			const currency =
				data?.accounts.find((account) => account.id === $.model.form.accountId)?.currency ?? "KES"
			return $.evolve({ pending: true, formError: null }).run(
				Save.make({ id: $.model.editingId, form: $.model.form, currency }),
			)
		},
		Saved: ($) =>
			$.evolve({ pending: false, dialog: "none", editingId: null, form: createForm() }).run(Load.make()),
		SaveFailed: ($, { error }) => $.evolve({ pending: false, formError: error }),
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		MenuPicked: ($, { id, action }) =>
			action === "edit"
				? $.evolve({ openMenu: null })
				: $.evolve({ openMenu: null, deleteId: id }),
		CancelDelete: ($) => $.evolve({ deleteId: null }),
		ConfirmDelete: ($) => {
			const id = $.model.deleteId
			if (!id) return $.model
			return $.evolve({ deleteId: null, pending: true }).run(Delete.make({ id }))
		},
	},
	subscriptions: () => [
		Subscription.make(
			"transactions-data",
			loadStream(loadData, ["transactions", "accounts", "categories"]).pipe(
				Stream.map((result) => Message.Loaded({ result })),
			),
		),
	],
	view: (h, model) => {
		const data = dataOf(model)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, {
					message: "We couldn't load your transactions.",
					onRetry: Message.Retry(),
				})
			}
			return PageSkeleton(h, { cards: 1, titleWidth: "w-40" })
		}

		const accountMap = new Map(data.accounts.map((account) => [account.id, account]))
		const categoryMap = new Map(data.categories.map((category) => [category.id, category]))
		const query = model.search.trim().toLowerCase()

		const filtered = data.transactions
			.filter((transaction) => model.filter === "all" || transaction.type === model.filter)
			.filter((transaction) => !model.accountFilter || transaction.accountId === model.accountFilter)
			.filter(
				(transaction) =>
					!query ||
					transaction.description.toLowerCase().includes(query) ||
					(categoryMap.get(transaction.categoryId)?.name.toLowerCase().includes(query) ?? false),
			)
			.slice()
			.sort((a, b) => {
				const direction = model.sortDirection === "asc" ? 1 : -1
				if (model.sortKey === "amount") return (a.amount - b.amount) * direction
				if (model.sortKey === "description") return a.description.localeCompare(b.description) * direction
				return (new Date(a.date).getTime() - new Date(b.date).getTime()) * direction
			})

		const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE))
		const page = Math.min(model.page, pageCount - 1)
		const visible = filtered.slice(page * PAGE_SIZE, page * PAGE_SIZE + PAGE_SIZE)
		const activeAccounts = data.accounts.filter((account) => !account.isArchived)

		const addButton = (label: string, variant: "default" | "outline" = "default") =>
			Button(h, { variant, disabled: activeAccounts.length === 0 }, [Icon(h, { name: "plus" }), label]).on(
				"click",
				Message.OpenCreate(),
			)

		const sortHeader = (key: SortKey, label: string, className?: string) =>
			TableHead(h, { className }, [
				h.button
					.attrs({
						type: "button",
						class: "inline-flex items-center gap-1 rounded-sm font-medium outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
						"aria-label": `Sort by ${label.toLowerCase()}`,
					})
					.on("click", Message.SortChanged({ key }))
					.children(
						label,
						model.sortKey === key
							? Icon(h, {
									name: model.sortDirection === "asc" ? "caret-up" : "caret-down",
									className: "size-3",
								})
							: null,
					),
			])

		const formType: Filter = model.form.type === "income" || model.form.type === "transfer" ? model.form.type : "expense"
		const formCategories = data.categories.filter(
			(category) => formType === "transfer" || category.type === formType,
		)
		const accountOptions = activeAccounts.map((account) => ({
			value: account.id,
			label: `${account.name} (${account.currency})`,
		}))

		const footer = h.div
			.class("-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end")
			.children(
				DialogFooterButtons(h, {
					onCancel: Message.CloseDialog(),
					submitLabel: model.dialog === "edit" ? "Save Changes" : "Add Transaction",
					pendingLabel: model.dialog === "edit" ? "Saving…" : "Adding…",
					pending: model.pending,
				}),
			)

		const deleteTarget = data.transactions.find((transaction) => transaction.id === model.deleteId)

		return Page(h, [
			PageHeader(h, {
				title: "Transactions",
				description: "View, filter, and manage all your transactions",
				action: addButton("Add Transaction"),
			}),
			Card(h, {}, [
				CardHeader(h, {}, [
					CardTitle(h, {}, ["Transaction History"]),
					CardDescription(h, {}, [`${filtered.length} transactions`]),
					h.div
						.class("flex flex-wrap items-center gap-4 pt-4")
						.children(
							h.div
								.class("relative min-w-48 flex-1")
								.children(
									h.span
										.class("pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground")
										.children(Icon(h, { name: "magnifying-glass", weight: "bold" })),
									Input(h, {
										name: "search",
										value: model.search,
										placeholder: "Search transactions...",
										className: "pl-9",
										label: "Search transactions",
										onInput: (value) => Message.SearchChanged({ value }),
									}),
								),
							h.div.class("w-48").children(
								NativeSelect(h, {
									name: "accountFilter",
									value: model.accountFilter,
									placeholder: "All accounts",
									options: data.accounts.map((account) => ({ value: account.id, label: account.name })),
									onChange: (value) => Message.AccountFilterChanged({ value }),
								}),
							),
							TabsView(h, {
								key: "transaction-filter",
								value: model.filter,
								tabs: [
									{ value: "all", label: "All" },
									{ value: "expense", label: "Expenses" },
									{ value: "income", label: "Income" },
									{ value: "transfer", label: "Transfers" },
								],
								onSelect: (filter) => Message.FilterChanged({ filter }),
							}),
						),
				]),
				CardContent(h, {}, [
					filtered.length === 0
						? h.div
								.class("flex flex-col items-center justify-center py-12 text-center")
								.children(
									Icon(h, { name: "funnel", weight: "bold", className: "size-12 text-muted-foreground" }),
									h.p.class("mt-4 text-muted-foreground").children("No transactions found"),
									activeAccounts.length > 0
										? h.div.class("mt-4").children(addButton("Add your first transaction", "outline"))
										: h.p
												.class("mt-2 text-muted-foreground text-sm")
												.children("Create an account first to add transactions"),
								)
						: h.div.children(
								Table(h, {}, [
									TableHeader(h, {}, [
										TableRow(h, {}, [
											sortHeader("description", "Description"),
											TableHead(h, {}, ["Category"]),
											TableHead(h, {}, ["Account"]),
											sortHeader("date", "Date"),
											sortHeader("amount", "Amount", "text-right"),
											TableHead(h, { className: "w-[50px]" }, []),
										]),
									]),
									TableBody(
										h,
										{},
										visible.map((transaction) => {
											const category = categoryMap.get(transaction.categoryId)
											const account = accountMap.get(transaction.accountId)
											return TableRow(h, { key: transaction.id }, [
												TableCell(h, {}, [
													h.div
														.class("flex items-center gap-3")
														.children(
															h.div
																.class(
																	cn(
																		"flex h-8 w-8 items-center justify-center rounded-full",
																		transactionBgClass(transaction.type),
																	),
																)
																.children(TransactionIcon(h, transaction.type)),
															h.span.class("font-medium").children(transaction.description),
														),
												]),
												TableCell(h, {}, [
													category
														? h.div
																.class("flex items-center gap-2")
																.children(
																	h.span.attrs({
																		class: "size-2.5 rounded-full",
																		style: `background-color: ${/^#[0-9a-f]{3,8}$/i.test(category.color) ? category.color : "var(--muted-foreground)"}`,
																		"aria-hidden": "true",
																	}),
																	h.span.children(category.name),
																)
														: null,
												]),
												TableCell(h, {}, [account?.name ?? "Unknown"]),
												TableCell(h, {}, [formatDate(transaction.date)]),
												TableCell(h, { className: "text-right" }, [
													h.span
														.class(transactionTextClass(transaction.type))
														.children(
															`${transaction.type === "income" ? "+" : "-"}${formatCurrency(transaction.amount, transaction.currency)}`,
														),
												]),
												TableCell(h, {}, [
													MenuView(h, {
														key: `transaction-menu-${transaction.id}`,
														open: model.openMenu === transaction.id,
														triggerLabel: "Transaction options",
														triggerClassName: menuTriggerClass,
														trigger: Icon(h, { name: "dots-three", weight: "bold" }),
														items: [
															{ value: "edit", label: "Edit", icon: "pencil-simple" },
															{ value: "delete", label: "Delete", icon: "trash", destructive: true },
														],
														onOpenChange: (open) =>
															Message.MenuChanged({ id: open ? transaction.id : null }),
														onPick: (action) =>
															action === "edit"
																? Message.OpenEdit({ id: transaction.id })
																: Message.MenuPicked({ id: transaction.id, action }),
													}),
												]),
											])
										}),
									),
								]),
								pageCount > 1
									? h.div
											.class("flex items-center justify-end gap-2 pt-4")
											.children(
												h.span
													.class("text-muted-foreground text-sm")
													.children(`Page ${page + 1} of ${pageCount}`),
												Button(h, { variant: "outline", size: "sm", disabled: page === 0 }, [
													"Previous",
												]).on("click", Message.PageChanged({ page: page - 1 })),
												Button(
													h,
													{ variant: "outline", size: "sm", disabled: page >= pageCount - 1 },
													["Next"],
												).on("click", Message.PageChanged({ page: page + 1 })),
											)
									: null,
							),
				]),
			]),
			DialogView(h, {
				key: "transaction-dialog",
				open: model.dialog !== "none",
				title: model.dialog === "edit" ? "Edit Transaction" : "Add Transaction",
				description:
					model.dialog === "edit" ? "Update transaction details." : "Record a new transaction.",
				onClose: Message.CloseDialog(),
				content: h.form
					.class("flex flex-col gap-4")
					.on("submit", Message.Submit())
					.children(
						model.dialog === "create"
							? [
									h.div
										.class("flex flex-col gap-2")
										.children(
											h.span.class("font-medium text-sm").children("Type"),
											TabsView(h, {
												key: "transaction-type",
												value: formType,
												className: "grid w-full grid-cols-3",
												tabs: [
													{ value: "expense", label: "Expense" },
													{ value: "income", label: "Income" },
													{ value: "transfer", label: "Transfer" },
												],
												onSelect: (value) => Message.FieldChanged({ name: "type", value }),
											}),
										),
									Field(
										h,
										{ label: formType === "transfer" ? "From Account" : "Account", for: "accountId" },
										NativeSelect(h, {
											name: "accountId",
											value: model.form.accountId ?? "",
											placeholder: "Select account",
											options: accountOptions,
											onChange: (value) => Message.FieldChanged({ name: "accountId", value }),
										}),
									),
									formType === "transfer"
										? Field(h, { label: "To Account", for: "toAccountId" }, NativeSelect(h, {
												name: "toAccountId",
												value: model.form.toAccountId ?? "",
												placeholder: "Select destination account",
												options: accountOptions.filter(
													(option) => option.value !== model.form.accountId,
												),
												onChange: (value) =>
													Message.FieldChanged({ name: "toAccountId", value }),
											}))
										: null,
								]
							: null,
						Field(h, { label: "Category", for: "categoryId" }, NativeSelect(h, {
							name: "categoryId",
							value: model.form.categoryId ?? "",
							placeholder: "Select category",
							options: (model.dialog === "edit" ? data.categories : formCategories).map((category) => ({
								value: category.id,
								label: category.name,
							})),
							onChange: (value) => Message.FieldChanged({ name: "categoryId", value }),
						})),
						model.dialog === "create"
							? Field(h, { label: "Amount", for: "amount" }, Input(h, {
									name: "amount",
									type: "number",
									min: "0",
									step: "0.01",
									value: model.form.amount ?? "",
									placeholder: "0.00",
									onInput: (value) => Message.FieldChanged({ name: "amount", value }),
								}))
							: null,
						Field(h, { label: "Description", for: "description" }, Input(h, {
							name: "description",
							value: model.form.description ?? "",
							placeholder: "e.g., Grocery shopping",
							onInput: (value) => Message.FieldChanged({ name: "description", value }),
						})),
						Field(h, { label: "Date", for: "date" }, Input(h, {
							name: "date",
							type: "date",
							value: model.form.date ?? "",
							onInput: (value) => Message.FieldChanged({ name: "date", value }),
						})),
						model.dialog === "edit"
							? Field(h, { label: "Notes", for: "notes" }, Textarea(h, {
									name: "notes",
									value: model.form.notes ?? "",
									placeholder: "Optional notes",
									rows: 3,
									onInput: (value) => Message.FieldChanged({ name: "notes", value }),
								}))
							: null,
						model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
						footer,
					),
			}),
			DialogView(h, {
				key: "delete-transaction",
				open: model.deleteId !== null,
				title: "Delete transaction",
				description: deleteTarget
					? `Delete "${deleteTarget.description}"? The account balance will be updated.`
					: "Delete this transaction?",
				onClose: Message.CancelDelete(),
				content: null,
				footer: [
					Button(h, { variant: "outline" }, ["Cancel"]).on("click", Message.CancelDelete()),
					Button(h, { variant: "destructive" }, ["Delete"]).on("click", Message.ConfirmDelete()),
				],
			}),
		])
	},
})
