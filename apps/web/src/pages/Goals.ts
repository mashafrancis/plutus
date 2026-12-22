/**
 * Goals Page
 * 
 * Financial goals grid with progress tracking and contribute/CRUD flows.
 */
import { html, cx, formatCurrency, formatDate } from "../kit/primitives/html"
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "../kit/primitives/Frame"
import { Badge, DeltaBadge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Input, Select, type SelectOption } from "../kit/primitives/Input"
import { Skeleton, SkeletonCard } from "../kit/primitives/Skeleton"
import { EmptyState, EmptyStateHeader, EmptyStateTitle, EmptyStateDescription, EmptyStateContent } from "../kit/primitives/EmptyState"
import { Dialog, DialogBackdrop, DialogHeader, DialogTitle, DialogContent, DialogFooter } from "../kit/primitives/Dialog"
import { GoalProgress, RingChart } from "../kit/charts"
import { KpiTile, KpiBand } from "../kit/composites/KpiTile"
import {
	goalsStore,
	loadGoals,
	client,
	type Goal,
	type LoadingState,
} from "../data"

interface GoalsModel {
	goals: Goal[]
	loading: LoadingState
	error: string | null
	showCompleted: boolean
	dialogOpen: boolean
	dialogMode: "create" | "edit" | "contribute"
	editingGoal: Goal | null
}

let model: GoalsModel = {
	goals: [],
	loading: "idle",
	error: null,
	showCompleted: false,
	dialogOpen: false,
	dialogMode: "create",
	editingGoal: null,
}

const goalIcons = ["🎯", "🏠", "🚗", "✈️", "🎓", "💍", "🏖️", "💻", "📱", "🎸"]
const goalColors = [
	"#3B82F6", "#10B981", "#F59E0B", "#EF4444", "#8B5CF6",
	"#EC4899", "#06B6D4", "#F97316", "#14B8A6", "#6366F1",
]

const renderKpiBand = (goals: Goal[]): string => {
	const activeGoals = goals.filter((g) => !g.isCompleted)
	const completedGoals = goals.filter((g) => g.isCompleted)
	const totalTarget = activeGoals.reduce((sum, g) => sum + g.targetAmount, 0)
	const totalCurrent = activeGoals.reduce((sum, g) => sum + g.currentAmount, 0)
	const overallProgress = totalTarget > 0 ? (totalCurrent / totalTarget) * 100 : 0

	return KpiBand({
		tiles: [
			{ title: "Active Goals", value: activeGoals.length },
			{ title: "Total Target", value: totalTarget, format: "currency" },
			{ title: "Total Saved", value: totalCurrent, format: "currency" },
			{ title: "Overall Progress", value: `${overallProgress.toFixed(1)}%`, delta: overallProgress > 50 ? overallProgress : -overallProgress },
		],
	})
}

const renderGoalCard = (goal: Goal): string => {
	const progress = goal.targetAmount > 0 ? (goal.currentAmount / goal.targetAmount) * 100 : 0
	const remaining = goal.targetAmount - goal.currentAmount
	const daysLeft = goal.targetDate ? Math.ceil((new Date(goal.targetDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null

	return Card(
		{
			class: cx(
				"hover:border-primary/50 transition-colors",
				goal.isCompleted && "opacity-60",
			),
		},
		CardContent(
			{ class: "pt-6" },
			html(
				"div",
				{ class: "flex items-start justify-between mb-4" },
				html(
					"div",
					{
						class: "size-12 rounded-lg flex items-center justify-center text-2xl",
						style: `background: ${goal.color || "#3B82F6"}20`,
					},
					goal.icon || "🎯",
				),
				goal.isCompleted
					? Badge({ variant: "success", size: "sm" }, "Completed! 🎉")
					: daysLeft !== null && daysLeft <= 30
						? Badge({ variant: daysLeft <= 7 ? "warning" : "info", size: "sm" }, `${daysLeft}d left`)
						: "",
			),
			html("h3", { class: "font-semibold text-lg mb-1" }, goal.name),
			goal.targetDate
				? html("div", { class: "text-sm text-muted-foreground mb-4" }, `Target: ${formatDate(new Date(goal.targetDate))}`)
				: html("div", { class: "text-sm text-muted-foreground mb-4" }, "No target date"),
			GoalProgress({
				current: goal.currentAmount,
				target: goal.targetAmount,
				color: goal.color || "#3B82F6",
			}),
			html(
				"div",
				{ class: "flex items-center justify-between mt-4 text-sm" },
				html("span", { class: "text-muted-foreground" }, "Remaining"),
				html("span", { class: "font-medium tabular-nums" }, formatCurrency(remaining, goal.currency)),
			),
		),
		CardFooter(
			{ class: "gap-2" },
			!goal.isCompleted
				? Button(
						{ variant: "default", size: "sm", "data-action": "contribute", "data-goal-id": goal.id },
						"+ Contribute",
					)
				: "",
			Button(
				{ variant: "ghost", size: "sm", "data-action": "edit", "data-goal-id": goal.id },
				"Edit",
			),
			Button(
				{ variant: "ghost", size: "sm", "data-action": "delete", "data-goal-id": goal.id },
				"Delete",
			),
		),
	)
}

const renderGoalForm = (goal: Goal | null): string => {
	const iconOptions: SelectOption[] = goalIcons.map((icon) => ({ value: icon, label: icon }))

	return html(
		"form",
		{ class: "space-y-4", "data-form": "goal" },
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Goal Name"),
			Input({ name: "name", placeholder: "Emergency Fund", value: goal?.name ?? "" }),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Target Amount"),
				Input({ name: "targetAmount", type: "number", step: "0.01", placeholder: "10000", value: goal?.targetAmount?.toString() ?? "" }),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Current Amount"),
				Input({ name: "currentAmount", type: "number", step: "0.01", placeholder: "0", value: goal?.currentAmount?.toString() ?? "" }),
			),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Currency"),
				Select({
					name: "currency",
					options: [
						{ value: "USD", label: "USD" },
						{ value: "EUR", label: "EUR" },
						{ value: "GBP", label: "GBP" },
					],
					value: goal?.currency ?? "USD",
				}),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Target Date (optional)"),
				Input({ name: "targetDate", type: "date", value: goal?.targetDate?.split("T")[0] ?? "" }),
			),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Icon"),
				Select({ name: "icon", options: iconOptions, value: goal?.icon ?? "🎯" }),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Color"),
				Input({ name: "color", type: "text", placeholder: "#3B82F6", value: goal?.color ?? "#3B82F6" }),
			),
		),
	)
}

const renderContributeForm = (goal: Goal): string => {
	const remaining = goal.targetAmount - goal.currentAmount

	return html(
		"form",
		{ class: "space-y-4", "data-form": "contribute" },
		html(
			"div",
			{ class: "text-center mb-4" },
			html("div", { class: "text-4xl mb-2" }, goal.icon || "🎯"),
			html("h3", { class: "font-semibold" }, goal.name),
			html("p", { class: "text-muted-foreground" }, `Remaining: ${formatCurrency(remaining, goal.currency)}`),
		),
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Contribution Amount"),
			Input({ name: "amount", type: "number", step: "0.01", placeholder: "100" }),
		),
		html(
			"div",
			{ class: "flex gap-2" },
			Button({ variant: "outline", size: "sm", type: "button", "data-action": "quick-amount", "data-amount": "50" }, "$50"),
			Button({ variant: "outline", size: "sm", type: "button", "data-action": "quick-amount", "data-amount": "100" }, "$100"),
			Button({ variant: "outline", size: "sm", type: "button", "data-action": "quick-amount", "data-amount": "250" }, "$250"),
			Button({ variant: "outline", size: "sm", type: "button", "data-action": "quick-amount", "data-amount": String(remaining) }, "All"),
		),
	)
}

const renderDialog = (): string => {
	if (!model.dialogOpen) return ""

	const title =
		model.dialogMode === "contribute"
			? "Contribute to Goal"
			: model.dialogMode === "edit"
				? "Edit Goal"
				: "Create Goal"

	const content =
		model.dialogMode === "contribute" && model.editingGoal
			? renderContributeForm(model.editingGoal)
			: renderGoalForm(model.editingGoal)

	const submitAction = model.dialogMode === "contribute" ? "submit-contribution" : "save-goal"
	const submitLabel =
		model.dialogMode === "contribute" ? "Add Contribution" : model.dialogMode === "edit" ? "Save Changes" : "Create Goal"

	return Dialog(
		{ open: true },
		DialogBackdrop({ "data-action": "close-dialog" }),
		DialogHeader({}, DialogTitle({}, title)),
		DialogContent({}, content),
		DialogFooter(
			{},
			Button({ variant: "outline", "data-action": "close-dialog" }, "Cancel"),
			Button({ variant: "default", "data-action": submitAction }, submitLabel),
		),
	)
}

const renderEmptyState = (): string => {
	return EmptyState(
		{ class: "py-16" },
		EmptyStateHeader(
			{},
			html("div", { class: "text-6xl mb-4" }, "🎯"),
			EmptyStateTitle({}, "No goals yet"),
			EmptyStateDescription({}, "Set your first financial goal to start tracking progress."),
		),
		EmptyStateContent(
			{},
			Button({ variant: "default", "data-action": "create-goal" }, "Create Goal"),
		),
	)
}

export const renderGoalsPage = (): string => {
	if (model.loading === "loading" || model.loading === "idle") {
		return html(
			"div",
			{},
			html("h1", { class: "text-2xl font-bold mb-6" }, "Goals"),
			html(
				"div",
				{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-3" },
				...Array(6).fill(null).map(() => SkeletonCard({ class: "h-64" })),
			),
		)
	}

	const goals = model.showCompleted ? model.goals : model.goals.filter((g) => !g.isCompleted)

	if (goals.length === 0 && !model.showCompleted) {
		return html(
			"div",
			{},
			html("h1", { class: "text-2xl font-bold mb-6" }, "Goals"),
			renderEmptyState(),
			renderDialog(),
		)
	}

	return html(
		"div",
		{ class: "space-y-6" },
		html(
			"div",
			{ class: "flex items-center justify-between" },
			html("h1", { class: "text-2xl font-bold" }, "Goals"),
			html(
				"div",
				{ class: "flex items-center gap-2" },
				Button(
					{
						variant: model.showCompleted ? "default" : "ghost",
						size: "sm",
						"data-action": "toggle-completed",
					},
					model.showCompleted ? "Hide Completed" : "Show Completed",
				),
				Button({ variant: "default", size: "sm", "data-action": "create-goal" }, "+ Goal"),
			),
		),
		renderKpiBand(model.goals),
		html(
			"div",
			{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-3" },
			...goals.map(renderGoalCard),
		),
		renderDialog(),
	)
}

export const initGoals = (): void => {
	model.loading = "loading"

	goalsStore.subscribe((state) => {
		model.goals = state.data ?? []
		model.loading = state.loading
		model.error = state.error
	})

	loadGoals(true)
}

export const handleGoalsAction = async (action: string, goalId?: string): Promise<void> => {
	if (action === "create-goal") {
		model.editingGoal = null
		model.dialogMode = "create"
		model.dialogOpen = true
	}
	if (action === "close-dialog") {
		model.dialogOpen = false
		model.editingGoal = null
	}
	if (action === "toggle-completed") {
		model.showCompleted = !model.showCompleted
	}
	if (action === "edit" && goalId) {
		const goal = model.goals.find((g) => g.id === goalId)
		if (goal) {
			model.editingGoal = goal
			model.dialogMode = "edit"
			model.dialogOpen = true
		}
	}
	if (action === "contribute" && goalId) {
		const goal = model.goals.find((g) => g.id === goalId)
		if (goal) {
			model.editingGoal = goal
			model.dialogMode = "contribute"
			model.dialogOpen = true
		}
	}
	if (action === "delete" && goalId) {
		if (confirm("Delete this goal?")) {
			await client.goals.delete(goalId)
			loadGoals(true)
		}
	}
	if (action === "quick-amount") {
		const input = document.querySelector('[name="amount"]') as HTMLInputElement
		const target = event?.target as HTMLElement
		const amount = target?.dataset?.amount
		if (input && amount) {
			input.value = amount
		}
	}
	if (action === "save-goal") {
		const form = document.querySelector('[data-form="goal"]') as HTMLFormElement
		if (form) {
			const formData = new FormData(form)
			const data = {
				name: formData.get("name") as string,
				targetAmount: parseFloat(formData.get("targetAmount") as string) || 0,
				currentAmount: parseFloat(formData.get("currentAmount") as string) || 0,
				currency: formData.get("currency") as string,
				targetDate: (formData.get("targetDate") as string) || null,
				icon: (formData.get("icon") as string) || null,
				color: (formData.get("color") as string) || null,
			}

			if (model.editingGoal) {
				await client.goals.update(model.editingGoal.id, data)
			} else {
				await client.goals.create(data)
			}

			model.dialogOpen = false
			model.editingGoal = null
			loadGoals(true)
		}
	}
	if (action === "submit-contribution" && model.editingGoal) {
		const form = document.querySelector('[data-form="contribute"]') as HTMLFormElement
		if (form) {
			const formData = new FormData(form)
			const amount = parseFloat(formData.get("amount") as string) || 0

			if (amount > 0) {
				await client.goals.contribute(model.editingGoal.id, amount)
				model.dialogOpen = false
				model.editingGoal = null
				loadGoals(true)
			}
		}
	}
}
