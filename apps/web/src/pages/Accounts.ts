import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { accounts, user, type Account, type UserSettings } from "../data/client"
import { href } from "../route"
import { cn } from "../kit/cn"
import { formatCurrency } from "../kit/format"
import { Icon } from "../kit/Icon"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input } from "../kit/primitives/Input"
import { MenuView } from "../kit/primitives/Menu"
import { NativeSelect } from "../kit/primitives/Controls"
import {
	accountTypeIcon,
	currencies,
	DialogFooterButtons,
	ErrorState,
	menuTriggerClass,
	PageSkeleton,
	SectionTitle,
	StatCard,
} from "../kit/composites/shared"
import { attempt, errorMessage, failed, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"

interface AccountsData {
	readonly accounts: ReadonlyArray<Account>
	readonly settings: UserSettings
	readonly totalBalance: number
}

type Form = Readonly<Record<string, string>>

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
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
				if (action === "delete") await accounts.delete(id)
				else await accounts.update(id, { isArchived: action === "archive" })
				return Message.Loaded({ result: await loadData().then((data) => ({ _tag: "Success", value: data })).catch((error: unknown) => failed(errorMessage(error))) })
			} catch (error) {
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
	}),
	update: {
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<AccountsData> }),
		Retry: ($) => $.evolve({ data: loading<AccountsData>() }).run(Load.make()),
		ToggleArchived: ($) => $.evolve({ showArchived: !$.model.showArchived }),
		OpenDialog: ($) => $.evolve({ dialogOpen: true, form: initialForm, formError: null }),
		CloseDialog: ($) => $.evolve({ dialogOpen: false, formError: null }),
		FieldChanged: ($, { name, value }) => $.evolve({ form: { ...$.model.form, [name]: value } }),
		Submit: ($) => {
			if (!($.model.form.name ?? "").trim()) {
				return $.evolve({ formError: "Account name is required" })
			}
			return $.evolve({ pending: true, formError: null }).run(Save.make({ form: $.model.form }))
		},
		Saved: ($) =>
			$.evolve({ pending: false, dialogOpen: false, form: initialForm }).run(Load.make()),
		SaveFailed: ($, { error }) => $.evolve({ pending: false, formError: error }),
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		MenuPicked: ($, { id, action }) => {
			if (action === "delete") return $.evolve({ deleteId: id, openMenu: null })
			return $.evolve({ openMenu: null }).run(Mutate.make({ id, action }))
		},
		CancelDelete: ($) => $.evolve({ deleteId: null }),
		ConfirmDelete: ($) => {
			const id = $.model.deleteId
			if (!id) return $.model
			return $.evolve({ deleteId: null, pending: true }).run(Mutate.make({ id, action: "delete" }))
		},
	},
	subscriptions: () => [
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
			return PageSkeleton(h, { cards: 1 })
		}

		const active = data.accounts.filter((account) => !account.isArchived)
		const archived = data.accounts.filter((account) => account.isArchived)
		const currency = data.settings.baseCurrency

		const addButton = (label: string, variant: "default" | "outline" = "default") =>
			Button(h, { variant }, [Icon(h, { name: "plus" }), label]).on("click", Message.OpenDialog())

		const accountCard = (account: Account) =>
			h.div
				.key(account.id)
				.class(
					cn(
						"group/card flex flex-col gap-4 overflow-hidden rounded-xl bg-card py-4 text-card-foreground text-sm ring-1 ring-foreground/10",
						account.isArchived && "opacity-60",
					),
				)
				.children(
					CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
						h.a
							.attrs({ href: href.account(account.id), class: "flex items-center gap-3 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50" })
							.children(
								h.div
									.class("flex h-10 w-10 items-center justify-center rounded-full bg-primary/10")
									.children(Icon(h, { name: accountTypeIcon(account.type), className: "size-5 text-primary" })),
								h.div.children(
									CardTitle(h, { className: "text-base" }, [account.name]),
									CardDescription(h, { className: "capitalize" }, [account.type]),
								),
							),
						MenuView(h, {
							key: `account-menu-${account.id}`,
							open: model.openMenu === account.id,
							triggerLabel: "Account options",
							triggerClassName: menuTriggerClass,
							trigger: Icon(h, { name: "dots-three", weight: "bold" }),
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
						h.div.class("font-bold text-2xl").children(formatCurrency(account.balance, account.currency)),
						h.p.class("text-muted-foreground text-xs").children(account.currency),
					]),
				)

		const deleteTarget = data.accounts.find((account) => account.id === model.deleteId)

		return Page(h, [
			PageHeader(h, {
				title: "Accounts",
				description: "Manage your bank accounts, cards, and wallets",
				action: addButton("Add Account"),
			}),
			StatCard(h, {
				title: "Total Balance",
				icon: Icon(h, { name: "bank", weight: "bold", className: "text-muted-foreground" }),
				value: formatCurrency(data.totalBalance, currency),
				caption: `Across ${active.length} active accounts`,
			}),
			h.div.children(
				SectionTitle(h, "Active Accounts"),
				active.length > 0
					? h.div.class("grid gap-4 md:grid-cols-2 lg:grid-cols-3").children(active.map(accountCard))
					: Card(h, {}, [
							CardContent(h, {}, [
								EmptyState(h, {
									icon: "wallet",
									title: "No accounts yet",
									action: h.div.class("mt-4").children(addButton("Add your first account", "outline")),
								}),
							]),
						]),
			),
			archived.length > 0
				? h.div.children(
						Button(h, { variant: "ghost", className: "mb-4" }, [
							Icon(h, { name: "archive", weight: "bold" }),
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
				description: "Add a new financial account to track.",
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
							.class("-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end")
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
			DialogView(h, {
				key: "delete-account",
				open: model.deleteId !== null,
				title: "Delete account",
				description: deleteTarget
					? `Delete "${deleteTarget.name}" and its transactions? This cannot be undone.`
					: "Delete this account?",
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
