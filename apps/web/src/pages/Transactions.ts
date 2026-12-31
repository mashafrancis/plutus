import { Effect, Queue, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	accounts,
	ai,
	categories,
	subscriptions,
	transactions,
	user,
	type Account,
	type Category,
	type Subscription as SubscriptionItem,
	type Transaction,
	type UserSettings,
} from "../data/client"
import { addDays } from "@plutus/db/period"
import { cn } from "../kit/cn"
import { figureContent } from "../kit/figures"
import { formatAmount, formatCurrency, formatDate, todayInput } from "../kit/format"
import { Icon } from "../kit/Icon"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardHeader } from "../kit/primitives/Card"
import { NativeSelect, TabsView } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input, Textarea } from "../kit/primitives/Input"
import { MenuView } from "../kit/primitives/Menu"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import { daySlices, pageScrollSubscription } from "../kit/virtual-list"
import {
	DialogFooterButtons,
	dialogFooterClass,
	ErrorState,
	menuTriggerClass,
	PageSkeleton,
	TransactionIcon,
	transactionBgClass,
	transactionTextClass,
} from "../kit/composites/shared"
import { attempt, errorMessage, failed, loaded, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"
import { forgetCached, patchCached, rememberChange, rollbackCached, showToast, takeChange } from "../data/optimistic"
import { SHORTCUT_EVENT, takePendingShortcut } from "../platform/shortcuts"
import {
	evaluateExpression,
	matchesAmount,
	noteSuggestions,
	parseSearch,
	preDottedAmount,
} from "./transaction-search"

interface TransactionsData {
	readonly transactions: ReadonlyArray<Transaction>
	readonly total: number
	readonly accounts: ReadonlyArray<Account>
	readonly categories: ReadonlyArray<Category>
	readonly subscriptions: ReadonlyArray<SubscriptionItem>
	readonly settings: UserSettings
}

type Form = Readonly<Record<string, string>>
type Filter = "all" | "expense" | "income" | "transfer"

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	filter: Schema.Literals(["all", "expense", "income", "transfer"]),
	search: Schema.String,
	accountFilter: Schema.String,
	categoryFilter: Schema.String,
	startFilter: Schema.String,
	endFilter: Schema.String,
	recurringFilter: Schema.Literals(["all", "recurring", "oneoff"]),
	dialog: Schema.Literals(["none", "create", "edit"]),
	editingId: Schema.NullOr(Schema.String),
	form: Schema.Record(Schema.String, Schema.String),
	openMenu: Schema.NullOr(Schema.String),
	deleteId: Schema.NullOr(Schema.String),
	pending: Schema.Boolean,
	formError: Schema.NullOr(Schema.String),
	calculatorOpen: Schema.Boolean,
	expression: Schema.String,
	receiptStatus: Schema.NullOr(Schema.String),
	suggestionsOpen: Schema.Boolean,
	scrollTop: Schema.Number,
	viewport: Schema.Number,
	listOffset: Schema.Number,
	rowHeight: Schema.Number,
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Loaded: { result: Schema.Unknown },
	Retry: {},
	FilterChanged: { filter: Schema.String },
	SearchChanged: { value: Schema.String },
	AccountFilterChanged: { value: Schema.String },
	CategoryFilterChanged: { value: Schema.String },
	DateFilterChanged: { name: Schema.String, value: Schema.String },
	RecurringFilterChanged: { value: Schema.String },
	ClearFilters: {},
	OpenCreate: {},
	Shortcut: { action: Schema.String },
	FocusSearch: {},
	OpenEdit: { id: Schema.String },
	CloseDialog: {},
	FieldChanged: { name: Schema.String, value: Schema.String },
	DescriptionBlurred: {},
	CategorySuggested: { categoryId: Schema.NullOr(Schema.String), description: Schema.String },
	PickSuggestion: { index: Schema.Number },
	Submit: {},
	Saved: {},
	SaveFailed: { error: Schema.String },
	MenuChanged: { id: Schema.NullOr(Schema.String) },
	MenuPicked: { id: Schema.String, action: Schema.String },
	CancelDelete: {},
	ConfirmDelete: {},
	ToggleCalculator: {},
	CalculatorKey: { key: Schema.String },
	ReceiptFile: { file: Schema.Unknown },
	ReceiptChosen: { image: Schema.String },
	ReceiptScanned: {
		merchant: Schema.String,
		amount: Schema.NullOr(Schema.Number),
		date: Schema.NullOr(Schema.String),
		categoryId: Schema.NullOr(Schema.String),
		error: Schema.NullOr(Schema.String),
	},
	DrawingReady: {},
	Scrolled: {
		scrollTop: Schema.Number,
		viewport: Schema.Number,
		listOffset: Schema.Number,
		rowHeight: Schema.Number,
	},
})
type Message = typeof Message.Type

const loadData = async (): Promise<TransactionsData> => {
	const [transactionResult, accountResult, categoryResult, subscriptionResult, settingsResult] = await Promise.all([
		transactions.listAll(),
		accounts.list(true),
		categories.list(),
		subscriptions.list("active").catch(() => ({ subscriptions: [] as SubscriptionItem[] })),
		user.settings(),
	])
	return {
		transactions: transactionResult.transactions,
		total: transactionResult.total,
		accounts: accountResult.accounts,
		categories: categoryResult.categories,
		subscriptions: subscriptionResult.subscriptions,
		settings: settingsResult.settings,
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
	currency: "",
})

const localDay = (value: string): string => {
	const date = new Date(value)
	if (Number.isNaN(date.getTime())) return value.slice(0, 10)
	return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

const amountOf = (form: Form, settings: UserSettings | undefined): number => {
	const raw = form.amount ?? ""
	if (settings?.calculatorEnabled && /[+\-*/×÷()]/.test(raw.replace(/^-/, ""))) {
		return evaluateExpression(raw) ?? Number.NaN
	}
	return numberFrom(raw)
}

const Save = Command.make(
	"SaveTransaction",
	{
		args: {
			id: Schema.NullOr(Schema.String),
			form: Schema.Record(Schema.String, Schema.String),
			currency: Schema.String,
			amount: Schema.Number,
			originalDate: Schema.String,
		},
	},
	({ id, form, currency, amount, originalDate }) =>
		Effect.promise(async () => {
			try {
				const type = form.type === "income" || form.type === "transfer" ? form.type : "expense"
				const date =
					originalDate && originalDate.slice(0, 10) === form.date
						? originalDate
						: new Date(`${form.date ?? todayInput()}T12:00:00`).toISOString()
				if (id) {
					await transactions.update(id, {
						accountId: form.accountId,
						type,
						amount,
						currency: form.currency || currency,
						categoryId: form.categoryId,
						description: (form.description ?? "").trim(),
						date,
						notes: form.notes ? form.notes : null,
						toAccountId: type === "transfer" ? form.toAccountId || null : null,
					})
				} else {
					await transactions.create({
						accountId: form.accountId ?? "",
						categoryId: form.categoryId ?? "",
						type,
						amount,
						currency,
						convertedAmount: amount,
						description: (form.description ?? "").trim(),
						date,
						toAccountId: type === "transfer" ? form.toAccountId || null : null,
						subscriptionId: null,
						notes: form.notes ? form.notes : null,
					})
				}
				return Message.Saved()
			} catch (error) {
				rollbackCached("transactions")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const Delete = Command.make("DeleteTransaction", { args: { id: Schema.String } }, ({ id }) =>
	Effect.promise(async () => {
		try {
			await transactions.delete(id)
		} catch (error) {
			rollbackCached("transactions")
			showToast(errorMessage(error))
			const previous = takeChange<TransactionsData>("transactions")
			return Message.Loaded({ result: previous ? { _tag: "Success", value: previous } : failed(errorMessage(error)) })
		}
		showToast("Transaction deleted", { resource: "transactions", id })
		try {
			return Message.Loaded({ result: { _tag: "Success", value: await loadData() } })
		} catch (error) {
			return Message.Loaded({ result: failed(errorMessage(error)) })
		}
	}),
)

const SuggestCategory = Command.make(
	"SuggestCategory",
	{ args: { description: Schema.String, type: Schema.String } },
	({ description, type }) =>
		Effect.promise(async () => {
			try {
				const result = await ai.categorize(description, type === "income" ? "income" : "expense")
				return Message.CategorySuggested({ categoryId: result.categoryId, description })
			} catch {
				return Message.CategorySuggested({ categoryId: null, description })
			}
		}),
)

const ScanReceipt = Command.make(
	"ScanReceipt",
	{ args: { image: Schema.String, type: Schema.String } },
	({ image, type }) =>
		Effect.promise(async () => {
			try {
				const result = await ai.receipt(image, type === "income" ? "income" : "expense")
				return Message.ReceiptScanned({
					merchant: result.merchant,
					amount: result.amount,
					date: result.date,
					categoryId: result.categoryId,
					error: null,
				})
			} catch (error) {
				return Message.ReceiptScanned({
					merchant: "",
					amount: null,
					date: null,
					categoryId: null,
					error: errorMessage(error),
				})
			}
		}),
)

const ReadReceipt = Command.make(
	"ReadReceiptFile",
	{ args: { file: Schema.Unknown, type: Schema.String } },
	({ file, type }) =>
		Effect.promise(
			() =>
				new Promise<Message>((resolve) => {
					if (!(file instanceof File)) {
						resolve(
							Message.ReceiptScanned({ merchant: "", amount: null, date: null, categoryId: null, error: "Choose an image of the receipt" }),
						)
						return
					}
					if (file.size > 4 * 1024 * 1024) {
						resolve(
							Message.ReceiptScanned({ merchant: "", amount: null, date: null, categoryId: null, error: "The image must be smaller than 4 MB" }),
						)
						return
					}
					const reader = new FileReader()
					reader.onload = () => {
						void ai
							.receipt(String(reader.result), type === "income" ? "income" : "expense")
							.then((result) =>
								resolve(
									Message.ReceiptScanned({
										merchant: result.merchant,
										amount: result.amount,
										date: result.date,
										categoryId: result.categoryId,
										error: null,
									}),
								),
							)
							.catch((error: unknown) =>
								resolve(
									Message.ReceiptScanned({
										merchant: "",
										amount: null,
										date: null,
										categoryId: null,
										error: errorMessage(error),
									}),
								),
							)
					}
					reader.onerror = () =>
						resolve(
							Message.ReceiptScanned({ merchant: "", amount: null, date: null, categoryId: null, error: "The image couldn't be read" }),
						)
					reader.readAsDataURL(file)
				}),
		),
)

const dataOf = (model: Model) => valueOf(model.data as Loaded<TransactionsData>)

const validate = (model: Model, amount: number): string | null => {
	const form = model.form
	if (!(form.description ?? "").trim()) return "Description is required"
	if (!form.categoryId) return "Select a category"
	if (!form.date) return "Select a date"
	if (!form.accountId) return "Select an account"
	if (!(amount > 0)) return "Enter an amount greater than zero"
	if (form.type === "transfer" && !form.toAccountId) return "Select a destination account"
	if (form.type === "transfer" && form.toAccountId === form.accountId) return "Choose a different destination account"
	return null
}

const queryFilters = () => {
	if (typeof window === "undefined") return { categoryId: "", start: "", end: "" }
	const params = new URLSearchParams(window.location.search)
	return {
		categoryId: params.get("categoryId") ?? "",
		start: params.get("start") ?? "",
		end: params.get("end") ?? "",
	}
}

const dayHeading = (day: string, today: string): string => {
	if (day === today) return "Today"
	if (day === addDays(today, -1)) return "Yesterday"
	if (day === addDays(today, 1)) return "Tomorrow"
	return new Date(`${day}T12:00:00`).toLocaleDateString("en-US", {
		weekday: "long",
		month: "short",
		day: "numeric",
		year: day.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric",
	})
}

const FocusSearch = Command.make("FocusTransactionSearch", {}, () =>
	Effect.promise(
		() =>
			new Promise<Message>((resolve) => {
				const started = Date.now()
				const focus = () => {
					const input = document.querySelector<HTMLInputElement>('input[name="search"]')
					if (input) {
						input.focus()
						resolve(Message.FocusSearch())
					} else if (Date.now() - started < 5000) {
						setTimeout(focus, 100)
					} else {
						resolve(Message.FocusSearch())
					}
				}
				focus()
			}),
	),
)

const calculatorKeys = ["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "−", "0", ".", "=", "+"]

export const TransactionsPage = Html.component({
	name: "TransactionsPage",
	model: Model,
	message: Message,
}).make({
	init: () => {
		const filters = queryFilters()
		return {
			data: loading<TransactionsData>(),
			filter: "all" as const,
			search: "",
			accountFilter: "",
			categoryFilter: filters.categoryId,
			startFilter: filters.start,
			endFilter: filters.end,
			recurringFilter: "all" as const,
			dialog: "none" as const,
			editingId: null,
			form: createForm(),
			openMenu: null,
			deleteId: null,
			pending: false,
			formError: null,
			calculatorOpen: false,
			expression: "",
			receiptStatus: null,
			suggestionsOpen: false,
			drawingEpoch: 0,
			scrollTop: 0,
			viewport: 800,
			listOffset: 0,
			rowHeight: 68,
		}
	},
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Scrolled: ($, window) => $.evolve(window),
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<TransactionsData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<TransactionsData>() }).run(Load.make()),
		FilterChanged: ($, { filter }) =>
			$.evolve({
				filter: (["all", "expense", "income", "transfer"] as const).find((value) => value === filter) ?? "all",
			}),
		SearchChanged: ($, { value }) => $.evolve({ search: value }),
		AccountFilterChanged: ($, { value }) => $.evolve({ accountFilter: value }),
		CategoryFilterChanged: ($, { value }) => $.evolve({ categoryFilter: value }),
		DateFilterChanged: ($, { name, value }) =>
			$.evolve(name === "startFilter" ? { startFilter: value } : { endFilter: value }),
		RecurringFilterChanged: ($, { value }) =>
			$.evolve({ recurringFilter: value === "recurring" || value === "oneoff" ? value : "all" }),
		ClearFilters: ($) =>
			$.evolve({
				filter: "all",
				search: "",
				accountFilter: "",
				categoryFilter: "",
				startFilter: "",
				endFilter: "",
				recurringFilter: "all",
			}),
		Shortcut: ($, { action }) => {
			if (action === "search") return $.run(FocusSearch.make())
			if (action !== "new") return $.model
			const settings = dataOf($.model)?.settings
			return $.evolve({
				dialog: "create",
				editingId: null,
				form: { ...createForm(), type: "expense", accountId: settings?.defaultAccountId ?? "" },
				formError: null,
				calculatorOpen: false,
				expression: "",
				receiptStatus: null,
				suggestionsOpen: false,
			})
		},
		FocusSearch: ($) => $.model,
		OpenCreate: ($) => {
			const settings = dataOf($.model)?.settings
			return $.evolve({
				dialog: "create",
				editingId: null,
				form: { ...createForm(), accountId: settings?.defaultAccountId ?? "" },
				formError: null,
				calculatorOpen: false,
				expression: "",
				receiptStatus: null,
				suggestionsOpen: false,
			})
		},
		OpenEdit: ($, { id }) => {
			const transaction = dataOf($.model)?.transactions.find((item) => item.id === id)
			if (!transaction) return $.model
			return $.evolve({
				dialog: "edit",
				editingId: id,
				openMenu: null,
				formError: null,
				calculatorOpen: false,
				expression: "",
				receiptStatus: null,
				suggestionsOpen: false,
				form: {
					...createForm(),
					type: transaction.type,
					accountId: transaction.accountId,
					toAccountId: transaction.toAccountId ?? "",
					categoryId: transaction.categoryId,
					amount: String(transaction.amount),
					currency: transaction.currency,
					description: transaction.description,
					date: localDay(transaction.date),
					notes: transaction.notes ?? "",
				},
			})
		},
		CloseDialog: ($) => $.evolve({ dialog: "none", editingId: null, formError: null }),
		FieldChanged: ($, { name, value }) => {
			const settings = dataOf($.model)?.settings
			let next = value
			if (name === "amount" && settings?.numberEntry === "pre-dotted" && !/[+\-*/×÷()]/.test(value)) {
				next = preDottedAmount(value)
			}
			const form = { ...$.model.form, [name]: next }
			if (name === "type") form.categoryId = ""
			if (name === "accountId") {
				const account = dataOf($.model)?.accounts.find((item) => item.id === value)
				if (account && $.model.dialog === "create") form.currency = account.currency
			}
			return $.evolve({ form, suggestionsOpen: name === "description" ? true : $.model.suggestionsOpen })
		},
		DescriptionBlurred: ($) => {
			const description = ($.model.form.description ?? "").trim()
			const type = $.model.form.type ?? "expense"
			if ($.model.form.categoryId || !description || type === "transfer" || $.model.dialog === "none") {
				return $.evolve({ suggestionsOpen: false })
			}
			return $.evolve({ suggestionsOpen: false }).run(SuggestCategory.make({ description, type }))
		},
		CategorySuggested: ($, { categoryId, description }) => {
			if (!categoryId || $.model.form.categoryId || ($.model.form.description ?? "").trim() !== description) return $.model
			return $.evolve({ form: { ...$.model.form, categoryId } })
		},
		PickSuggestion: ($, { index }) => {
			const data = dataOf($.model)
			if (!data) return $.model
			const suggestion = noteSuggestions(
				data.transactions,
				$.model.form.description ?? "",
				$.model.form.type ?? "expense",
			)[index]
			if (!suggestion) return $.model
			return $.evolve({
				suggestionsOpen: false,
				form: {
					...$.model.form,
					description: suggestion.description,
					amount: $.model.form.amount || String(suggestion.amount),
					categoryId: suggestion.categoryId,
					accountId: $.model.dialog === "create" && !$.model.form.accountId ? suggestion.accountId : ($.model.form.accountId ?? ""),
				},
			})
		},
		Submit: ($) => {
			if ($.model.pending) return $.model
			const settings = dataOf($.model)?.settings
			const amount = amountOf($.model.form, settings)
			const problem = validate($.model, amount)
			if (problem) return $.evolve({ formError: problem })
			const data = dataOf($.model)
			if (!data) return $.model
			const currency =
				data.accounts.find((account) => account.id === $.model.form.accountId)?.currency ?? "KES"
			const original = $.model.editingId
				? (data.transactions.find((item) => item.id === $.model.editingId)?.date ?? "")
				: ""
			const type = $.model.form.type === "income" || $.model.form.type === "transfer" ? $.model.form.type : "expense"
			const date =
				original && original.slice(0, 10) === $.model.form.date
					? original
					: new Date(`${$.model.form.date ?? todayInput()}T12:00:00`).toISOString()
			const row: Transaction = {
				id: $.model.editingId ?? `optimistic-${Date.now()}`,
				accountId: $.model.form.accountId ?? "",
				categoryId: $.model.form.categoryId ?? "",
				type,
				amount,
				currency: $.model.form.currency || currency,
				convertedAmount: amount,
				description: ($.model.form.description ?? "").trim(),
				date,
				subscriptionId: null,
				toAccountId: type === "transfer" ? $.model.form.toAccountId || null : null,
				notes: $.model.form.notes ? $.model.form.notes : null,
			}
			const next: TransactionsData = {
				...data,
				transactions: $.model.editingId
					? data.transactions.map((item) => (item.id === $.model.editingId ? { ...item, ...row, id: item.id } : item))
					: [row, ...data.transactions],
				total: $.model.editingId ? data.total : data.total + 1,
			}
			rememberChange("transactions", data)
			patchCached("transactions", (key) => key.startsWith("GET /api/transactions"), (value, key) => {
				const current = value as { transactions?: Transaction[]; total?: number }
				if (!Array.isArray(current.transactions)) return value
				return {
					...current,
					transactions: $.model.editingId
						? current.transactions.map((item) => (item.id === $.model.editingId ? { ...item, ...row, id: item.id } : item))
						: key.includes("offset=") && !key.includes("offset=0")
							? current.transactions
							: [row, ...current.transactions],
					total: $.model.editingId ? current.total : (current.total ?? current.transactions.length) + 1,
				}
			})
			return $.evolve({
				data: loaded(next),
				pending: true,
				formError: null,
				dialog: "none",
			}).run(Save.make({ id: $.model.editingId, form: $.model.form, currency, amount, originalDate: original }))
		},
		Saved: ($) => {
			forgetCached("transactions")
			takeChange("transactions")
			return $.evolve({ pending: false, editingId: null, form: createForm() }).run(Load.make())
		},
		SaveFailed: ($, { error }) => {
			const previous = takeChange<TransactionsData>("transactions")
			rollbackCached("transactions")
			showToast(error)
			return $.evolve({
				pending: false,
				data: previous ? loaded(previous) : $.model.data,
				formError: error,
				dialog: $.model.editingId ? "edit" : "create",
			})
		},
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		MenuPicked: ($, { id, action }) => {
			if (action === "edit") return $.evolve({ openMenu: null })
			if ($.model.pending) return $.evolve({ openMenu: null })
			const data = dataOf($.model)
			if (!data) return $.evolve({ openMenu: null })
			rememberChange("transactions", data)
			const next = {
				...data,
				transactions: data.transactions.filter((item) => item.id !== id),
				total: Math.max(0, (data.total ?? data.transactions.length) - 1),
			}
			patchCached("transactions", (key) => key.startsWith("GET /api/transactions"), (value) => {
				const current = value as { transactions?: Transaction[]; total?: number }
				if (!Array.isArray(current.transactions)) return value
				return {
					...current,
					transactions: current.transactions.filter((item) => item.id !== id),
					total: Math.max(0, (current.total ?? current.transactions.length) - 1),
				}
			})
			return $.evolve({ openMenu: null, pending: true, data: loaded(next) }).run(Delete.make({ id }))
		},
		CancelDelete: ($) => $.evolve({ deleteId: null }),
		ConfirmDelete: ($) => {
			const id = $.model.deleteId
			if (!id) return $.model
			return $.evolve({ deleteId: null, pending: true }).run(Delete.make({ id }))
		},
		ToggleCalculator: ($) =>
			$.evolve({ calculatorOpen: !$.model.calculatorOpen, expression: $.model.form.amount ?? "" }),
		CalculatorKey: ($, { key }) => {
			const current = $.model.expression
			if (key === "C") return $.evolve({ expression: "", form: { ...$.model.form, amount: "" } })
			if (key === "⌫") return $.evolve({ expression: current.slice(0, -1) })
			if (key === "=") {
				const value = evaluateExpression(current.replace(/−/g, "-"))
				if (value === null) return $.evolve({ formError: "That calculation isn't valid" })
				return $.evolve({ expression: String(value), form: { ...$.model.form, amount: String(value) }, formError: null })
			}
			const expression = current + key
			const value = evaluateExpression(expression.replace(/−/g, "-"))
			return $.evolve({
				expression,
				form: { ...$.model.form, amount: value === null ? expression : String(value) },
			})
		},
		ReceiptFile: ($, { file }) =>
			$.evolve({ receiptStatus: "Reading receipt…" }).run(
				ReadReceipt.make({ file, type: $.model.form.type ?? "expense" }),
			),
		ReceiptChosen: ($, { image }) =>
			$.evolve({ receiptStatus: "Reading receipt…" }).run(
				ScanReceipt.make({ image, type: $.model.form.type ?? "expense" }),
			),
		ReceiptScanned: ($, result) => {
			if (result.error) return $.evolve({ receiptStatus: result.error })
			const form = { ...$.model.form }
			if (result.merchant && !(form.description ?? "").trim()) form.description = result.merchant
			if (result.amount !== null) form.amount = String(result.amount)
			if (result.date) form.date = result.date
			if (result.categoryId && !form.categoryId) form.categoryId = result.categoryId
			return $.evolve({
				form,
				receiptStatus: result.amount === null && !result.merchant ? "Couldn't read that receipt" : "Receipt details filled in",
			})
		},
	},
	subscriptions: () => [
		drawingReadySubscription(Message.DrawingReady()),
		pageScrollSubscription((window) => Message.Scrolled(window), "[data-virtual-row]", 68),
		Subscription.make(
			"transaction-shortcuts",
			Stream.callback<Message>((queue) =>
				Effect.gen(function* () {
					const onShortcut = (event: Event) => {
						const action = (event as CustomEvent<string>).detail
						Queue.offerUnsafe(queue, Message.Shortcut({ action }))
					}
					window.addEventListener(SHORTCUT_EVENT, onShortcut)
					const pending = takePendingShortcut()
					if (pending) Queue.offerUnsafe(queue, Message.Shortcut({ action: pending }))
					yield* Effect.addFinalizer(() => Effect.sync(() => window.removeEventListener(SHORTCUT_EVENT, onShortcut)))
				}),
			),
		),
		Subscription.make(
			"transactions-data",
			loadStream(loadData, ["transactions", "accounts", "categories", "subscriptions", "user_settings"]).pipe(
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
			return PageSkeleton(h, { page: "transactions" })
		}

		const settings = data.settings
		const currency = settings.baseCurrency
		const accountMap = new Map(data.accounts.map((account) => [account.id, account]))
		const categoryMap = new Map(data.categories.map((category) => [category.id, category]))
		const today = todayInput()
		const parsed = parseSearch(model.search, today, {
			firstWeekday: settings.firstWeekday ?? 1,
			firstDayOfMonth: settings.firstDayOfMonth ?? 1,
		})
		const text = parsed.text

		const filtered = data.transactions
			.filter((transaction) => model.filter === "all" || transaction.type === model.filter)
			.filter((transaction) => !parsed.type || transaction.type === parsed.type)
			.filter(
				(transaction) =>
					!model.accountFilter ||
					transaction.accountId === model.accountFilter ||
					transaction.toAccountId === model.accountFilter,
			)
			.filter((transaction) => !model.categoryFilter || transaction.categoryId === model.categoryFilter)
			.filter((transaction) => {
				const day = localDay(transaction.date)
				if (model.startFilter && day < model.startFilter) return false
				if (model.endFilter && day > model.endFilter) return false
				if (parsed.start && day < parsed.start) return false
				if (parsed.end && day >= parsed.end) return false
				return true
			})
			.filter((transaction) =>
				model.recurringFilter === "all"
					? true
					: model.recurringFilter === "recurring"
						? Boolean(transaction.subscriptionId)
						: !transaction.subscriptionId,
			)
			.filter((transaction) => matchesAmount(transaction.amount, parsed.amount))
			.filter(
				(transaction) =>
					!text ||
					transaction.description.toLowerCase().includes(text) ||
					(transaction.notes?.toLowerCase().includes(text) ?? false) ||
					(categoryMap.get(transaction.categoryId)?.name.toLowerCase().includes(text) ?? false) ||
					(accountMap.get(transaction.accountId)?.name.toLowerCase().includes(text) ?? false),
			)
			.slice()
			.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

		const upcomingTransactions = filtered.filter((transaction) => localDay(transaction.date) > today)
		const past = filtered.filter((transaction) => localDay(transaction.date) <= today)
		const showUpcomingCharges =
			!model.search &&
			!model.categoryFilter &&
			!model.startFilter &&
			!model.endFilter &&
			model.recurringFilter !== "oneoff" &&
			(model.filter === "all" || model.filter === "expense")
		const upcomingCharges = showUpcomingCharges
			? data.subscriptions
					.filter((item) => item.status === "active")
					.filter((item) => !model.accountFilter || item.accountId === model.accountFilter)
					.filter((item) => {
						const day = localDay(item.nextRenewalDate)
						return day >= today && day <= addDays(today, 30)
					})
					.sort((a, b) => a.nextRenewalDate.localeCompare(b.nextRenewalDate))
			: []

		const groups = new Map<string, Transaction[]>()
		for (const transaction of past) {
			const day = localDay(transaction.date)
			const list = groups.get(day) ?? []
			list.push(transaction)
			groups.set(day, list)
		}

		const activeAccounts = data.accounts.filter((account) => !account.isArchived)
		const hasFilters =
			model.filter !== "all" ||
			Boolean(model.search || model.accountFilter || model.categoryFilter || model.startFilter || model.endFilter) ||
			model.recurringFilter !== "all"

		const money = (transaction: Transaction) =>
			formatAmount(
				transaction.type === "income" ? transaction.amount : transaction.type === "expense" ? -transaction.amount : transaction.amount,
				transaction.currency,
				settings,
				{ signed: transaction.type !== "transfer" },
			)

		const addButton = (label: string, variant: "default" | "outline" = "default") =>
			Button(h, { variant, disabled: activeAccounts.length === 0 }, [Icon(h, { name: "plus" }), label]).on(
				"click",
				Message.OpenCreate(),
			)

		const row = (transaction: Transaction) => {
			const category = categoryMap.get(transaction.categoryId)
			const account = accountMap.get(transaction.accountId)
			const destination = transaction.toAccountId ? accountMap.get(transaction.toAccountId) : undefined
			return h.div
				.key(transaction.id)
				.attrs({ class: "flex items-center gap-3 px-2 py-3", "data-virtual-row": "" })
				.children(
					h.div
						.class(cn("flex h-9 w-9 shrink-0 items-center justify-center rounded-full", transactionBgClass(transaction.type)))
						.children(TransactionIcon(h, transaction.type)),
					h.button
						.attrs({ type: "button", class: "flex min-h-11 min-w-0 flex-1 flex-col justify-center text-left", "aria-label": `Edit ${transaction.description}` })
						.on("click", Message.OpenEdit({ id: transaction.id }))
						.children(
							h.span.class("flex w-full min-w-0 items-center gap-2").children(
								h.span.class("min-w-0 truncate").children(transaction.description),
								transaction.subscriptionId
									? Icon(h, { name: "arrows-clockwise", className: "size-4 shrink-0 text-muted-foreground" })
									: null,
							),
							h.span.class("w-full min-w-0 truncate text-muted-foreground text-xs").children(
								[
									category?.name ?? transaction.categoryName ?? null,
									transaction.type === "transfer" && destination
										? `${account?.name ?? "Account"} → ${destination.name}`
										: account?.name,
								]
									.filter(Boolean)
									.join(", "),
							),
						),
					h.span
						.class(cn("shrink-0 font-mono tabular-nums", transactionTextClass(transaction.type)))
						.children(money(transaction)),
					MenuView(h, {
						key: `transaction-menu-${transaction.id}`,
						open: model.openMenu === transaction.id,
						triggerLabel: "Transaction options",
						triggerClassName: menuTriggerClass,
						trigger: Icon(h, { name: "dots-three" }),
						items: [
							{ value: "edit", label: "Edit", icon: "pencil-simple" },
							{ value: "delete", label: "Delete", icon: "trash", destructive: true },
						],
						onOpenChange: (open) => Message.MenuChanged({ id: open ? transaction.id : null }),
						onPick: (action) =>
							action === "edit"
								? Message.OpenEdit({ id: transaction.id })
								: Message.MenuPicked({ id: transaction.id, action }),
					}),
				)
		}

		const dayTotal = (items: ReadonlyArray<Transaction>) =>
			items.reduce(
				(sum, item) => sum + (item.type === "income" ? item.convertedAmount : item.type === "expense" ? -item.convertedAmount : 0),
				0,
			)

		const formType: Filter = model.form.type === "income" || model.form.type === "transfer" ? model.form.type : "expense"
		const formCategories = data.categories.filter((category) => formType === "transfer" || category.type === formType)
		const accountOptions = activeAccounts.map((account) => ({
			value: account.id,
			label: `${account.name} (${account.currency})`,
		}))
		const suggestions =
			model.suggestionsOpen && settings.noteSuggestions !== false && model.dialog !== "none"
				? noteSuggestions(data.transactions, model.form.description ?? "", formType)
				: []

		const footer = h.div
			.class(dialogFooterClass)
			.children(
				DialogFooterButtons(h, {
					onCancel: Message.CloseDialog(),
					submitLabel: model.dialog === "edit" ? "Save Changes" : "Add Transaction",
					pendingLabel: model.dialog === "edit" ? "Saving…" : "Adding…",
					pending: model.pending,
				}),
			)

		const expressionValue = model.expression ? evaluateExpression(model.expression.replace(/−/g, "-")) : null

		return Page(h, [
			PageHeader(h, {
				title: "Transactions",
				action: addButton("Add Transaction"),
			}),
			Card(h, {}, [
				CardHeader(h, {}, [
					h.div
						.class("flex flex-wrap items-center gap-3")
						.children(
							h.div
								.class("relative min-w-48 flex-1")
								.children(
									h.span
										.class("pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground")
										.children(Icon(h, { name: "magnifying-glass" })),
									Input(h, {
										name: "search",
										value: model.search,
										placeholder: 'Search, e.g. "coffee last week" or "$100"',
										className: "pl-9",
										label: "Search transactions",
										onInput: (value) => Message.SearchChanged({ value }),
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
					h.div.class("grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-5").children(
						NativeSelect(h, {
							name: "accountFilter",
							value: model.accountFilter,
							placeholder: "All accounts",
							options: data.accounts.map((account) => ({ value: account.id, label: account.name })),
							onChange: (value) => Message.AccountFilterChanged({ value }),
						}),
						NativeSelect(h, {
							name: "categoryFilter",
							value: model.categoryFilter,
							placeholder: "All categories",
							options: data.categories.map((category) => ({
								value: category.id,
								label: category.name,
							})),
							onChange: (value) => Message.CategoryFilterChanged({ value }),
						}),
						Input(h, {
							name: "startFilter",
							type: "date",
							value: model.startFilter,
							label: "From date",
							onInput: (value) => Message.DateFilterChanged({ name: "startFilter", value }),
						}),
						Input(h, {
							name: "endFilter",
							type: "date",
							value: model.endFilter,
							label: "To date",
							onInput: (value) => Message.DateFilterChanged({ name: "endFilter", value }),
						}),
						NativeSelect(h, {
							name: "recurringFilter",
							value: model.recurringFilter === "all" ? "" : model.recurringFilter,
							placeholder: "Recurring and one-off",
							options: [
								{ value: "recurring", label: "Recurring only" },
								{ value: "oneoff", label: "One-off only" },
							],
							onChange: (value) => Message.RecurringFilterChanged({ value }),
						}),
					),
					hasFilters
						? h.div.class("flex flex-wrap items-center gap-2 pt-4").children(
								parsed.start
									? h.span
											.class("rounded-full bg-muted px-2.5 py-1 text-xs")
											.children(`${formatDate(`${parsed.start}T12:00:00`)} – ${formatDate(`${addDays(parsed.end ?? parsed.start, -1)}T12:00:00`)}`)
									: null,
								parsed.amount
									? h.span
											.class("rounded-full bg-muted px-2.5 py-1 text-xs")
											.children(
												`Amount ${({ eq: "=", gt: ">", gte: "≥", lt: "<", lte: "≤" } as const)[parsed.amount.kind]} ${parsed.amount.value}`,
											)
									: null,
								Button(h, { variant: "ghost", size: "sm" }, ["Clear filters"]).on("click", Message.ClearFilters()),
							)
						: null,
				]),
				CardContent(h, {}, [
					upcomingCharges.length > 0 || upcomingTransactions.length > 0
						? h.section
								.attrs({ "aria-label": "Upcoming" })
								.class("mb-6")
								.children(
									h.h3.class("mb-1 text-title text-muted-foreground").children("Upcoming"),
									...upcomingTransactions.map(row),
									...upcomingCharges.map((item) =>
										h.div
											.key(`upcoming-${item.id}`)
											.class("flex items-center gap-3 px-2 py-3")
											.children(
												h.div
													.class("flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted text-muted-foreground")
													.children(Icon(h, { name: "arrows-clockwise", className: "size-4" })),
												h.a
													.attrs({ href: "/subscriptions", class: "flex min-h-11 min-w-0 flex-1 flex-col justify-center" })
													.children(
														h.span.class("w-full min-w-0 truncate").children(item.name),
														h.span
															.class("w-full min-w-0 truncate text-muted-foreground text-xs")
															.children(`Due ${formatDate(item.nextRenewalDate)}, ${accountMap.get(item.accountId)?.name ?? ""}`),
													),
												h.span
													.class("shrink-0 text-muted-foreground font-mono tabular-nums")
													.children(formatAmount(-item.amount, item.currency, settings, { signed: true })),
											),
									),
								)
						: null,
					filtered.length === 0
						? EmptyState(h, {
								drawing: "receipt",
								title: "No transactions found",
								description: hasFilters ? "Try a different search or filter." : undefined,
								action:
									activeAccounts.length > 0 && !hasFilters
										? h.div.class("mt-4").children(addButton("Add your first transaction", "outline"))
										: undefined,
							})
						: (() => {
								const days = [...groups.entries()]
								const windowed = daySlices(
									days.map(([day, items]) => ({ day, count: items.length })),
									model.scrollTop - model.listOffset,
									model.viewport,
									40,
									model.rowHeight,
								)
								const byDay = new Map(days)
								return h.div
									.attrs({ class: "flex flex-col gap-4", "data-virtual-list": "" })
									.children(
										windowed.before > 0
											? h.div.attrs({ style: `height:${windowed.before}px`, "aria-hidden": "true" })
											: null,
										...windowed.slices.map((slice) => {
											const items = byDay.get(slice.day) ?? []
											const total = dayTotal(items)
											return h.section
												.key(slice.day)
												.attrs({ "aria-label": dayHeading(slice.day, today) })
												.children(
													h.div
														.class("sticky top-0 z-10 flex items-center justify-between bg-card/95 py-2 backdrop-blur")
														.children(
															h.h3.class("text-title").children(dayHeading(slice.day, today)),
															h.span
																.class(cn("text-sm font-mono tabular-nums", total >= 0 ? "text-green-500" : "text-muted-foreground"))
																.children(formatAmount(total, currency, settings, { signed: true })),
														),
													slice.before > 0
														? h.div.attrs({ style: `height:${slice.before * model.rowHeight}px`, "aria-hidden": "true" })
														: null,
													h.div.children(items.slice(slice.start, slice.end).map(row)),
													slice.after > 0
														? h.div.attrs({ style: `height:${slice.after * model.rowHeight}px`, "aria-hidden": "true" })
														: null,
												)
										}),
										windowed.after > 0
											? h.div.attrs({ style: `height:${windowed.after}px`, "aria-hidden": "true" })
											: null,
									)
							})(),
				]),
			]),
			DialogView(h, {
				key: "transaction-dialog",
				open: model.dialog !== "none",
				title: model.dialog === "edit" ? "Edit Transaction" : "Add Transaction",
				onClose: Message.CloseDialog(),
				content: h.form
					.class("flex min-w-0 flex-col gap-4")
					.on("submit", Message.Submit())
					.children(
						h.div
							.class("flex flex-col gap-2")
							.children(
								h.span.class("text-sm").children("Type"),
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
						h.div.class("flex items-end gap-2").children(
							h.div.class("flex-1").children(
								Field(h, { label: "Amount", for: "amount" }, Input(h, {
									name: "amount",
									type: settings.calculatorEnabled ? "text" : "number",
									min: "0",
									step: "0.01",
									value: model.form.amount ?? "",
									placeholder: "0.00",
									onInput: (value) => Message.FieldChanged({ name: "amount", value }),
								})),
							),
							settings.calculatorEnabled
								? Button(
										h,
										{ variant: model.calculatorOpen ? "secondary" : "outline", label: "Calculator" },
										[Icon(h, { name: "squares-four" })],
									).on("click", Message.ToggleCalculator())
								: null,
							formType !== "transfer"
								? h.label
										.attrs({
											class: cn(
												"inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-border px-2.5 text-sm hover:bg-muted lg:h-8 lg:min-h-0",
											),
											title: "Scan a receipt",
										})
										.children(
											Icon(h, { name: "receipt" }),
											"Scan",
											h.input
												.attrs({
													type: "file",
													accept: "image/*",
													class: "sr-only",
													"aria-label": "Scan a receipt",
												})
												.on("change", ((payload: { readonly files?: ReadonlyArray<File> }) => {
													const file = payload.files?.[0]
													return file ? Message.ReceiptFile({ file }) : undefined
												}) as never),
										)
								: null,
						),
						model.calculatorOpen
							? h.div.class("flex flex-col gap-2 rounded-lg border bg-muted/30 p-2").children(
									h.div.class("flex items-center justify-between px-2 text-sm").children(
										h.span.class("text-muted-foreground").children(model.expression || "0"),
										h.span.class("font-mono tabular-nums").children(expressionValue === null ? "" : `= ${expressionValue}`),
									),
									h.div.class("grid grid-cols-4 gap-1").children(
										...calculatorKeys.map((key) =>
											h.span.key(key).children(Button(h, { variant: "outline", size: "sm" }, [key])).on("click", Message.CalculatorKey({ key })),
										),
										Button(h, { variant: "ghost", size: "sm" }, ["C"]).on("click", Message.CalculatorKey({ key: "C" })),
										Button(h, { variant: "ghost", size: "sm", label: "Delete last character" }, ["⌫"]).on(
											"click",
											Message.CalculatorKey({ key: "⌫" }),
										),
									),
								)
							: null,
						model.receiptStatus ? Alert(h, { message: model.receiptStatus }) : null,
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
									options: accountOptions.filter((option) => option.value !== model.form.accountId),
									onChange: (value) => Message.FieldChanged({ name: "toAccountId", value }),
								}))
							: null,
						Field(h, { label: "Category", for: "categoryId" }, NativeSelect(h, {
							name: "categoryId",
							value: model.form.categoryId ?? "",
							placeholder: "Select category",
							options: formCategories.map((category) => ({
								value: category.id,
								label: category.name,
							})),
							onChange: (value) => Message.FieldChanged({ name: "categoryId", value }),
						})),
						h.div.children(
							Field(
								h,
								{ label: "Description", for: "description" },
								h.div.children(
									Input(h, {
										name: "description",
										value: model.form.description ?? "",
										placeholder: "e.g., Grocery shopping",
										onInput: (value) => Message.FieldChanged({ name: "description", value }),
									}).on("blur", Message.DescriptionBlurred()),
								),
							),
							suggestions.length > 0
								? h.div
										.attrs({ role: "listbox", class: "mt-1 flex flex-col rounded-lg border border-border bg-popover p-1 text-sm shadow-sm" })
										.children(
											suggestions.map((suggestion, index) =>
												h.button
													.key(`${suggestion.description}-${index}`)
													.attrs({ type: "button", role: "option", class: "flex items-center justify-between gap-3 rounded-md px-2 py-1 text-left hover:bg-accent" })
													.on("mousedown", Message.PickSuggestion({ index }), { preventDefault: true } as never)
													.on("click", Message.PickSuggestion({ index }))
													.children(
														h.span.class("truncate").children(suggestion.description),
														h.span
															.class("shrink-0 text-muted-foreground text-xs")
															.children(
																...figureContent(
																	h,
																	`${categoryMap.get(suggestion.categoryId)?.name ?? ""}, ${formatCurrency(suggestion.amount, currency)}`,
																),
															),
													),
											),
										)
								: null,
						),
						Field(h, { label: "Date", for: "date" }, Input(h, {
							name: "date",
							type: "date",
							value: model.form.date ?? "",
							onInput: (value) => Message.FieldChanged({ name: "date", value }),
						})),
						Field(h, { label: "Notes", for: "notes" }, Textarea(h, {
							name: "notes",
							value: model.form.notes ?? "",
							placeholder: "Optional notes",
							rows: 2,
							onInput: (value) => Message.FieldChanged({ name: "notes", value }),
						})),
						model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
						footer,
					),
			}),
		])
	},
})
