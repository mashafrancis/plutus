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
import { figureContent } from "../kit/figures"
import { formatCurrency, formatDate, todayInput } from "../kit/format"
import { Icon } from "../kit/Icon"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardHeader, CardTitle } from "../kit/primitives/Card"
import { NativeSelect } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input, inputClass } from "../kit/primitives/Input"
import { SuggestionList } from "../kit/primitives/SuggestionList"
import { planName, pricesAsOf, suggestPlans, suggestionLabel, type Suggestion } from "../subscriptions/catalog"
import { MenuView, type MenuItemOption } from "../kit/primitives/Menu"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import {
	currencies,
	DialogFooterButtons,
	dialogFooterClass,
	ErrorState,
	menuTriggerClass,
	PageSkeleton,
	StatCard,
} from "../kit/composites/shared"
import { attempt, errorMessage, failed, loaded, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"
import { forgetCached, patchCached, rememberChange, rollbackCached, showToast, takeChange } from "../data/optimistic"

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
	drawingEpoch: Schema.Number,
	dialogOpen: Schema.Boolean,
	form: Schema.Record(Schema.String, Schema.String),
	openMenu: Schema.NullOr(Schema.String),
	deleteId: Schema.NullOr(Schema.String),
	pending: Schema.Boolean,
	formError: Schema.NullOr(Schema.String),
	suggestOpen: Schema.Boolean,
	activeSuggestion: Schema.Number,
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
	SuggestionsOpened: {},
	SuggestionsClosed: {},
	SuggestionMoved: { delta: Schema.Number },
	SuggestionPicked: { index: Schema.Number },
	DrawingReady: {},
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
	intervalCount: "1",
	currency: "",
	startDate: todayInput(),
})

const frequencyValues = ["daily", "weekly", "monthly", "quarterly", "yearly", "once"] as const
type Frequency = (typeof frequencyValues)[number]

const frequencies: ReadonlyArray<{ value: Frequency; label: string }> = [
	{ value: "daily", label: "Daily" },
	{ value: "weekly", label: "Weekly" },
	{ value: "monthly", label: "Monthly" },
	{ value: "quarterly", label: "Quarterly" },
	{ value: "yearly", label: "Yearly" },
	{ value: "once", label: "Once" },
]

const suggestionListId = "subscription-name-suggestions"
const suggestionId = (index: number) => `${suggestionListId}-${index}`

const suggestionsFor = (form: Form, data: SubscriptionsData | null): ReadonlyArray<Suggestion> =>
	suggestPlans(
		form.name ?? "",
		(data?.subscriptions ?? []).map((subscription) => subscription.name),
	)

const suggestionDetail = (suggestion: Suggestion): string | undefined => {
	if (suggestion._tag === "Previous") return "Saved before"
	const { plan } = suggestion
	const price = formatCurrency(plan.amount, plan.currency)
	return plan.frequency === "once" ? `${price}, one-time` : `${price} / ${plan.frequency}`
}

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
				const frequency = frequencyValues.find((value) => value === form.frequency) ?? "monthly"
				await subscriptions.create({
					name: (form.name ?? "").trim(),
					accountId: form.accountId ?? "",
					categoryId: form.categoryId ?? "",
					amount: numberFrom(form.amount ?? ""),
					currency: form.currency || currency,
					frequency,
					startDate: new Date(start).toISOString(),
					nextRenewalDate: new Date(start).toISOString(),
					status: "active",
					description: null,
					intervalCount: frequency === "once" ? 1 : Math.min(30, Math.max(1, Math.round(numberFrom(form.intervalCount ?? "1")) || 1)),
				})
				return Message.Saved()
			} catch (error) {
				rollbackCached("subscriptions")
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
				if (action === "delete") {
					await subscriptions.delete(id)
					showToast("Subscription deleted", { resource: "subscriptions", id })
				}
				else if (action === "active" || action === "paused" || action === "cancelled") {
					await subscriptions.update(id, { status: action })
					return Message.Saved()
				}
				return Message.Loaded({ result: await reloadResult() })
			} catch (error) {
				rollbackCached("subscriptions")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const statusVariant = (status: SubscriptionItem["status"]) =>
	status === "active" ? "default" : status === "paused" ? "secondary" : "outline"

const statusLabel = (subscription: SubscriptionItem): string =>
	subscription.frequency === "once" && subscription.status === "cancelled" ? "ended" : subscription.status

const statusActions = (subscription: SubscriptionItem): MenuItemOption[] => {
	const { status } = subscription
	const items: MenuItemOption[] = []
	if (subscription.frequency === "once") {
		return [{ value: "delete", label: "Delete", icon: "trash", destructive: true }]
	}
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
		suggestOpen: false,
		activeSuggestion: -1,
			drawingEpoch: 0,
	}),
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<SubscriptionsData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<SubscriptionsData>() }).run(Load.make()),
		OpenDialog: ($) =>
			$.evolve({
				dialogOpen: true,
				form: initialForm(),
				formError: null,
				suggestOpen: false,
				activeSuggestion: -1,
			}),
		CloseDialog: ($) => $.evolve({ dialogOpen: false, formError: null, suggestOpen: false, form: initialForm() }),
		FieldChanged: ($, { name, value }) => {
			const form = { ...$.model.form, [name]: value }
			if (name === "name") {
				return $.evolve({
					form: value.trim() === ($.model.form.name ?? "").trim() ? form : { ...form, currency: "" },
					suggestOpen: true,
					activeSuggestion: -1,
				})
			}
			return $.evolve({ form })
		},
		SuggestionsOpened: ($) => $.evolve({ suggestOpen: true, activeSuggestion: -1 }),
		SuggestionsClosed: ($) => $.evolve({ suggestOpen: false, activeSuggestion: -1 }),
		SuggestionMoved: ($, { delta }) => {
			const count = suggestionsFor($.model.form, valueOf($.model.data as Loaded<SubscriptionsData>)).length
			if (count === 0) return $.model
			const current = $.model.activeSuggestion
			const next =
				current < 0
					? delta > 0
						? 0
						: count - 1
					: (current + delta + count) % count
			return $.evolve({ suggestOpen: true, activeSuggestion: next })
		},
		SuggestionPicked: ($, { index }) => {
			const suggestion = suggestionsFor($.model.form, valueOf($.model.data as Loaded<SubscriptionsData>))[index]
			if (!suggestion) return $.evolve({ suggestOpen: false, activeSuggestion: -1 })
			const form =
				suggestion._tag === "Known"
					? {
							...$.model.form,
							name: planName(suggestion.plan),
							amount: String(suggestion.plan.amount),
							frequency: suggestion.plan.frequency,
							currency: suggestion.plan.currency,
						}
					: { ...$.model.form, name: suggestion.name }
			return $.evolve({ form, suggestOpen: false, activeSuggestion: -1 })
		},
		Submit: ($) => {
			if ($.model.suggestOpen && $.model.activeSuggestion >= 0) return $.model
			const form = $.model.form
			if (!(form.name ?? "").trim()) return $.evolve({ formError: "Name is required" })
			if (!form.accountId) return $.evolve({ formError: "Select an account" })
			if (!form.categoryId) return $.evolve({ formError: "Select a category" })
			if (!(numberFrom(form.amount ?? "") > 0)) return $.evolve({ formError: "Enter an amount greater than zero" })
			const currency =
				valueOf($.model.data as Loaded<SubscriptionsData>)?.accounts.find(
					(account) => account.id === form.accountId,
				)?.currency ?? "KES"
			if ($.model.pending) return $.model
			const data = valueOf($.model.data as Loaded<SubscriptionsData>)
			if (!data) return $.model
			const start = form.startDate ?? todayInput()
			const frequency = frequencyValues.find((value) => value === form.frequency) ?? "monthly"
			const subscription: SubscriptionItem = {
				id: `optimistic-${Date.now()}`,
				name: (form.name ?? "").trim(),
				accountId: form.accountId ?? "",
				categoryId: form.categoryId ?? "",
				amount: numberFrom(form.amount ?? ""),
				currency: form.currency || currency,
				frequency,
				startDate: new Date(start).toISOString(),
				nextRenewalDate: new Date(start).toISOString(),
				status: "active",
				description: null,
				notifyDaysBefore: 3,
				autoRenew: true,
				intervalCount: frequency === "once" ? 1 : Math.min(30, Math.max(1, Math.round(numberFrom(form.intervalCount ?? "1")) || 1)),
			}
			rememberChange("subscriptions", data)
			const next = { ...data, subscriptions: [...data.subscriptions, subscription] }
			patchCached("subscriptions", (key) => key.startsWith("GET /api/subscriptions"), (value) => {
				const current = value as { subscriptions?: SubscriptionItem[] }
				return Array.isArray(current.subscriptions)
					? { ...current, subscriptions: [...current.subscriptions, subscription] }
					: value
			})
			return $.evolve({
				data: loaded(next),
				pending: true,
				formError: null,
				dialogOpen: false,
				suggestOpen: false,
			}).run(Save.make({ form, currency }))
		},
		Saved: ($) => {
			forgetCached("subscriptions")
			takeChange("subscriptions")
			return $.evolve({ pending: false, form: initialForm() }).run(Load.make())
		},
		SaveFailed: ($, { error }) => {
			const previous = takeChange<SubscriptionsData>("subscriptions")
			rollbackCached("subscriptions")
			showToast(error)
			return $.evolve({
				pending: false,
				data: previous ? loaded(previous) : $.model.data,
				formError: error,
				dialogOpen: Boolean(($.model.form.name ?? "").trim()),
			})
		},
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		StatusChanged: ($, { id, status }) => {
			if ($.model.pending) return $.evolve({ openMenu: null })
			const data = valueOf($.model.data as Loaded<SubscriptionsData>)
			if (!data || (status !== "active" && status !== "paused" && status !== "cancelled")) {
				return $.evolve({ openMenu: null }).run(Mutate.make({ id, action: status }))
			}
			rememberChange("subscriptions", data)
			const next = {
				...data,
				subscriptions: data.subscriptions.map((item) => (item.id === id ? { ...item, status } : item)),
			}
			patchCached("subscriptions", (key) => key.startsWith("GET /api/subscriptions"), (value) => {
				const current = value as { subscriptions?: SubscriptionItem[] }
				if (!Array.isArray(current.subscriptions)) return value
				return {
					...current,
					subscriptions: current.subscriptions.map((item) => (item.id === id ? { ...item, status } : item)),
				}
			})
			return $.evolve({ openMenu: null, pending: true, data: loaded(next) }).run(Mutate.make({ id, action: status }))
		},
		AskDelete: ($, { id }) => {
			if ($.model.pending) return $.evolve({ openMenu: null })
			const data = valueOf($.model.data as Loaded<SubscriptionsData>)
			if (!data) return $.evolve({ openMenu: null })
			rememberChange("subscriptions", data)
			const next = { ...data, subscriptions: data.subscriptions.filter((item) => item.id !== id) }
			patchCached("subscriptions", (key) => key.startsWith("GET /api/subscriptions"), (value) => {
				const current = value as { subscriptions?: SubscriptionItem[] }
				if (!Array.isArray(current.subscriptions)) return value
				return { ...current, subscriptions: current.subscriptions.filter((item) => item.id !== id) }
			})
			return $.evolve({ openMenu: null, deleteId: null, pending: true, data: loaded(next) }).run(Mutate.make({ id, action: "delete" }))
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
		const suggestions = suggestionsFor(model.form, data)
		const listOpen = model.dialogOpen && model.suggestOpen && suggestions.length > 0
		const accountCurrency =
			data.accounts.find((account) => account.id === model.form.accountId)?.currency ?? data.settings.baseCurrency
		const amountCurrency = model.form.currency || accountCurrency

		return Page(h, [
			PageHeader(h, {
				title: "Subscriptions",
				action: addButton("Add Subscription"),
			}),
			h.div
				.class("grid gap-4 md:grid-cols-3")
				.children(
					StatCard(h, {
						title: "Monthly Cost",
						icon: Icon(h, { name: "currency-dollar", className: "text-muted-foreground" }),
						value: formatCurrency(data.summary.monthlyBurn, currency),
					}),
					StatCard(h, {
						title: "Active",
						icon: Icon(h, { name: "play", className: "text-chart-2" }),
						value: String(activeCount),
					}),
					StatCard(h, {
						title: "Paused",
						icon: Icon(h, { name: "pause", className: "text-chart-4" }),
						value: String(pausedCount),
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
											.class("flex items-center justify-between py-3")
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
																	h.p.class("text-sm").children(subscription.name),
																	Badge(h, { variant: statusVariant(subscription.status) }, [
																		statusLabel(subscription),
																	]),
																),
															h.p
																.class("text-muted-foreground text-sm")
																.children(
																	...figureContent(
																		h,
																		subscription.frequency === "once"
																			? `${formatCurrency(subscription.amount, subscription.currency)}, one-time`
																			: `${formatCurrency(subscription.amount, subscription.currency)} / ${
																					(subscription.intervalCount ?? 1) > 1
																						? `every ${subscription.intervalCount} ${
																								{
																									daily: "days",
																									weekly: "weeks",
																									monthly: "months",
																									quarterly: "quarters",
																									yearly: "years",
																								}[subscription.frequency]
																							}`
																						: subscription.frequency
																				}`,
																	),
																),
															subscription.frequency === "once"
																? h.p
																		.class("text-muted-foreground text-xs")
																		.children(`Paid: ${formatDate(subscription.startDate)}`)
																: subscription.status === "active"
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
													trigger: Icon(h, { name: "dots-three" }),
													items: statusActions(subscription),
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
								drawing: "subscriptions",
								title: "No subscriptions yet",
								action: h.div.class("mt-4").children(addButton("Add your first subscription", "outline")),
							}),
				]),
			]),
			DialogView(h, {
				key: "create-subscription",
				open: model.dialogOpen,
				title: "Add Subscription",
				onClose: Message.CloseDialog(),
				content: h.form
					.class("flex flex-col gap-4")
					.on("submit", Message.Submit())
					.children(
						Field(h, { label: "Name", for: "name" }, [
							h.input
								.attrs({
									type: "text",
									name: "name",
									id: "name",
									placeholder: "Search popular subscriptions, e.g. Netflix",
									class: inputClass,
									autocomplete: "off",
									role: "combobox",
									"aria-autocomplete": "list",
									"aria-expanded": listOpen ? "true" : "false",
									"aria-controls": suggestionListId,
									"aria-activedescendant":
										listOpen && model.activeSuggestion >= 0 ? suggestionId(model.activeSuggestion) : undefined,
									"data-slot": "input",
								})
								.value(model.form.name ?? "")
								.on("input", ((payload: { readonly value: string }) =>
									Message.FieldChanged({ name: "name", value: payload.value })) as never)
								.on("focus", () => Message.SuggestionsOpened())
								.on("blur", () => Message.SuggestionsClosed())
								.on(
									"keydown",
									(payload: { readonly key: string }) => {
										if (payload.key === "ArrowDown") return Message.SuggestionMoved({ delta: 1 })
										if (payload.key === "ArrowUp") return Message.SuggestionMoved({ delta: -1 })
										if (payload.key === "Escape" && model.suggestOpen) return Message.SuggestionsClosed()
										if (payload.key === "Enter" && listOpen && model.activeSuggestion >= 0) {
											return Message.SuggestionPicked({ index: model.activeSuggestion })
										}
										return undefined
									},
									{ preventDefault: true },
								),
							...(listOpen
								? [
										SuggestionList(h, {
											id: suggestionListId,
											query: model.form.name ?? "",
											activeIndex: model.activeSuggestion,
											options: suggestions.map((suggestion, index) => ({
												id: suggestionId(index),
												label: suggestionLabel(suggestion),
												detail: suggestionDetail(suggestion),
											})),
											footer: `Not listed? Keep typing to add it yourself. Prices as of ${pricesAsOf}.`,
											onPick: (index) => Message.SuggestionPicked({ index }),
										}),
									]
								: []),
						]),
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
								Field(h, { label: `Amount (${amountCurrency})`, for: "amount" }, Input(h, {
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
						model.form.frequency === "once"
							? null
							: Field(h, { label: "Repeat every", for: "intervalCount" }, Input(h, {
									name: "intervalCount",
									type: "number",
									min: "1",
									step: "1",
									value: model.form.intervalCount ?? "1",
									onInput: (value) => Message.FieldChanged({ name: "intervalCount", value }),
								})),
						Field(h, { label: "Start Date", for: "startDate" }, Input(h, {
							name: "startDate",
							type: "date",
							value: model.form.startDate ?? "",
							onInput: (value) => Message.FieldChanged({ name: "startDate", value }),
						})),
						model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
						h.div
							.class(dialogFooterClass)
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
		])
	},
})

export const subscriptionCurrencies = currencies
