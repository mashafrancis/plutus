import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { goals, user, type Goal, type UserSettings } from "../data/client"
import { cn } from "../kit/cn"
import { figureContent } from "../kit/figures"
import { formatCurrency, formatDate, formatPercent } from "../kit/format"
import { Icon } from "../kit/Icon"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { NativeSelect } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input } from "../kit/primitives/Input"
import { MenuView, type MenuItemOption } from "../kit/primitives/Menu"
import { Progress } from "../kit/primitives/Skeleton"
import { RingChart, Ring, RingCenter } from "../kit/charts/RingChart"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import {
	currencies,
	DialogFooterButtons,
	dialogFooterClass,
	ErrorState,
	menuTriggerClass,
	PageSkeleton,
	SectionTitle,
} from "../kit/composites/shared"
import { attempt, errorMessage, failed, loaded, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"
import { forgetCached, patchCached, rememberChange, rollbackCached, showToast, takeChange } from "../data/optimistic"

interface GoalsData {
	readonly goals: ReadonlyArray<Goal>
	readonly settings: UserSettings
}

type Form = Readonly<Record<string, string>>

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	showCompleted: Schema.Boolean,
	dialogOpen: Schema.Boolean,
	editingId: Schema.NullOr(Schema.String),
	form: Schema.Record(Schema.String, Schema.String),
	openMenu: Schema.NullOr(Schema.String),
	deleteId: Schema.NullOr(Schema.String),
	progressId: Schema.NullOr(Schema.String),
	progressAmount: Schema.String,
	pending: Schema.Boolean,
	formError: Schema.NullOr(Schema.String),
	progressError: Schema.NullOr(Schema.String),
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Loaded: { result: Schema.Unknown },
	Retry: {},
	ToggleCompleted: {},
	OpenDialog: {},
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
	ProgressChanged: { value: Schema.String },
	CancelProgress: {},
	SubmitProgress: { id: Schema.String },
	ProgressSaved: {},
	ProgressFailed: { error: Schema.String },
	DrawingReady: {},
})
type Message = typeof Message.Type

const loadData = async (): Promise<GoalsData> => {
	const [goalResult, settingsResult] = await Promise.all([goals.list(true), user.settings()])
	return { goals: goalResult.goals, settings: settingsResult.settings }
}

const initialForm: Form = {
	name: "",
	targetAmount: "",
	currentAmount: "0",
	currency: "KES",
	targetDate: "",
	kind: "savings",
	interestRate: "",
	monthlyAmount: "",
	paused: "false",
}

const Load = Command.make("LoadGoals", {}, () =>
	attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
)

const optionalNumber = (value: string | undefined): number | null => {
	if (!value || !value.trim()) return null
	const parsed = numberFrom(value)
	return Number.isFinite(parsed) ? parsed : null
}

const Create = Command.make(
	"CreateGoal",
	{ args: { id: Schema.NullOr(Schema.String), form: Schema.Record(Schema.String, Schema.String) } },
	({ id, form }) =>
		Effect.promise(async () => {
			try {
				const input = {
					name: (form.name ?? "").trim(),
					targetAmount: numberFrom(form.targetAmount ?? ""),
					currentAmount: numberFrom(form.currentAmount ?? "0"),
					currency: form.currency ?? "KES",
					targetDate: form.targetDate ? new Date(form.targetDate).toISOString() : null,
					kind: form.kind === "debt" ? ("debt" as const) : ("savings" as const),
					interestRate: form.kind === "debt" ? optionalNumber(form.interestRate) : null,
					monthlyAmount: optionalNumber(form.monthlyAmount),
					paused: form.paused === "true",
				}
				if (id) await goals.update(id, input)
				else await goals.create({ ...input, accountId: null, icon: null, color: null })
				return Message.Saved()
			} catch (error) {
				rollbackCached("goals")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const Mutate = Command.make("MutateGoal", { args: { id: Schema.String, action: Schema.String } }, ({ id, action }) =>
	Effect.promise(async () => {
		try {
			if (action === "delete") {
				await goals.delete(id)
				showToast("Goal deleted", { resource: "goals", id })
				try {
					return Message.Loaded({ result: { _tag: "Success", value: await loadData() } })
				} catch (error) {
					return Message.Loaded({ result: failed(errorMessage(error)) })
				}
			}
			else if (action === "complete") await goals.update(id, { isCompleted: true })
			else if (action === "pause") await goals.update(id, { paused: true })
			else if (action === "resume") await goals.update(id, { paused: false })
			return Message.Saved()
		} catch (error) {
			if (action === "delete") {
				rollbackCached("goals")
				showToast(errorMessage(error))
				const previous = takeChange<GoalsData>("goals")
				return Message.Loaded({ result: previous ? { _tag: "Success", value: previous } : failed(errorMessage(error)) })
			}
			rollbackCached("goals")
			return Message.SaveFailed({ error: errorMessage(error) })
		}
	}),
)

const Contribute = Command.make(
	"ContributeToGoal",
	{ args: { id: Schema.String, amount: Schema.Number } },
	({ id, amount }) =>
		Effect.promise(async () => {
			try {
				await goals.contribute(id, amount)
				return Message.ProgressSaved()
			} catch (error) {
				rollbackCached("goals")
				return Message.ProgressFailed({ error: errorMessage(error) })
			}
		}),
)

const progressOf = (goal: Goal): number =>
	goal.targetAmount > 0 ? (goal.currentAmount / goal.targetAmount) * 100 : 0

export interface GoalPaceView {
	readonly status: "On track" | "Behind" | "Not started" | "Paused" | "Overdue" | "Reached" | "Paid off"
	readonly monthlyNeeded: number | null
	readonly monthsDifference: number | null
	readonly payoffMonths: number | null
}

const dayMs = 86_400_000

/** Months needed to pay off a balance with a monthly payment and annual interest. */
export const debtPayoffMonths = (balance: number, monthlyPayment: number, annualRatePercent: number): number | null => {
	if (balance <= 0) return 0
	if (monthlyPayment <= 0) return null
	const monthlyRate = annualRatePercent / 100 / 12
	if (monthlyRate <= 0) return Math.ceil(balance / monthlyPayment)
	if (monthlyPayment <= balance * monthlyRate) return null
	return Math.ceil(-Math.log(1 - (monthlyRate * balance) / monthlyPayment) / Math.log(1 + monthlyRate))
}

/** Pacing for a goal or debt, matching the statuses shown on Insights. */
export const goalPaceView = (goal: Goal, today = new Date()): GoalPaceView => {
	const remaining = Math.max(0, goal.targetAmount - goal.currentAmount)
	const debt = goal.kind === "debt"
	const done = goal.isCompleted || remaining <= 0
	const payoffMonths = debt ? debtPayoffMonths(remaining, goal.monthlyAmount ?? 0, goal.interestRate ?? 0) : null
	if (done) return { status: debt ? "Paid off" : "Reached", monthlyNeeded: 0, monthsDifference: null, payoffMonths }
	if (goal.paused) return { status: "Paused", monthlyNeeded: goal.monthlyAmount ?? null, monthsDifference: null, payoffMonths }
	if (goal.currentAmount <= 0 && !goal.monthlyAmount) {
		return { status: "Not started", monthlyNeeded: null, monthsDifference: null, payoffMonths }
	}
	const target = goal.targetDate ? new Date(goal.targetDate) : null
	if (target && target.getTime() < today.getTime() - dayMs) {
		return { status: "Overdue", monthlyNeeded: remaining, monthsDifference: null, payoffMonths }
	}
	const created = goal.createdAt ? new Date(goal.createdAt) : today
	const elapsedDays = Math.max(1, (today.getTime() - created.getTime()) / dayMs)
	const monthlyRate = goal.monthlyAmount ?? (goal.currentAmount / elapsedDays) * 30.4375
	if (!target) {
		return {
			status: goal.currentAmount > 0 || (goal.monthlyAmount ?? 0) > 0 ? "On track" : "Not started",
			monthlyNeeded: goal.monthlyAmount ?? null,
			monthsDifference: null,
			payoffMonths,
		}
	}
	const monthsLeft = Math.max(1 / 30, (target.getTime() - today.getTime()) / dayMs / 30.4375)
	const monthlyNeeded = remaining / monthsLeft
	if (monthlyRate <= 0) return { status: "Not started", monthlyNeeded, monthsDifference: null, payoffMonths }
	const monthsDifference = Math.round(monthsLeft - remaining / monthlyRate)
	return {
		status: monthlyRate + 1e-9 >= monthlyNeeded ? "On track" : "Behind",
		monthlyNeeded,
		monthsDifference,
		payoffMonths,
	}
}

export const GoalsPage = Html.component({
	name: "GoalsPage",
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<GoalsData>(),
		showCompleted: false,
		dialogOpen: false,
		editingId: null,
		form: initialForm,
		openMenu: null,
		deleteId: null,
		progressId: null,
		progressAmount: "",
		pending: false,
		formError: null,
		progressError: null,
			drawingEpoch: 0,
	}),
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<GoalsData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<GoalsData>() }).run(Load.make()),
		ToggleCompleted: ($) => $.evolve({ showCompleted: !$.model.showCompleted }),
		OpenDialog: ($) => {
			const currency = valueOf($.model.data as Loaded<GoalsData>)?.settings.baseCurrency ?? "KES"
			return $.evolve({ dialogOpen: true, editingId: null, form: { ...initialForm, currency }, formError: null })
		},
		OpenEdit: ($, { id }) => {
			const goal = valueOf($.model.data as Loaded<GoalsData>)?.goals.find((item) => item.id === id)
			if (!goal) return $.evolve({ openMenu: null })
			return $.evolve({
				dialogOpen: true,
				editingId: id,
				openMenu: null,
				formError: null,
				form: {
					name: goal.name,
					targetAmount: String(goal.targetAmount),
					currentAmount: String(goal.currentAmount),
					currency: goal.currency,
					targetDate: goal.targetDate ? goal.targetDate.slice(0, 10) : "",
					kind: goal.kind ?? "savings",
					interestRate: goal.interestRate === null || goal.interestRate === undefined ? "" : String(goal.interestRate),
					monthlyAmount: goal.monthlyAmount === null || goal.monthlyAmount === undefined ? "" : String(goal.monthlyAmount),
					paused: goal.paused ? "true" : "false",
				},
			})
		},
		CloseDialog: ($) => $.evolve({ dialogOpen: false, editingId: null, formError: null, form: initialForm }),
		FieldChanged: ($, { name, value }) => $.evolve({ form: { ...$.model.form, [name]: value } }),
		Submit: ($) => {
			if ($.model.pending) return $.model
			const form = $.model.form
			if (!(form.name ?? "").trim()) return $.evolve({ formError: "Goal name is required" })
			if (!(numberFrom(form.targetAmount ?? "") > 0)) {
				return $.evolve({ formError: "Enter a target amount greater than zero" })
			}
			if (numberFrom(form.currentAmount ?? "0") < 0) {
				return $.evolve({ formError: "Current progress cannot be negative" })
			}
			const data = valueOf($.model.data as Loaded<GoalsData>)
			if (!data) return $.model
			const goal: Goal = {
				id: $.model.editingId ?? `optimistic-${Date.now()}`,
				name: (form.name ?? "").trim(),
				targetAmount: numberFrom(form.targetAmount ?? ""),
				currentAmount: numberFrom(form.currentAmount ?? "0"),
				currency: form.currency ?? "KES",
				targetDate: form.targetDate ? new Date(form.targetDate).toISOString() : null,
				accountId: null,
				icon: null,
				color: null,
				isCompleted: false,
				kind: form.kind === "debt" ? "debt" : "savings",
				interestRate: form.kind === "debt" ? optionalNumber(form.interestRate) : null,
				monthlyAmount: optionalNumber(form.monthlyAmount),
				paused: form.paused === "true",
			}
			rememberChange("goals", data)
			const next = {
				...data,
				goals: $.model.editingId
					? data.goals.map((item) => (item.id === $.model.editingId ? { ...item, ...goal, id: item.id } : item))
					: [...data.goals, goal],
			}
			patchCached("goals", (key) => key.startsWith("GET /api/goals"), (value) => {
				const current = value as { goals?: Goal[] }
				if (!Array.isArray(current.goals)) return value
				return {
					...current,
					goals: $.model.editingId
						? current.goals.map((item) => (item.id === $.model.editingId ? { ...item, ...goal, id: item.id } : item))
						: [...current.goals, goal],
				}
			})
			return $.evolve({
				data: loaded(next),
				pending: true,
				formError: null,
				dialogOpen: false,
			}).run(Create.make({ id: $.model.editingId, form }))
		},
		Saved: ($) => {
			forgetCached("goals")
			takeChange("goals")
			return $.evolve({ pending: false, editingId: null, form: initialForm }).run(Load.make())
		},
		SaveFailed: ($, { error }) => {
			const previous = takeChange<GoalsData>("goals")
			rollbackCached("goals")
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
			if (action === "progress") {
				return $.evolve({ openMenu: null, progressId: id, progressAmount: "", progressError: null })
			}
			if (action === "delete") {
				if ($.model.pending) return $.evolve({ openMenu: null })
				const data = valueOf($.model.data as Loaded<GoalsData>)
				if (!data) return $.evolve({ openMenu: null })
				rememberChange("goals", data)
				const next = { ...data, goals: data.goals.filter((goal) => goal.id !== id) }
				patchCached("goals", (key) => key.startsWith("GET /api/goals"), (value) => {
					const current = value as { goals?: Goal[] }
					if (!Array.isArray(current.goals)) return value
					return { ...current, goals: current.goals.filter((goal) => goal.id !== id) }
				})
				return $.evolve({ openMenu: null, pending: true, data: loaded(next) }).run(Mutate.make({ id, action: "delete" }))
			}
			if (action === "edit") {
				const goal = valueOf($.model.data as Loaded<GoalsData>)?.goals.find((item) => item.id === id)
				if (!goal) return $.evolve({ openMenu: null })
				return $.evolve({
					dialogOpen: true,
					editingId: id,
					openMenu: null,
					formError: null,
					form: {
						name: goal.name,
						targetAmount: String(goal.targetAmount),
						currentAmount: String(goal.currentAmount),
						currency: goal.currency,
						targetDate: goal.targetDate ? goal.targetDate.slice(0, 10) : "",
						kind: goal.kind ?? "savings",
						interestRate: goal.interestRate === null || goal.interestRate === undefined ? "" : String(goal.interestRate),
						monthlyAmount: goal.monthlyAmount === null || goal.monthlyAmount === undefined ? "" : String(goal.monthlyAmount),
						paused: goal.paused ? "true" : "false",
					},
				})
			}
			if (action === "pause" || action === "resume" || action === "complete") {
				if ($.model.pending) return $.evolve({ openMenu: null })
				const data = valueOf($.model.data as Loaded<GoalsData>)
				if (!data) return $.evolve({ openMenu: null }).run(Mutate.make({ id, action }))
				rememberChange("goals", data)
				const next = {
					...data,
					goals: data.goals.map((goal) =>
						goal.id !== id
							? goal
							: action === "complete"
								? { ...goal, isCompleted: true }
								: { ...goal, paused: action === "pause" },
					),
				}
				patchCached("goals", (key) => key.startsWith("GET /api/goals"), (value) => {
					const current = value as { goals?: Goal[] }
					if (!Array.isArray(current.goals)) return value
					return {
						...current,
						goals: current.goals.map((goal) =>
							goal.id !== id
								? goal
								: action === "complete"
									? { ...goal, isCompleted: true }
									: { ...goal, paused: action === "pause" },
						),
					}
				})
				return $.evolve({ openMenu: null, pending: true, data: loaded(next) }).run(Mutate.make({ id, action }))
			}
			return $.evolve({ openMenu: null }).run(Mutate.make({ id, action }))
		},
		CancelDelete: ($) => $.evolve({ deleteId: null }),
		ConfirmDelete: ($) => {
			const id = $.model.deleteId
			if (!id) return $.model
			return $.evolve({ deleteId: null, pending: true }).run(Mutate.make({ id, action: "delete" }))
		},
		ProgressChanged: ($, { value }) => $.evolve({ progressAmount: value, progressError: null }),
		CancelProgress: ($) => $.evolve({ progressId: null, progressAmount: "", progressError: null }),
		SubmitProgress: ($, { id }) => {
			const amount = numberFrom($.model.progressAmount)
			if (!(amount > 0)) return $.evolve({ progressError: "Enter an amount greater than zero" })
			if ($.model.pending) return $.model
			const data = valueOf($.model.data as Loaded<GoalsData>)
			if (data) {
				rememberChange("goals", data)
				const next = {
					...data,
					goals: data.goals.map((goal) =>
						goal.id === id ? { ...goal, currentAmount: goal.currentAmount + amount } : goal,
					),
				}
				patchCached("goals", (key) => key.startsWith("GET /api/goals"), (value) => {
					const current = value as { goals?: Goal[] }
					if (!Array.isArray(current.goals)) return value
					return {
						...current,
						goals: current.goals.map((goal) =>
							goal.id === id ? { ...goal, currentAmount: goal.currentAmount + amount } : goal,
						),
					}
				})
				return $.evolve({ pending: true, progressError: null, data: loaded(next), progressId: null, progressAmount: "" }).run(
					Contribute.make({ id, amount }),
				)
			}
			return $.evolve({ pending: true, progressError: null }).run(Contribute.make({ id, amount }))
		},
		ProgressSaved: ($) => {
			forgetCached("goals")
			takeChange("goals")
			return $.evolve({ pending: false, progressId: null, progressAmount: "" }).run(Load.make())
		},
		ProgressFailed: ($, { error }) => {
			const previous = takeChange<GoalsData>("goals")
			rollbackCached("goals")
			showToast(error)
			return $.evolve({ pending: false, progressError: error, data: previous ? loaded(previous) : $.model.data })
		},
	},
	subscriptions: () => [
		drawingReadySubscription(Message.DrawingReady()),
		Subscription.make(
			"goals-data",
			loadStream(loadData, ["goals"]).pipe(Stream.map((result) => Message.Loaded({ result }))),
		),
	],
	view: (h, model) => {
		const data = valueOf(model.data as Loaded<GoalsData>)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, {
					message: "We couldn't load your goals.",
					onRetry: Message.Retry(),
				})
			}
			return PageSkeleton(h, { page: "goals" })
		}

		const activeGoals = data.goals.filter((goal) => !goal.isCompleted)
		const completedGoals = data.goals.filter((goal) => goal.isCompleted)
		const totalTarget = activeGoals.reduce((sum, goal) => sum + goal.targetAmount, 0)
		const totalProgress = activeGoals.reduce((sum, goal) => sum + goal.currentAmount, 0)
		const overallPercent = totalTarget > 0 ? (totalProgress / totalTarget) * 100 : 0
		const currency = data.settings.baseCurrency

		const addButton = (label: string, variant: "default" | "outline" = "default") =>
			Button(h, { variant }, [Icon(h, { name: "plus" }), label]).on("click", Message.OpenDialog())

		const goalCard = (goal: Goal, isCompleted: boolean) => {
			const progress = progressOf(goal)
			const remaining = goal.targetAmount - goal.currentAmount
			const items: MenuItemOption[] = isCompleted
				? [{ value: "delete", label: "Delete", icon: "trash", destructive: true }]
				: [
						{ value: "progress", label: goal.kind === "debt" ? "Record Payment" : "Add Progress", icon: "plus" },
						{ value: "edit", label: "Edit", icon: "pencil-simple" },
						goal.paused
							? { value: "resume", label: "Resume", icon: "play" }
							: { value: "pause", label: "Pause", icon: "pause" },
						{ value: "complete", label: goal.kind === "debt" ? "Mark Paid Off" : "Mark Complete", icon: "check" },
						{ value: "delete", label: "Delete", icon: "trash", destructive: true },
					]
			const pace = goalPaceView(goal)
			const paceVariant =
				pace.status === "Behind" || pace.status === "Overdue"
					? "destructive"
					: pace.status === "On track" || pace.status === "Reached" || pace.status === "Paid off"
						? "default"
						: "secondary"
			return Card(h, { className: cn(isCompleted && "opacity-60") }, [
				CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
					h.div
						.class("flex items-center gap-2")
						.children(
							h.span
								.class("flex size-8 items-center justify-center rounded-full bg-primary/10 text-primary")
								.children(Icon(h, { name: goal.kind === "debt" ? "credit-card" : "target", className: "size-4" })),
							h.div.children(
								h.div
									.class("flex items-center gap-2")
									.children(
										CardTitle(h, {}, [goal.name]),
										goal.kind === "debt" ? Badge(h, { variant: "outline" }, ["Debt"]) : null,
									),
								goal.targetDate
									? CardDescription(h, {}, [`Target: ${formatDate(goal.targetDate)}`])
									: null,
							),
						),
					MenuView(h, {
						key: `goal-menu-${goal.id}`,
						open: model.openMenu === goal.id,
						triggerLabel: "Goal options",
						triggerClassName: menuTriggerClass,
						trigger: Icon(h, { name: "dots-three" }),
						items,
						onOpenChange: (open) => Message.MenuChanged({ id: open ? goal.id : null }),
						onPick: (action) => Message.MenuPicked({ id: goal.id, action }),
					}),
				]),
				CardContent(h, {}, [
					h.div
						.class("flex items-baseline justify-between")
						.children(
							h.span.class("text-kpi").children(formatCurrency(goal.currentAmount, goal.currency)),
							h.span
								.class("text-muted-foreground text-sm")
								.children(...figureContent(h, `of ${formatCurrency(goal.targetAmount, goal.currency)}`)),
						),
					Progress(h, { value: Math.min(progress, 100), className: "mt-2" }),
					h.div
						.class("mt-2 flex items-center justify-between text-muted-foreground text-xs")
						.children(
							h.span.children(...figureContent(h, `${formatPercent(progress)} complete`)),
							!isCompleted && remaining > 0
								? h.span.children(...figureContent(h, `${formatCurrency(remaining, goal.currency)} to go`))
								: null,
							isCompleted ? Badge(h, { variant: "default" }, [goal.kind === "debt" ? "Paid off" : "Completed"]) : null,
						),
					h.div
						.class("mt-3 flex flex-wrap items-center gap-2 text-xs")
						.children(
							Badge(h, { variant: paceVariant }, [pace.status]),
							pace.monthsDifference !== null && pace.monthsDifference !== 0
								? h.span
										.class("text-muted-foreground")
										.children(
											pace.monthsDifference > 0
												? `${pace.monthsDifference} month${pace.monthsDifference === 1 ? "" : "s"} early`
												: `${-pace.monthsDifference} month${pace.monthsDifference === -1 ? "" : "s"} late`,
										)
								: null,
							pace.monthlyNeeded !== null && pace.monthlyNeeded > 0 && !isCompleted
								? h.span
										.class("text-muted-foreground")
										.children(...figureContent(h, `≈ ${formatCurrency(pace.monthlyNeeded, goal.currency)} a month`))
								: null,
							goal.kind === "debt" && goal.interestRate
								? h.span.class("text-muted-foreground").children(...figureContent(h, `${goal.interestRate}% interest`))
								: null,
							goal.kind === "debt" && pace.payoffMonths !== null && pace.payoffMonths > 0 && !isCompleted
								? h.span.class("text-muted-foreground").children(`Paid off in about ${pace.payoffMonths} months`)
								: null,
							goal.kind === "debt" &&
							pace.payoffMonths === null &&
							(goal.monthlyAmount ?? 0) > 0 &&
							!isCompleted
								? h.span.class("text-destructive").children("Monthly payment doesn't cover the interest")
								: null,
						),
					model.progressId === goal.id
						? h.form
								.class("mt-4 flex flex-col gap-2")
								.on("submit", Message.SubmitProgress({ id: goal.id }))
								.children(
									h.div
										.class("flex gap-2")
										.children(
											Input(h, {
												name: `progress-${goal.id}`,
												type: "number",
												min: "0",
												step: "0.01",
												value: model.progressAmount,
												placeholder: "Amount",
												className: "flex-1",
												label: `Progress amount for ${goal.name}`,
												onInput: (value) => Message.ProgressChanged({ value }),
											}),
											Button(h, { size: "sm", type: "submit", disabled: model.pending }, ["Add"]),
											Button(h, { size: "sm", variant: "ghost" }, ["Cancel"]).on(
												"click",
												Message.CancelProgress(),
											),
										),
									h.div
										.class("flex flex-wrap gap-2")
										.children(
											[100, 500, 1000].map((amount) =>
												Button(h, { size: "xs", variant: "outline", className: "font-mono tabular-nums" }, [
													`+${formatCurrency(amount, goal.currency, { maximumFractionDigits: 0, minimumFractionDigits: 0 })}`,
												])
													.key(String(amount))
													.on("click", Message.ProgressChanged({ value: String(amount) })),
											),
										),
									model.progressError ? Alert(h, { tone: "error", message: model.progressError }) : null,
								)
						: null,
				]),
			]).key(goal.id)
		}


		return Page(h, [
			PageHeader(h, {
				title: "Goals",
				action: addButton("Create Goal"),
			}),
			Card(h, {}, [
				CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
					CardTitle(h, {}, ["Overall Progress"]),
					Icon(h, { name: "target", className: "text-muted-foreground" }),
				]),
				CardContent(h, { className: "flex flex-col gap-4 sm:flex-row sm:items-center" }, [
					h.div
						.class("flex-1")
						.children(
							h.div
								.class("flex items-baseline gap-2")
								.children(
									h.span.class("text-kpi").children(formatCurrency(totalProgress, currency)),
									h.span
										.class("text-muted-foreground text-sm")
										.children(...figureContent(h, `of ${formatCurrency(totalTarget, currency)}`)),
								),
							Progress(h, { value: overallPercent, className: "mt-2" }),
							h.p
								.class("mt-1 text-muted-foreground text-xs")
								.children(
									...figureContent(h, `${formatPercent(overallPercent)} complete across ${activeGoals.length} goals`),
								),
						),
					activeGoals.length > 0
						? RingChart(h, {
								size: 120,
								strokeWidth: 8,
								data: activeGoals.slice(0, 4).map((goal) => ({
									label: goal.name,
									value: goal.currentAmount,
									maxValue: goal.targetAmount,
								})),
								label: "Progress of active goals",
								children: [
									...activeGoals.slice(0, 4).map((_, index) => Ring({ index })),
									RingCenter({ value: formatPercent(overallPercent, 0), label: "saved" }),
								],
							})
						: null,
				]),
			]),
			h.div.children(
				SectionTitle(h, "Active Goals"),
				activeGoals.length > 0
					? h.div.class("grid gap-4 md:grid-cols-2").children(activeGoals.map((goal) => goalCard(goal, false)))
					: Card(h, {}, [
							CardContent(h, {}, [
								EmptyState(h, {
									drawing: "piggy-bank",
									title: "No active goals",
									action: h.div.class("mt-4").children(addButton("Create your first goal", "outline")),
								}),
							]),
						]),
			),
			completedGoals.length > 0
				? h.div.children(
						Button(h, { variant: "ghost", className: "mb-4" }, [
							Icon(h, { name: "check" }),
							`${model.showCompleted ? "Hide" : "Show"} Completed (${completedGoals.length})`,
						]).on("click", Message.ToggleCompleted()),
						model.showCompleted
							? h.div
									.class("grid gap-4 md:grid-cols-2")
									.children(completedGoals.map((goal) => goalCard(goal, true)))
							: null,
					)
				: null,
			DialogView(h, {
				key: "create-goal",
				open: model.dialogOpen,
				title: model.editingId ? "Edit Goal" : "Create Goal",
				onClose: Message.CloseDialog(),
				content: h.form
					.class("flex flex-col gap-4")
					.on("submit", Message.Submit())
					.children(
						Field(h, { label: "Goal Name", for: "name" }, Input(h, {
							name: "name",
							value: model.form.name ?? "",
							placeholder: "e.g., Emergency Fund",
							onInput: (value) => Message.FieldChanged({ name: "name", value }),
						})),
						Field(h, { label: "Kind", for: "kind" }, NativeSelect(h, {
							name: "kind",
							value: model.form.kind ?? "savings",
							options: [
								{ value: "savings", label: "Savings goal" },
								{ value: "debt", label: "Debt" },
							],
							onChange: (value) => Message.FieldChanged({ name: "kind", value }),
						})),
						h.div
							.class("grid grid-cols-2 gap-4")
							.children(
								Field(h, { label: model.form.kind === "debt" ? "Original Debt" : "Target Amount", for: "targetAmount" }, Input(h, {
									name: "targetAmount",
									type: "number",
									min: "0",
									step: "0.01",
									value: model.form.targetAmount ?? "",
									placeholder: "10000",
									onInput: (value) => Message.FieldChanged({ name: "targetAmount", value }),
								})),
								Field(h, { label: model.form.kind === "debt" ? "Paid So Far" : "Current Progress", for: "currentAmount" }, Input(h, {
									name: "currentAmount",
									type: "number",
									min: "0",
									step: "0.01",
									value: model.form.currentAmount ?? "",
									placeholder: "0",
									onInput: (value) => Message.FieldChanged({ name: "currentAmount", value }),
								})),
							),
						Field(h, { label: "Currency", for: "currency" }, NativeSelect(h, {
							name: "currency",
							value: model.form.currency ?? currency,
							options: currencies,
							onChange: (value) => Message.FieldChanged({ name: "currency", value }),
						})),
						Field(h, { label: "Target Date (optional)", for: "targetDate" }, Input(h, {
							name: "targetDate",
							type: "date",
							value: model.form.targetDate ?? "",
							onInput: (value) => Message.FieldChanged({ name: "targetDate", value }),
						})),
						h.div
							.class("grid grid-cols-2 gap-4")
							.children(
								Field(h, { label: model.form.kind === "debt" ? "Monthly Payment" : "Monthly Contribution", for: "monthlyAmount" }, Input(h, {
									name: "monthlyAmount",
									type: "number",
									min: "0",
									step: "0.01",
									value: model.form.monthlyAmount ?? "",
									placeholder: "Optional",
									onInput: (value) => Message.FieldChanged({ name: "monthlyAmount", value }),
								})),
								model.form.kind === "debt"
									? Field(h, { label: "Interest Rate (% per year)", for: "interestRate" }, Input(h, {
											name: "interestRate",
											type: "number",
											min: "0",
											step: "0.01",
											value: model.form.interestRate ?? "",
											placeholder: "0",
											onInput: (value) => Message.FieldChanged({ name: "interestRate", value }),
										}))
									: null,
							),
						model.editingId
							? Field(h, { label: "Status", for: "paused" }, NativeSelect(h, {
									name: "paused",
									value: model.form.paused ?? "false",
									options: [
										{ value: "false", label: "Active" },
										{ value: "true", label: "Paused" },
									],
									onChange: (value) => Message.FieldChanged({ name: "paused", value }),
								}))
							: null,
						model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
						h.div
							.class(dialogFooterClass)
							.children(
								DialogFooterButtons(h, {
									onCancel: Message.CloseDialog(),
									submitLabel: model.editingId ? "Save Changes" : "Create Goal",
									pendingLabel: model.editingId ? "Saving…" : "Creating…",
									pending: model.pending,
								}),
							),
					),
			}),
		])
	},
})
