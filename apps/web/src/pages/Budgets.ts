import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import type { View } from "effect/ui"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	accounts,
	budgets,
	categories,
	user,
	type Account,
	type BudgetStatus,
	type Category,
	type UserSettings,
} from "../data/client"
import { addDays } from "@plutus/db/period"
import { cn } from "../kit/cn"
import { figureContent } from "../kit/figures"
import { formatCurrency, formatDate, todayInput } from "../kit/format"
import { Icon } from "../kit/Icon"
import { BarChart, Bar } from "../kit/charts/BarChart"
import { ChartTooltip } from "../kit/charts/ChartTooltip"
import { Grid } from "../kit/charts/Grid"
import { RingChart, Ring, RingCenter } from "../kit/charts/RingChart"
import { BarXAxis, YAxis } from "../kit/charts/axes"
import { ShareBar } from "../kit/charts/ShareBar"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { CheckboxView, NativeSelect } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input } from "../kit/primitives/Input"
import { MenuView } from "../kit/primitives/Menu"
import { DialogFooterButtons, dialogFooterClass, ErrorState, menuTriggerClass, PageSkeleton } from "../kit/composites/shared"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import { attempt, errorMessage, failed, loaded, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"
import { forgetCached, patchCached, rememberChange, rollbackCached, showToast, takeChange } from "../data/optimistic"
import type { Budget } from "../data/client"

interface BudgetsData {
	readonly currency: string
	readonly statuses: ReadonlyArray<BudgetStatus>
	readonly categories: ReadonlyArray<Category>
	readonly accounts: ReadonlyArray<Account>
	readonly settings: UserSettings
}

type Form = Readonly<Record<string, string>>

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	dialog: Schema.Literals(["none", "form", "detail", "delete"]),
	editingId: Schema.NullOr(Schema.String),
	detailId: Schema.NullOr(Schema.String),
	deleteId: Schema.NullOr(Schema.String),
	form: Schema.Record(Schema.String, Schema.String),
	accountIds: Schema.Array(Schema.String),
	openMenu: Schema.NullOr(Schema.String),
	pending: Schema.Boolean,
	formError: Schema.NullOr(Schema.String),
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Loaded: { result: Schema.Unknown },
	Retry: {},
	OpenCreate: { categoryId: Schema.String },
	OpenEdit: { id: Schema.String },
	OpenDetail: { id: Schema.String },
	OpenDelete: { id: Schema.String },
	CloseDialog: {},
	FieldChanged: { name: Schema.String, value: Schema.String },
	ToggleAccount: { id: Schema.String, checked: Schema.Boolean },
	Submit: {},
	Saved: {},
	SaveFailed: { error: Schema.String },
	ConfirmDelete: {},
	MenuChanged: { id: Schema.NullOr(Schema.String) },
	MenuPicked: { id: Schema.String, action: Schema.String },
	DrawingReady: {},
})
type Message = typeof Message.Type

const loadData = async (): Promise<BudgetsData> => {
	const [status, categoryResult, accountResult, settingsResult] = await Promise.all([
		budgets.status(),
		categories.list(),
		accounts.list(),
		user.settings(),
	])
	return {
		currency: status.currency,
		statuses: status.budgets,
		categories: categoryResult.categories,
		accounts: accountResult.accounts,
		settings: settingsResult.settings,
	}
}

const Load = Command.make("LoadBudgets", {}, () =>
	attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
)

const Save = Command.make(
	"SaveBudget",
	{
		args: {
			id: Schema.NullOr(Schema.String),
			form: Schema.Record(Schema.String, Schema.String),
			accountIds: Schema.Array(Schema.String),
			currency: Schema.String,
		},
	},
	({ id, form, accountIds, currency }) =>
		Effect.promise(async () => {
			try {
				const period = form.period === "day" || form.period === "week" || form.period === "year" ? form.period : "month"
				const input = {
					categoryId: form.categoryId ? form.categoryId : null,
					amount: numberFrom(form.amount ?? ""),
					currency,
					period,
					resetAnchor: form.resetAnchor || todayInput(),
					accountIds: accountIds.length > 0 ? [...accountIds] : null,
					rolloverEnabled: form.rolloverEnabled === "true",
				} as const
				if (id) await budgets.update(id, input)
				else await budgets.create(input)
				return Message.Saved()
			} catch (error) {
				rollbackCached("budgets")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const Delete = Command.make("DeleteBudget", { args: { id: Schema.String } }, ({ id }) =>
	Effect.promise(async () => {
		try {
			await budgets.delete(id)
		} catch (error) {
			rollbackCached("budgets")
			showToast(errorMessage(error))
			const previous = takeChange<BudgetsData>("budgets")
			return Message.Loaded({ result: previous ? { _tag: "Success", value: previous } : failed(errorMessage(error)) })
		}
		showToast("Budget deleted", { resource: "budgets", id })
		try {
			return Message.Loaded({ result: { _tag: "Success", value: await loadData() } })
		} catch (error) {
			return Message.Loaded({ result: failed(errorMessage(error)) })
		}
	}),
)

const Reorder = Command.make("ReorderBudgets", { args: { ids: Schema.Array(Schema.String) } }, ({ ids }) =>
	Effect.promise(async () => {
		try {
			await budgets.reorder([...ids])
			return Message.Loaded({ result: { _tag: "Success", value: await loadData() } })
		} catch (error) {
			return Message.Loaded({ result: failed(errorMessage(error)) })
		}
	}),
)

const statusLabel: Record<BudgetStatus["status"], string> = {
	onTrack: "On track",
	abovePace: "Above pace",
	nearLimit: "Near limit",
	over: "Over budget",
	ended: "Ended",
	fresh: "No spending yet",
}

const statusClass: Record<BudgetStatus["status"], string> = {
	onTrack: "text-green-600",
	abovePace: "text-amber-600",
	nearLimit: "text-amber-600",
	over: "text-red-600",
	ended: "text-muted-foreground",
	fresh: "text-muted-foreground",
}

const periodWord: Record<BudgetStatus["budget"]["period"], string> = {
	day: "today",
	week: "this week",
	month: "this month",
	year: "this year",
}

const periodName: Record<BudgetStatus["budget"]["period"], string> = {
	day: "Daily",
	week: "Weekly",
	month: "Monthly",
	year: "Yearly",
}

const safeColor = (color: string | undefined) => (color && /^#[0-9a-f]{3,8}$/i.test(color) ? color : "var(--primary)")

const budgetName = (status: BudgetStatus) =>
	status.category ? status.category.name : "Overall"

const rangeLabel = (start: string, end: string) =>
	`${formatDate(`${start}T12:00:00Z`)} – ${formatDate(`${addDays(end, -1)}T12:00:00Z`)}`

const initialForm = (): Form => ({
	categoryId: "",
	amount: "",
	period: "month",
	resetAnchor: todayInput(),
	rolloverEnabled: "false",
})

export const BudgetsPage = Html.component({
	name: "BudgetsPage",
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<BudgetsData>(),
		dialog: "none" as const,
		editingId: null,
		detailId: null,
		deleteId: null,
		form: initialForm(),
		accountIds: [],
		openMenu: null,
		pending: false,
		formError: null,
			drawingEpoch: 0,
	}),
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<BudgetsData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<BudgetsData>() }).run(Load.make()),
		OpenCreate: ($, { categoryId }) => {
			const statuses = valueOf($.model.data as Loaded<BudgetsData>)?.statuses ?? []
			const categoriesList = valueOf($.model.data as Loaded<BudgetsData>)?.categories ?? []
			const hasOverall = statuses.some((item) => item.category === null)
			const taken = new Set(statuses.map((item) => item.budget.categoryId))
			const fallback =
				categoryId ||
				(hasOverall
					? (categoriesList.find((category) => category.type === "expense" && !taken.has(category.id))?.id ?? "")
					: "")
			return $.evolve({
				dialog: "form",
				editingId: null,
				form: { ...initialForm(), categoryId: fallback },
				accountIds: [],
				formError: null,
			})
		},
		OpenEdit: ($, { id }) => {
			const status = valueOf($.model.data as Loaded<BudgetsData>)?.statuses.find((item) => item.budget.id === id)
			if (!status) return $.model
			const budget = status.budget
			return $.evolve({
				dialog: "form",
				editingId: id,
				openMenu: null,
				formError: null,
				accountIds: budget.accountIds ?? [],
				form: {
					categoryId: budget.categoryId ?? "",
					amount: String(budget.amount),
					period: budget.period,
					resetAnchor: budget.resetAnchor,
					rolloverEnabled: budget.rolloverEnabled ? "true" : "false",
				},
			})
		},
		OpenDetail: ($, { id }) => $.evolve({ dialog: "detail", detailId: id }),
		OpenDelete: ($, { id }) => {
			if ($.model.pending) return $.model
			const data = valueOf($.model.data as Loaded<BudgetsData>)
			if (!data) return $.model
			rememberChange("budgets", data)
			const next = { ...data, statuses: data.statuses.filter((item) => item.budget.id !== id) }
			patchCached("budgets", (key) => key.startsWith("GET /api/budgets"), (value) => {
				const current = value as { budgets?: Array<{ id?: string; budget?: { id: string } }> }
				if (!Array.isArray(current.budgets)) return value
				return {
					...current,
					budgets: current.budgets.filter((item) => (item.budget?.id ?? item.id) !== id),
				}
			})
			return $.evolve({ dialog: "none", deleteId: null, openMenu: null, pending: true, data: loaded(next) }).run(Delete.make({ id }))
		},
		CloseDialog: ($) => $.evolve({ dialog: "none", formError: null, detailId: null, deleteId: null }),
		FieldChanged: ($, { name, value }) => $.evolve({ form: { ...$.model.form, [name]: value } }),
		ToggleAccount: ($, { id, checked }) =>
			$.evolve({
				accountIds: checked
					? [...$.model.accountIds.filter((item) => item !== id), id]
					: $.model.accountIds.filter((item) => item !== id),
			}),
		Submit: ($) => {
			if ($.model.pending) return $.model
			const amount = numberFrom($.model.form.amount ?? "")
			if (!(amount > 0)) return $.evolve({ formError: "Enter a budget amount greater than zero" })
			const data = valueOf($.model.data as Loaded<BudgetsData>)
			if (!data) return $.model
			const currency = data.settings.baseCurrency ?? "KES"
			const period = $.model.form.period === "day" || $.model.form.period === "week" || $.model.form.period === "year" ? $.model.form.period : "month"
			const budget: Budget = {
				id: $.model.editingId ?? `optimistic-${Date.now()}`,
				categoryId: $.model.form.categoryId ? $.model.form.categoryId : null,
				amount,
				currency,
				period,
				resetAnchor: $.model.form.resetAnchor || todayInput(),
				accountIds: $.model.accountIds.length > 0 ? [...$.model.accountIds] : null,
				rolloverEnabled: $.model.form.rolloverEnabled === "true",
				rolloverBalance: 0,
				rolloverAnchor: null,
				sortOrder: data.statuses.length,
			}
			const category = data.categories.find((item) => item.id === budget.categoryId)
			const status: BudgetStatus = {
				budget,
				category: category ? { id: category.id, name: category.name, icon: category.icon, color: category.color } : null,
				currency,
				periodStart: budget.resetAnchor,
				periodEnd: budget.resetAnchor,
				limit: amount,
				baseAmount: amount,
				carryIn: null,
				spent: 0,
				remaining: amount,
				share: 0,
				elapsed: 0,
				daysLeft: 0,
				dailyAllowance: 0,
				forecast: 0,
				status: "fresh",
				daily: [],
				history: [],
			}
			rememberChange("budgets", data)
			const next = {
				...data,
				statuses: $.model.editingId
					? data.statuses.map((item) =>
							item.budget.id === $.model.editingId
								? { ...item, budget: { ...item.budget, ...budget, id: item.budget.id }, limit: amount, remaining: amount - item.spent }
								: item,
						)
					: [...data.statuses, status],
			}
			patchCached("budgets", (key) => key.startsWith("GET /api/budgets/status"), (value) => {
				const current = value as { currency?: string; budgets?: BudgetStatus[] }
				if (!Array.isArray(current.budgets) || typeof current.currency !== "string") return value
				return {
					...current,
					budgets: $.model.editingId
						? current.budgets.map((item) =>
								item.budget.id === $.model.editingId
									? { ...item, budget: { ...item.budget, ...budget, id: item.budget.id }, limit: amount, remaining: amount - item.spent }
									: item,
							)
						: [...current.budgets, status],
				}
			})
			return $.evolve({ data: loaded(next), pending: true, formError: null, dialog: "none" }).run(
				Save.make({ id: $.model.editingId, form: $.model.form, accountIds: $.model.accountIds, currency }),
			)
		},
		Saved: ($) => {
			forgetCached("budgets")
			takeChange("budgets")
			return $.evolve({ pending: false, editingId: null }).run(Load.make())
		},
		SaveFailed: ($, { error }) => {
			const previous = takeChange<BudgetsData>("budgets")
			rollbackCached("budgets")
			showToast(error)
			return $.evolve({ pending: false, data: previous ? loaded(previous) : $.model.data, formError: error, dialog: "form" })
		},
		ConfirmDelete: ($) => {
			const id = $.model.deleteId
			if (!id) return $.model
			return $.evolve({ dialog: "none", deleteId: null, pending: true }).run(Delete.make({ id }))
		},
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		MenuPicked: ($, { id, action }) => {
			if (action === "edit") {
				const status = valueOf($.model.data as Loaded<BudgetsData>)?.statuses.find((item) => item.budget.id === id)
				if (!status) return $.evolve({ openMenu: null })
				const budget = status.budget
				return $.evolve({
					dialog: "form",
					editingId: id,
					openMenu: null,
					formError: null,
					accountIds: budget.accountIds ?? [],
					form: {
						categoryId: budget.categoryId ?? "",
						amount: String(budget.amount),
						period: budget.period,
						resetAnchor: budget.resetAnchor,
						rolloverEnabled: budget.rolloverEnabled ? "true" : "false",
					},
				})
			}
			if (action === "delete") {
				if ($.model.pending) return $.evolve({ openMenu: null })
				const data = valueOf($.model.data as Loaded<BudgetsData>)
				if (!data) return $.evolve({ openMenu: null })
				rememberChange("budgets", data)
				const next = { ...data, statuses: data.statuses.filter((item) => item.budget.id !== id) }
				patchCached("budgets", (key) => key.startsWith("GET /api/budgets"), (value) => {
					const current = value as { budgets?: Array<{ id?: string; budget?: { id: string } }> }
					if (!Array.isArray(current.budgets)) return value
					return {
						...current,
						budgets: current.budgets.filter((item) => (item.budget?.id ?? item.id) !== id),
					}
				})
				return $.evolve({ dialog: "none", deleteId: null, openMenu: null, pending: true, data: loaded(next) }).run(Delete.make({ id }))
			}
			if (action === "up" || action === "down") {
				const list = valueOf($.model.data as Loaded<BudgetsData>)?.statuses ?? []
				const categoryBudgets = list.filter((item) => item.category !== null).map((item) => item.budget.id)
				const overall = list.filter((item) => item.category === null).map((item) => item.budget.id)
				const index = categoryBudgets.indexOf(id)
				const target = action === "up" ? index - 1 : index + 1
				if (index < 0 || target < 0 || target >= categoryBudgets.length) return $.evolve({ openMenu: null })
				const next = [...categoryBudgets]
				const [moved] = next.splice(index, 1)
				if (moved) next.splice(target, 0, moved)
				return $.evolve({ openMenu: null }).run(Reorder.make({ ids: [...overall, ...next] }))
			}
			return $.evolve({ openMenu: null })
		},
	},
	subscriptions: () => [
		drawingReadySubscription(Message.DrawingReady()),
		Subscription.make(
			"budgets-data",
			loadStream(loadData, ["budgets", "transactions", "categories", "accounts", "user_settings"]).pipe(
				Stream.map((result) => Message.Loaded({ result })),
			),
		),
	],
	view: (h, model) => {
		const data = valueOf(model.data as Loaded<BudgetsData>)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, { message: "We couldn't load your budgets.", onRetry: Message.Retry() })
			}
			return PageSkeleton(h, { page: "budgets" })
		}

		const fmt = (value: number) => formatCurrency(value, data.currency)
		const overall = data.statuses.find((item) => item.category === null)
		const categoryBudgets = data.statuses.filter((item) => item.category !== null)
		const budgetedCategories = new Set(categoryBudgets.map((item) => item.budget.categoryId))
		const detail = data.statuses.find((item) => item.budget.id === model.detailId)

		const bar = (status: BudgetStatus, color: string) =>
			h.div
				.attrs({
					class: "relative h-2.5 w-full overflow-visible rounded-full bg-muted",
					role: "progressbar",
					"aria-valuemin": "0",
					"aria-valuemax": "100",
					"aria-valuenow": String(Math.round(status.share * 100)),
					"aria-label": `${budgetName(status)}: ${Math.round(status.share * 100)}% used`,
				})
				.children(
					h.div.attrs({
						class: "h-full rounded-full transition-[width]",
						style: `width: ${Math.min(100, status.share * 100)}%; background-color: ${status.status === "over" ? "var(--destructive)" : color}`,
					}),
					status.budget.period !== "day" && status.status !== "ended"
						? h.span.attrs({
								class: "absolute -top-1 h-[18px] w-0.5 rounded-full bg-foreground/70",
								style: `left: ${Math.min(100, status.elapsed * 100)}%`,
								title: `Pace: ${Math.round(status.elapsed * 100)}% of the period has passed`,
								"aria-hidden": "true",
							})
						: null,
				)

		const summaryLines = (status: BudgetStatus): View.Content<Message>[] => [
			h.div.class("flex items-baseline justify-between gap-2").children(
				h.span.class("flex items-baseline gap-1").children(
					h.span.class("text-kpi").children(fmt(status.remaining >= 0 ? status.remaining : Math.abs(status.remaining))),
					h.span.class("text-sm").children(status.remaining >= 0 ? "left" : "over"),
				),
				h.span.class(cn("text-xs", statusClass[status.status])).children(statusLabel[status.status]),
			),
			h.p.class("text-muted-foreground text-xs").children(
				...figureContent(
					h,
					`${fmt(status.spent)} of ${fmt(status.limit)} ${periodWord[status.budget.period]}${status.carryIn ? `, ${status.carryIn >= 0 ? "+" : "−"}${fmt(Math.abs(status.carryIn))} rolled over` : ""}`,
				),
			),
		]

		const categoryCard = (status: BudgetStatus) =>
			h.div.key(status.budget.id).children(Card(h, {}, [
				CardContent(h, { className: "flex flex-col gap-3 pt-4" }, [
					h.div.class("flex items-center justify-between gap-2").children(
						h.button
							.attrs({ type: "button", class: "flex min-h-11 min-w-0 items-center gap-2 text-left hover:underline" })
							.on("click", Message.OpenDetail({ id: status.budget.id }))
							.children(budgetName(status)),
						h.div.class("flex items-center gap-1").children(
							h.span.class("text-muted-foreground text-xs").children(periodName[status.budget.period]),
							MenuView(h, {
								key: `budget-menu-${status.budget.id}`,
								open: model.openMenu === status.budget.id,
								trigger: [Icon(h, { name: "dots-three" })],
								triggerClassName: menuTriggerClass,
								triggerLabel: `Actions for ${budgetName(status)}`,
								items: [
									{ value: "edit", label: "Edit", icon: "pencil-simple" },
									{ value: "up", label: "Move up", icon: "arrow-up-right" },
									{ value: "down", label: "Move down", icon: "arrow-down-right" },
									{ value: "delete", label: "Delete", icon: "trash", destructive: true },
								],
								onOpenChange: (open) => Message.MenuChanged({ id: open ? status.budget.id : null }),
								onPick: (action) => Message.MenuPicked({ id: status.budget.id, action }),
							}),
						),
					),
					bar(status, safeColor(status.category?.color)),
					...summaryLines(status),
					h.p.class("text-muted-foreground text-xs").children(
						...figureContent(
							h,
							`≈ ${fmt(status.dailyAllowance)} a day, forecast ${fmt(status.forecast)}, ${status.daysLeft} day${status.daysLeft === 1 ? "" : "s"} to go`,
						),
					),
				]),
			]))

		const expenseCategories = data.categories.filter(
			(category) => category.type === "expense" && (!budgetedCategories.has(category.id) || category.id === model.form.categoryId),
		)

		const formContent = [
			h.form
				.class("flex flex-col gap-4")
				.on("submit", Message.Submit())
				.children(
					model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
					Field(
						h,
						{ label: "Budget for", for: "categoryId" },
						NativeSelect(h, {
							name: "categoryId",
							value: model.form.categoryId ?? "",
							placeholder: "Overall (all spending)",
							disabled: model.editingId !== null,
							options: expenseCategories.map((category) => ({
								value: category.id,
								label: category.name,
							})),
							onChange: (value) => Message.FieldChanged({ name: "categoryId", value }),
						}),
					),
					Field(
						h,
						{ label: `Amount (${data.currency})`, for: "amount" },
						Input(h, {
							name: "amount",
							type: "number",
							min: "0",
							step: "0.01",
							value: model.form.amount ?? "",
							onInput: (value) => Message.FieldChanged({ name: "amount", value }),
						}),
					),
					Field(
						h,
						{ label: "Period", for: "period" },
						NativeSelect(h, {
							name: "period",
							value: model.form.period ?? "month",
							options: [
								{ value: "day", label: "Daily" },
								{ value: "week", label: "Weekly" },
								{ value: "month", label: "Monthly" },
								{ value: "year", label: "Yearly" },
							],
							onChange: (value) => Message.FieldChanged({ name: "period", value }),
						}),
					),
					Field(
						h,
						{ label: "Resets from", for: "resetAnchor" },
						Input(h, {
							name: "resetAnchor",
							type: "date",
							value: model.form.resetAnchor ?? "",
							onInput: (value) => Message.FieldChanged({ name: "resetAnchor", value }),
						}),
					),
					CheckboxView(h, {
						key: "budget-rollover",
						checked: model.form.rolloverEnabled === "true",
						label: "Roll over unspent money",
						description: "What's left, or overspent, carries into the next period.",
						onToggle: (checked) => Message.FieldChanged({ name: "rolloverEnabled", value: checked ? "true" : "false" }),
					}),
					data.accounts.length > 1
						? h.fieldset.class("flex flex-col gap-2").children(
								h.legend.class("mb-1 text-sm").children("Accounts"),
								h.p.class("text-muted-foreground text-xs").children("Leave all unchecked to count every account."),
								...data.accounts.map((account) =>
									CheckboxView(h, {
										key: `budget-account-${account.id}`,
										checked: model.accountIds.includes(account.id),
										label: account.name,
										onToggle: (checked) => Message.ToggleAccount({ id: account.id, checked }),
									}),
								),
							)
						: null,
					h.div.class(dialogFooterClass).children(
						DialogFooterButtons(h, {
							onCancel: Message.CloseDialog(),
							submitLabel: model.editingId ? "Save changes" : "Create budget",
							pendingLabel: "Saving…",
							pending: model.pending,
						}),
					),
				),
		]

		const detailContent = detail
			? [
					h.div.class("flex flex-col gap-4").children(
						h.div.class("flex items-center justify-between").children(
							h.div.children(
								h.p.class("text-kpi").children(fmt(detail.spent)),
								h.p.class("text-muted-foreground text-sm").children(
									...figureContent(h, `of ${fmt(detail.limit)}, ${rangeLabel(detail.periodStart, detail.periodEnd)}`),
								),
							),
							h.span.class(cn("text-sm", statusClass[detail.status])).children(statusLabel[detail.status]),
						),
						bar(detail, safeColor(detail.category?.color)),
						h.div.class("grid grid-cols-3 gap-2 text-center").children(
							[
								["Left", detail.remaining >= 0 ? fmt(detail.remaining) : `−${fmt(Math.abs(detail.remaining))}`],
								["A day", `≈ ${fmt(detail.dailyAllowance)}`],
								["Forecast", fmt(detail.forecast)],
							].map(([label, value]) =>
								h.div.key(label).class("rounded-lg bg-muted p-2").children(
									h.p.class("text-muted-foreground text-xs").children(label ?? ""),
									h.p.class("text-sm").children(...figureContent(h, value ?? "")),
								),
							),
						),
						detail.daily.length > 0
							? h.div.children(
									h.p.class("mb-2 text-sm").children("Daily spending"),
									BarChart(h, {
										id: "budget-daily",
										data: detail.daily.map((item) => ({
											name: String(Number(item.date.slice(8, 10))),
											daily: item.spent,
										})),
										children: [
											Grid(),
											Bar({ dataKey: "daily", label: "Spent", fill: safeColor(detail.category?.color) }),
											BarXAxis(),
											YAxis({ formatValue: fmt }),
											ChartTooltip.child({
												formatValue: fmt,
												showCrosshair: false,
												showDatePill: false,
											}),
										],
										referenceLine: {
											value: detail.limit / Math.max(1, detail.daily.length > 0 ? daysOf(detail) : 1),
											label: "Daily budget",
										},
										height: 180,
										label: "Spending on each day of this period",
									}),
								)
							: null,
						h.div.children(
							h.p.class("mb-2 text-sm").children("History"),
							detail.history.length === 0
								? h.p.class("text-muted-foreground text-sm").children("No earlier periods yet")
								: h.div.class("flex flex-col").children(
										detail.history.map((item) =>
											h.div
												.key(item.start)
												.class("flex items-center justify-between border-b py-2 text-sm last:border-0")
												.children(
													h.span.children(rangeLabel(item.start, item.end)),
													h.span
														.class(cn(item.over && "text-red-600"))
														.children(...figureContent(h, `${fmt(item.spent)} of ${fmt(item.limit)}`)),
												),
										),
									),
						),
						h.a
							.attrs({
								href: `/transactions?${detail.category ? `categoryId=${detail.category.id}&` : ""}start=${detail.periodStart}&end=${addDays(detail.periodEnd, -1)}`,
								class: "text-primary text-sm underline-offset-4 hover:underline",
							})
							.children("View transactions"),
					),
				]
			: []

		return Page(h, [
			PageHeader(h, {
				title: "Budgets",
				action: Button(h, {}, [Icon(h, { name: "plus" }), "New budget"]).on("click", Message.OpenCreate({ categoryId: "" })),
			}),
			data.statuses.length === 0
				? EmptyState(h, {
						drawing: "budget",
						title: "No budgets yet",
						description: "Create an overall budget or a budget for a category.",
						action: Button(h, { className: "mt-4" }, ["Create a budget"]).on("click", Message.OpenCreate({ categoryId: "" })),
					})
				: null,
			overall
				? Card(h, {}, [
						CardHeader(h, { className: "flex flex-row items-start justify-between" }, [
							h.div.children(
								CardTitle(h, {}, ["Overall budget"]),
								CardDescription(h, {}, [`${periodName[overall.budget.period]}, ${rangeLabel(overall.periodStart, overall.periodEnd)}`]),
							),
							MenuView(h, {
								key: "budget-menu-overall",
								open: model.openMenu === overall.budget.id,
								trigger: [Icon(h, { name: "dots-three" })],
								triggerClassName: menuTriggerClass,
								triggerLabel: "Actions for overall budget",
								items: [
									{ value: "edit", label: "Edit", icon: "pencil-simple" },
									{ value: "delete", label: "Delete", icon: "trash", destructive: true },
								],
								onOpenChange: (open) => Message.MenuChanged({ id: open ? overall.budget.id : null }),
								onPick: (action) => Message.MenuPicked({ id: overall.budget.id, action }),
							}),
						]),
						CardContent(h, {}, [
							h.button
								.attrs({ type: "button", class: "grid w-full gap-6 text-left md:grid-cols-[200px_1fr] md:items-center" })
								.on("click", Message.OpenDetail({ id: overall.budget.id }))
								.children(
									h.div.class("flex justify-center").children(
										RingChart(h, {
											arc: 0.75,
											size: 180,
											strokeWidth: 14,
											data: [
												{
													label: "Used",
													value: overall.share * 100,
													maxValue: 100,
													color: overall.status === "over" ? "var(--destructive)" : "var(--primary)",
												},
											],
											label: "Share of the overall budget used",
											children: [
												Ring({
													index: 0,
													color: overall.status === "over" ? "var(--destructive)" : "var(--primary)",
												}),
												RingCenter({
													value: `${Math.round(overall.limit > 0 ? (overall.spent / overall.limit) * 100 : 0)}%`,
													label: "used",
												}),
											],
										}),
									),
									h.div.class("flex flex-col gap-3").children(
										...summaryLines(overall),
										h.p.class("text-muted-foreground text-sm").children(
											...figureContent(
												h,
												`≈ ${fmt(overall.dailyAllowance)} a day, forecast ${fmt(overall.forecast)}`,
											),
										),
										categoryBudgets.length > 0
											? h.div.class("flex flex-col gap-2").children(
													h.p.class("text-muted-foreground text-xs").children("Split by category budget"),
													ShareBar(h, {
														segments: categoryBudgets.map((item) => ({
															key: item.budget.id,
															label: item.category?.name ?? "",
															value: item.spent,
															color: safeColor(item.category?.color),
														})),
													}),
												)
											: null,
									),
								),
						]),
					])
				: data.statuses.length > 0
					? h.div.children(
							Button(h, { variant: "outline" }, [Icon(h, { name: "plus" }), "Add overall budget"]).on(
								"click",
								Message.OpenCreate({ categoryId: "" }),
							),
						)
					: null,
			categoryBudgets.length > 0
				? h.div.class("flex flex-col gap-3").children(
						h.h2.class("text-title").children("Category budgets"),
						h.div.class("grid gap-4 md:grid-cols-2").children(categoryBudgets.map(categoryCard)),
					)
				: null,
			DialogView(h, {
				key: "budget-form",
				open: model.dialog === "form",
				title: model.editingId ? "Edit budget" : "New budget",
				onClose: Message.CloseDialog(),
				content: formContent,
			}),
			DialogView(h, {
				key: "budget-detail",
				open: model.dialog === "detail" && detail !== undefined,
				title: detail ? budgetName(detail) : "Budget",
				onClose: Message.CloseDialog(),
				className: "md:max-w-lg",
				content: detailContent,
				footer: detail
					? [
							Button(h, { variant: "outline" }, ["Edit"]).on("click", Message.OpenEdit({ id: detail.budget.id })),
						]
					: undefined,
			}),
		])
	},
})

const daysOf = (status: BudgetStatus): number =>
	Math.max(1, Math.round((Date.parse(status.periodEnd) - Date.parse(status.periodStart)) / 86_400_000))
