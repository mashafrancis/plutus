import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { accounts, user, type Account, type UserSettings } from "../data/client"
import { href } from "../route"
import { formatCurrency } from "../kit/format"
import { Icon } from "../kit/Icon"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input } from "../kit/primitives/Input"
import { MenuView } from "../kit/primitives/Menu"
import { NativeSelect } from "../kit/primitives/Controls"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import {
	accountTypeIcon,
	currencies,
	DialogFooterButtons,
	dialogFooterClass,
	ErrorState,
	menuTriggerClass,
	PageSkeleton,
	SectionTitle,
	StatCard,
} from "../kit/composites/shared"
import { attempt, errorMessage, loaded, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"
import { forgetCached, patchCached, rememberChange, rollbackCached, showToast, takeChange } from "../data/optimistic"

interface AccountsData {
	readonly accounts: ReadonlyArray<Account>
	readonly settings: UserSettings
	readonly totalBalance: number
}

type Form = Readonly<Record<string, string>>

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	showArchived: Schema.Boolean,
	dialogOpen: Schema.Boolean,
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
	ToggleArchived: {},
	OpenDialog: {},
	CloseDialog: {},
	FieldChanged: { name: Schema.String, value: Schema.String },
	Submit: {},
	Saved: {},
	SaveFailed: { error: Schema.String },
	MenuChanged: { id: Schema.NullOr(Schema.String) },
	MenuPicked: { id: Schema.String, action: Schema.String },
	CancelDelete: {},
	ConfirmDelete: {},
	DrawingReady: {},
})
type Message = typeof Message.Type

const loadData = async (): Promise<AccountsData> => {
	const [accountResult, settingsResult, summaryResult] = await Promise.all([
		accounts.list(true),
		user.settings(),
		accounts.summary(),
	])
	return {
		accounts: accountResult.accounts,
		settings: settingsResult.settings,
		totalBalance: summaryResult.summary.total.totalBalance,
	}
}

const initialForm: Form = {
	name: "",
	type: "checking",
	currency: "KES",
	balance: "0.00",
}

const Load = Command.make("LoadAccounts", {}, () =>
	attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
)

const Save = Command.make(
	"CreateAccount",
	{ args: { form: Schema.Record(Schema.String, Schema.String) } },
	({ form }) =>
		Effect.promise(async () => {
			try {
				const type = form.type ?? "checking"
				await accounts.create({
					name: (form.name ?? "").trim(),
					type: (["checking", "savings", "credit", "cash", "investment"] as const).find((value) => value === type) ?? "checking",
					currency: form.currency ?? "KES",
					balance: numberFrom(form.balance ?? "0"),
					icon: null,
					color: null,
				})
				return Message.Saved()
			} catch (error) {
				rollbackCached("accounts")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const Mutate = Command.make(
	"MutateAccount",
	{ args: { id: Schema.String, action: Schema.String } },
	({ id, action }) =>
		Effect.promise(async () => {
			try {
				if (action === "delete") {
					await accounts.delete(id)
					showToast("Account deleted", { resource: "accounts", id })
				}
				else await accounts.update(id, { isArchived: action === "archive" })
				return Message.Saved()
			} catch (error) {
				rollbackCached("accounts")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const dataOf = (model: Model): AccountsData | null =>
	valueOf(model.data as Loaded<AccountsData>)

const accountTypes = [
	{ value: "checking", label: "Checking" },
	{ value: "savings", label: "Savings" },
	{ value: "credit", label: "Credit Card" },
	{ value: "cash", label: "Cash" },
	{ value: "investment", label: "Investment" },
]

export const AccountsPage = Html.component({
	name: "AccountsPage",
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<AccountsData>(),
		showArchived: false,
		dialogOpen: false,
		form: initialForm,
		openMenu: null,
		deleteId: null,
		pending: false,
		formError: null,
			drawingEpoch: 0,
	}),
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<AccountsData> }),
		Retry: ($) => $.evolve({ data: loading<AccountsData>() }).run(Load.make()),
		ToggleArchived: ($) => $.evolve({ showArchived: !$.model.showArchived }),
		OpenDialog: ($) => $.evolve({ dialogOpen: true, form: initialForm, formError: null }),
		CloseDialog: ($) => $.evolve({ dialogOpen: false, formError: null, form: initialForm }),
		FieldChanged: ($, { name, value }) => $.evolve({ form: { ...$.model.form, [name]: value } }),
		Submit: ($) => {
			if ($.model.pending) return $.model
			if (!($.model.form.name ?? "").trim()) {
				return $.evolve({ formError: "Account name is required" })
			}
			const data = dataOf($.model)
			if (!data) return $.model
			const type = (["checking", "savings", "credit", "cash", "investment"] as const).find((value) => value === $.model.form.type) ?? "checking"
			const account: Account = {
				id: `optimistic-${Date.now()}`,
				name: ($.model.form.name ?? "").trim(),
				type,
				currency: $.model.form.currency ?? "KES",
				balance: numberFrom($.model.form.balance ?? "0"),
				isArchived: false,
				icon: null,
				color: null,
			}
			rememberChange("accounts", data)
			const next = { ...data, accounts: [...data.accounts, account], totalBalance: data.totalBalance + account.balance }
			patchCached("accounts", (key) => key.startsWith("GET /api/accounts"), (value) => {
				const current = value as { accounts?: Account[] }
				return Array.isArray(current.accounts) ? { ...current, accounts: [...current.accounts, account] } : value
			})
			return $.evolve({ data: loaded(next), pending: true, formError: null, dialogOpen: false }).run(
				Save.make({ form: $.model.form }),
			)
		},
		Saved: ($) => {
			forgetCached("accounts")
			takeChange("accounts")
			return $.evolve({ pending: false, form: initialForm }).run(Load.make())
		},
		SaveFailed: ($, { error }) => {
			const previous = takeChange<AccountsData>("accounts")
			rollbackCached("accounts")
			showToast(error)
			return $.evolve({
				pending: false,
				data: previous ? loaded(previous) : $.model.data,
				formError: error,
				dialogOpen: Boolean(($.model.form.name ?? "").trim()),
			})
		},
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		MenuPicked: ($, { id, action }) => {
			if (action === "delete") {
				if ($.model.pending) return $.evolve({ openMenu: null })
				const data = dataOf($.model)
				if (!data) return $.evolve({ openMenu: null })
				rememberChange("accounts", data)
				const next = { ...data, accounts: data.accounts.filter((account) => account.id !== id) }
				patchCached("accounts", (key) => key.startsWith("GET /api/accounts"), (value) => {
					const current = value as { accounts?: Account[] }
					if (!Array.isArray(current.accounts)) return value
					return { ...current, accounts: current.accounts.filter((account) => account.id !== id) }
				})
				return $.evolve({ openMenu: null, pending: true, data: loaded(next) }).run(Mutate.make({ id, action: "delete" }))
			}
			if ($.model.pending) return $.evolve({ openMenu: null })
			const data = dataOf($.model)
			if (!data) return $.evolve({ openMenu: null }).run(Mutate.make({ id, action }))
			rememberChange("accounts", data)
			const archived = action === "archive"
			const next = {
				...data,
				accounts: data.accounts.map((account) => (account.id === id ? { ...account, isArchived: archived } : account)),
			}
			patchCached("accounts", (key) => key.startsWith("GET /api/accounts"), (value) => {
				const current = value as { accounts?: Account[] }
				if (!Array.isArray(current.accounts)) return value
				return {
					...current,
					accounts: current.accounts.map((account) => (account.id === id ? { ...account, isArchived: archived } : account)),
				}
			})
			return $.evolve({ openMenu: null, pending: true, data: loaded(next) }).run(Mutate.make({ id, action }))
		},
		CancelDelete: ($) => $.evolve({ deleteId: null }),
		ConfirmDelete: ($) => {
			const id = $.model.deleteId
			if (!id) return $.model
			return $.evolve({ deleteId: null, pending: true }).run(Mutate.make({ id, action: "delete" }))
		},
	},
	subscriptions: () => [
		drawingReadySubscription(Message.DrawingReady()),
		Subscription.make(
			"accounts-data",
			loadStream(loadData, ["accounts", "transactions"]).pipe(
				Stream.map((result) => Message.Loaded({ result })),
			),
		),
	],
	view: (h, model) => {
		const data = dataOf(model)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, {
					message: "We couldn't load your accounts.",
					onRetry: Message.Retry(),
				})
			}
			return PageSkeleton(h, { page: "accounts" })
		}

		const active = data.accounts.filter((account) => !account.isArchived)
		const archived = data.accounts.filter((account) => account.isArchived)
		const currency = data.settings.baseCurrency

		const addButton = (label: string, variant: "default" | "outline" = "default") =>
			Button(h, { variant }, [Icon(h, { name: "plus" }), label]).on("click", Message.OpenDialog())

		const accountCard = (account: Account) =>
			Card(h, { className: account.isArchived ? "opacity-60" : undefined }, [
				CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
					h.a
						.attrs({ href: href.account(account.id), class: "flex min-h-11 items-center gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50" })
						.children(
							h.div
								.class("flex h-10 w-10 items-center justify-center rounded-full bg-primary/10")
								.children(Icon(h, { name: accountTypeIcon(account.type), className: "size-5 text-primary" })),
							h.div.children(
								CardTitle(h, {}, [account.name]),
								CardDescription(h, { className: "capitalize" }, [account.type]),
							),
						),
					MenuView(h, {
						key: `account-menu-${account.id}`,
						open: model.openMenu === account.id,
						triggerLabel: "Account options",
						triggerClassName: menuTriggerClass,
						trigger: Icon(h, { name: "dots-three" }),
						items: [
							account.isArchived
								? { value: "restore", label: "Restore", icon: "arrow-counter-clockwise" }
								: { value: "archive", label: "Archive", icon: "archive", },
							{ value: "delete", label: "Delete", icon: "trash", destructive: true },
						],
						onOpenChange: (open) => Message.MenuChanged({ id: open ? account.id : null }),
						onPick: (action) => Message.MenuPicked({ id: account.id, action }),
					}),
				]),
				CardContent(h, {}, [
					h.div.class("text-kpi").children(formatCurrency(account.balance, account.currency)),
				]),
			]).key(account.id)


		return Page(h, [
			PageHeader(h, {
				title: "Accounts",
				action: addButton("Add Account"),
			}),
			StatCard(h, {
				title: "Total Balance",
				icon: Icon(h, { name: "bank", className: "text-muted-foreground" }),
				value: formatCurrency(data.totalBalance, currency),
			}),
			h.div.children(
				SectionTitle(h, "Active Accounts"),
				active.length > 0
					? h.div.class("grid gap-4 md:grid-cols-2 lg:grid-cols-3").children(active.map(accountCard))
					: Card(h, {}, [
							CardContent(h, {}, [
								EmptyState(h, {
									drawing: "bank",
									title: "No accounts yet",
									action: h.div.class("mt-4").children(addButton("Add your first account", "outline")),
								}),
							]),
						]),
			),
			archived.length > 0
				? h.div.children(
						Button(h, { variant: "ghost", className: "mb-4" }, [
							Icon(h, { name: "archive" }),
							`${model.showArchived ? "Hide" : "Show"} Archived (${archived.length})`,
						]).on("click", Message.ToggleArchived()),
						model.showArchived
							? h.div
									.class("grid gap-4 md:grid-cols-2 lg:grid-cols-3")
									.children(archived.map(accountCard))
							: null,
					)
				: null,
			DialogView(h, {
				key: "create-account",
				open: model.dialogOpen,
				title: "Add Account",
				onClose: Message.CloseDialog(),
				content: h.form
					.class("flex flex-col gap-4")
					.on("submit", Message.Submit())
					.children(
						Field(h, { label: "Account Name", for: "name" }, Input(h, {
							name: "name",
							value: model.form.name ?? "",
							placeholder: "e.g., Main Checking",
							required: true,
							onInput: (value) => Message.FieldChanged({ name: "name", value }),
						})),
						Field(h, { label: "Account Type", for: "type" }, NativeSelect(h, {
							name: "type",
							value: model.form.type ?? "checking",
							options: accountTypes,
							onChange: (value) => Message.FieldChanged({ name: "type", value }),
						})),
						Field(h, { label: "Currency", for: "currency" }, NativeSelect(h, {
							name: "currency",
							value: model.form.currency ?? "KES",
							options: currencies,
							onChange: (value) => Message.FieldChanged({ name: "currency", value }),
						})),
						Field(h, { label: "Initial Balance", for: "balance" }, Input(h, {
							name: "balance",
							type: "number",
							step: "0.01",
							value: model.form.balance ?? "",
							placeholder: "0.00",
							onInput: (value) => Message.FieldChanged({ name: "balance", value }),
						})),
						model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
						h.div
							.class(dialogFooterClass)
							.children(
								DialogFooterButtons(h, {
									onCancel: Message.CloseDialog(),
									submitLabel: "Add Account",
									pendingLabel: "Adding…",
									pending: model.pending,
								}),
							),
					),
			}),
		])
	},
})
