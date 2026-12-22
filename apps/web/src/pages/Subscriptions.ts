import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	accounts,
	categories,
	subscriptions,
	user,
	type Account,
	type Category,
	type Subscription as SubscriptionItem,
	type SubscriptionsSummary,
	type UserSettings,
} from "../data/client"
import { formatCurrency, formatDate, todayInput } from "../kit/format"
import { Icon } from "../kit/Icon"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardHeader, CardTitle } from "../kit/primitives/Card"
import { NativeSelect } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input } from "../kit/primitives/Input"
import { MenuView, type MenuItemOption } from "../kit/primitives/Menu"
import {
	currencies,
	DialogFooterButtons,
	ErrorState,
	menuTriggerClass,
	PageSkeleton,
	StatCard,
} from "../kit/composites/shared"
import { attempt, errorMessage, failed, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"

interface SubscriptionsData {
	readonly subscriptions: ReadonlyArray<SubscriptionItem>
	readonly accounts: ReadonlyArray<Account>
	readonly categories: ReadonlyArray<Category>
	readonly summary: SubscriptionsSummary
	readonly settings: UserSettings
}

type Form = Readonly<Record<string, string>>

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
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
	OpenDialog: {},
	CloseDialog: {},
	FieldChanged: { name: Schema.String, value: Schema.String },
	Submit: {},
	Saved: {},
	SaveFailed: { error: Schema.String },
	MenuChanged: { id: Schema.NullOr(Schema.String) },
	StatusChanged: { id: Schema.String, status: Schema.String },
	AskDelete: { id: Schema.String },
	CancelDelete: {},
	ConfirmDelete: {},
})
type Message = typeof Message.Type

const loadData = async (): Promise<SubscriptionsData> => {
	const [subscriptionResult, accountResult, categoryResult, summaryResult, settingsResult] =
		await Promise.all([
			subscriptions.list(),
			accounts.list(),
			categories.list("expense"),
			subscriptions.summary(),
			user.settings(),
		])
	return {
		subscriptions: subscriptionResult.subscriptions,
		accounts: accountResult.accounts,
		categories: categoryResult.categories,
		summary: summaryResult.summary,
		settings: settingsResult.settings,
	}
}

const initialForm = (): Form => ({
	name: "",
	accountId: "",
	categoryId: "",
	amount: "",
	frequency: "monthly",
	startDate: todayInput(),
})

const Load = Command.make("LoadSubscriptions", {}, () =>
	attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
)

const reloadResult = async (): Promise<Loaded<SubscriptionsData>> => {
	try {
		return { _tag: "Success", value: await loadData() } as unknown as Loaded<SubscriptionsData>
	} catch (error) {
		return failed(errorMessage(error))
	}
}

const Save = Command.make(
	"CreateSubscription",
	{ args: { form: Schema.Record(Schema.String, Schema.String), currency: Schema.String } },
	({ form, currency }) =>
		Effect.promise(async () => {
			try {
				const start = form.startDate ?? todayInput()
				const frequency =
					(["daily", "weekly", "monthly", "quarterly", "yearly"] as const).find(
						(value) => value === form.frequency,
					) ?? "monthly"
				await subscriptions.create({
					name: (form.name ?? "").trim(),
					accountId: form.accountId ?? "",
					categoryId: form.categoryId ?? "",
					amount: numberFrom(form.amount ?? ""),
					currency,
					frequency,
					startDate: new Date(start).toISOString(),
					nextRenewalDate: new Date(start).toISOString(),
					status: "active",
					description: null,
				})
				return Message.Saved()
			} catch (error) {
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const Mutate = Command.make(
	"MutateSubscription",
	{ args: { id: Schema.String, action: Schema.String } },
	({ id, action }) =>
		Effect.promise(async () => {
			try {
				if (action === "delete") await subscriptions.delete(id)
				else if (action === "active" || action === "paused" || action === "cancelled") {
					await subscriptions.update(id, { status: action })
				}
				return Message.Loaded({ result: await reloadResult() })
			} catch (error) {
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const frequencies = [
	{ value: "daily", label: "Daily" },
	{ value: "weekly", label: "Weekly" },
	{ value: "monthly", label: "Monthly" },
	{ value: "quarterly", label: "Quarterly" },
	{ value: "yearly", label: "Yearly" },
]

const statusVariant = (status: SubscriptionItem["status"]) =>
	status === "active" ? "default" : status === "paused" ? "secondary" : "outline"

const statusActions = (status: SubscriptionItem["status"]): MenuItemOption[] => {
	const items: MenuItemOption[] = []
	if (status === "active") items.push({ value: "paused", label: "Pause", icon: "pause" })
	if (status === "paused") items.push({ value: "active", label: "Resume", icon: "play" })
	if (status !== "cancelled") items.push({ value: "cancelled", label: "Cancel", icon: "x" })
	items.push({ value: "delete", label: "Delete", icon: "trash", destructive: true })
	return items
}

export const SubscriptionsPage = Html.component({
	name: "SubscriptionsPage",
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<SubscriptionsData>(),
		dialogOpen: false,
		form: initialForm(),
		openMenu: null,
		deleteId: null,
		pending: false,
		formError: null,
	}),
	update: {
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<SubscriptionsData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<SubscriptionsData>() }).run(Load.make()),
		OpenDialog: ($) => $.evolve({ dialogOpen: true, form: initialForm(), formError: null }),
		CloseDialog: ($) => $.evolve({ dialogOpen: false, formError: null }),
		FieldChanged: ($, { name, value }) => $.evolve({ form: { ...$.model.form, [name]: value } }),
		Submit: ($) => {
			const form = $.model.form
			if (!(form.name ?? "").trim()) return $.evolve({ formError: "Name is required" })
			if (!form.accountId) return $.evolve({ formError: "Select an account" })
			if (!form.categoryId) return $.evolve({ formError: "Select a category" })
			if (!(numberFrom(form.amount ?? "") > 0)) return $.evolve({ formError: "Enter an amount greater than zero" })
			const currency =
				valueOf($.model.data as Loaded<SubscriptionsData>)?.accounts.find(
					(account) => account.id === form.accountId,
				)?.currency ?? "KES"
			return $.evolve({ pending: true, formError: null }).run(Save.make({ form, currency }))
		},
		Saved: ($) => $.evolve({ pending: false, dialogOpen: false, form: initialForm() }).run(Load.make()),
		SaveFailed: ($, { error }) => $.evolve({ pending: false, formError: error }),
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		StatusChanged: ($, { id, status }) =>
			$.evolve({ openMenu: null }).run(Mutate.make({ id, action: status })),
		AskDelete: ($, { id }) => $.evolve({ openMenu: null, deleteId: id }),
		CancelDelete: ($) => $.evolve({ deleteId: null }),
		ConfirmDelete: ($) => {
			const id = $.model.deleteId
			if (!id) return $.model
			return $.evolve({ deleteId: null, pending: true }).run(Mutate.make({ id, action: "delete" }))
		},
	},
	subscriptions: () => [
		Subscription.make(
			"subscriptions-data",
			loadStream(loadData, ["subscriptions", "accounts", "categories"]).pipe(
				Stream.map((result) => Message.Loaded({ result })),
			),
		),
	],
	view: (h, model) => {
		const data = valueOf(model.data as Loaded<SubscriptionsData>)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, {
					message: "We couldn't load your subscriptions.",
					onRetry: Message.Retry(),
				})
			}
			return PageSkeleton(h, { cards: 3, titleWidth: "w-40" })
		}

		const activeCount = data.subscriptions.filter((item) => item.status === "active").length
		const pausedCount = data.subscriptions.filter((item) => item.status === "paused").length
		const currency = data.settings.baseCurrency
		const addButton = (label: string, variant: "default" | "outline" = "default") =>
			Button(h, { variant, disabled: data.accounts.length === 0 }, [Icon(h, { name: "plus" }), label]).on(
				"click",
				Message.OpenDialog(),
			)
		const deleteTarget = data.subscriptions.find((item) => item.id === model.deleteId)

		return Page(h, [
			PageHeader(h, {
				title: "Subscriptions",
				description: "Track and manage your recurring payments",
				action: addButton("Add Subscription"),
			}),
			h.div
				.class("grid gap-4 md:grid-cols-3")
				.children(
					StatCard(h, {
						title: "Monthly Cost",
						icon: Icon(h, { name: "currency-dollar", weight: "bold", className: "text-muted-foreground" }),
						value: formatCurrency(data.summary.monthlyBurn, currency),
						caption: "per month",
					}),
					StatCard(h, {
						title: "Active",
						icon: Icon(h, { name: "play", className: "text-chart-2" }),
						value: String(activeCount),
						caption: "subscriptions",
					}),
					StatCard(h, {
						title: "Paused",
						icon: Icon(h, { name: "pause", className: "text-chart-4" }),
						value: String(pausedCount),
						caption: "subscriptions",
					}),
				),
			Card(h, {}, [
				CardHeader(h, {}, [CardTitle(h, {}, ["All Subscriptions"])]),
				CardContent(h, {}, [
					data.subscriptions.length > 0
						? h.div
								.class("flex flex-col gap-4")
								.children(
									data.subscriptions.map((subscription) =>
										h.div
											.key(subscription.id)
											.class("flex items-center justify-between rounded-md border p-4")
											.children(
												h.div
													.class("flex items-center gap-4")
													.children(
														h.div
															.class(
																"flex h-10 w-10 items-center justify-center rounded-full bg-primary/10",
															)
															.children(Icon(h, { name: "calendar", className: "size-5 text-primary" })),
														h.div.children(
															h.div
																.class("flex items-center gap-2")
																.children(
																	h.p.class("font-medium").children(subscription.name),
																	Badge(h, { variant: statusVariant(subscription.status) }, [
																		subscription.status,
																	]),
																),
															h.p
																.class("text-muted-foreground text-sm")
																.children(
																	`${formatCurrency(subscription.amount, subscription.currency)} / ${subscription.frequency}`,
																),
															subscription.status === "active"
																? h.p
																		.class("text-muted-foreground text-xs")
																		.children(`Next: ${formatDate(subscription.nextRenewalDate)}`)
																: null,
														),
													),
												MenuView(h, {
													key: `subscription-menu-${subscription.id}`,
													open: model.openMenu === subscription.id,
													triggerLabel: "Subscription options",
													triggerClassName: menuTriggerClass,
													trigger: Icon(h, { name: "dots-three", weight: "bold" }),
													items: statusActions(subscription.status),
													onOpenChange: (open) =>
														Message.MenuChanged({ id: open ? subscription.id : null }),
													onPick: (action) =>
														action === "delete"
															? Message.AskDelete({ id: subscription.id })
															: Message.StatusChanged({ id: subscription.id, status: action }),
												}),
											),
									),
								)
						: EmptyState(h, {
								icon: "calendar",
								title: "No subscriptions yet",
								action: h.div.class("mt-4").children(addButton("Add your first subscription", "outline")),
							}),
				]),
			]),
			DialogView(h, {
				key: "create-subscription",
				open: model.dialogOpen,
				title: "Add Subscription",
				description: "Track a recurring payment.",
				onClose: Message.CloseDialog(),
				content: h.form
					.class("flex flex-col gap-4")
					.on("submit", Message.Submit())
					.children(
						Field(h, { label: "Name", for: "name" }, Input(h, {
							name: "name",
							value: model.form.name ?? "",
							placeholder: "e.g., Netflix",
							onInput: (value) => Message.FieldChanged({ name: "name", value }),
						})),
						Field(h, { label: "Account", for: "accountId" }, NativeSelect(h, {
							name: "accountId",
							value: model.form.accountId ?? "",
							placeholder: "Select account",
							options: data.accounts.map((account) => ({
								value: account.id,
								label: `${account.name} (${account.currency})`,
							})),
							onChange: (value) => Message.FieldChanged({ name: "accountId", value }),
						})),
						Field(h, { label: "Category", for: "categoryId" }, NativeSelect(h, {
							name: "categoryId",
							value: model.form.categoryId ?? "",
							placeholder: "Select category",
							options: data.categories.map((category) => ({ value: category.id, label: category.name })),
							onChange: (value) => Message.FieldChanged({ name: "categoryId", value }),
						})),
						h.div
							.class("grid grid-cols-2 gap-4")
							.children(
								Field(h, { label: "Amount", for: "amount" }, Input(h, {
									name: "amount",
									type: "number",
									min: "0",
									step: "0.01",
									value: model.form.amount ?? "",
									placeholder: "0.00",
									onInput: (value) => Message.FieldChanged({ name: "amount", value }),
								})),
								Field(h, { label: "Frequency", for: "frequency" }, NativeSelect(h, {
									name: "frequency",
									value: model.form.frequency ?? "monthly",
									options: frequencies,
									onChange: (value) => Message.FieldChanged({ name: "frequency", value }),
								})),
							),
						Field(h, { label: "Start Date", for: "startDate" }, Input(h, {
							name: "startDate",
							type: "date",
							value: model.form.startDate ?? "",
							onInput: (value) => Message.FieldChanged({ name: "startDate", value }),
						})),
						model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
						h.div
							.class("-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end")
							.children(
								DialogFooterButtons(h, {
									onCancel: Message.CloseDialog(),
									submitLabel: "Add Subscription",
									pendingLabel: "Adding…",
									pending: model.pending,
								}),
							),
					),
			}),
			DialogView(h, {
				key: "delete-subscription",
				open: model.deleteId !== null,
				title: "Delete subscription",
				description: deleteTarget ? `Delete "${deleteTarget.name}"? This cannot be undone.` : "Delete this subscription?",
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

export const subscriptionCurrencies = currencies
