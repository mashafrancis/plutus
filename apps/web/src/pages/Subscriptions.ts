/**
 * Subscriptions Page
 * 
 * Subscription catalog with renewal tracking and CRUD management.
 */
import { html, cx, formatCurrency, formatDate } from "../kit/primitives/html"
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "../kit/primitives/Frame"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Input, Select, type SelectOption } from "../kit/primitives/Input"
import { Skeleton, SkeletonCard } from "../kit/primitives/Skeleton"
import { EmptyState, EmptyStateHeader, EmptyStateTitle, EmptyStateDescription, EmptyStateContent } from "../kit/primitives/EmptyState"
import { Dialog, DialogBackdrop, DialogHeader, DialogTitle, DialogContent, DialogFooter } from "../kit/primitives/Dialog"
import { KpiTile } from "../kit/composites/KpiTile"
import { DonutChart, type DonutSegment } from "../kit/charts"
import {
	subscriptionsStore,
	loadSubscriptions,
	categoriesStore,
	loadCategories,
	accountsStore,
	loadAccounts,
	client,
	type Subscription,
	type Category,
	type Account,
	type LoadingState,
} from "../data"

type Frequency = "daily" | "weekly" | "biweekly" | "monthly" | "quarterly" | "yearly"

const frequencyLabels: Record<Frequency, string> = {
	daily: "Daily",
	weekly: "Weekly",
	biweekly: "Bi-weekly",
	monthly: "Monthly",
	quarterly: "Quarterly",
	yearly: "Yearly",
}

const frequencyOptions: SelectOption[] = Object.entries(frequencyLabels).map(([value, label]) => ({
	value,
	label,
}))

const categoryColors: Record<string, string> = {
	entertainment: "#F59E0B",
	software: "#3B82F6",
	utilities: "#10B981",
	health: "#EC4899",
	education: "#8B5CF6",
	news: "#06B6D4",
	finance: "#6366F1",
	other: "#6B7280",
}

interface SubscriptionsModel {
	subscriptions: Subscription[]
	categories: Category[]
	accounts: Account[]
	loading: LoadingState
	error: string | null
	filterCategory: string | null
	filterStatus: Subscription["status"] | null
	dialogOpen: boolean
	editingSubscription: Subscription | null
}

let model: SubscriptionsModel = {
	subscriptions: [],
	categories: [],
	accounts: [],
	loading: "idle",
	error: null,
	filterCategory: null,
	filterStatus: "active",
	dialogOpen: false,
	editingSubscription: null,
}

const getMonthlyAmount = (sub: Subscription): number => {
	switch (sub.frequency) {
		case "daily":
			return sub.amount * 30
		case "weekly":
			return sub.amount * 4.33
		case "biweekly":
			return sub.amount * 2.17
		case "monthly":
			return sub.amount
		case "quarterly":
			return sub.amount / 3
		case "yearly":
			return sub.amount / 12
		default:
			return sub.amount
	}
}

const getYearlyAmount = (sub: Subscription): number => getMonthlyAmount(sub) * 12

const renderKpiBand = (subscriptions: Subscription[]): string => {
	const active = subscriptions.filter((s) => s.status === "active")
	const monthlyTotal = active.reduce((sum, s) => sum + getMonthlyAmount(s), 0)
	const yearlyTotal = active.reduce((sum, s) => sum + getYearlyAmount(s), 0)
	const upcoming = active.filter((s) => {
		const days = Math.ceil((new Date(s.nextRenewalDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
		return days >= 0 && days <= 7
	})

	return html(
		"div",
		{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-4" },
		KpiTile({
			label: "Active Subscriptions",
			value: String(active.length),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
		}),
		KpiTile({
			label: "Monthly Cost",
			value: formatCurrency(monthlyTotal),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/></svg>`,
		}),
		KpiTile({
			label: "Yearly Cost",
			value: formatCurrency(yearlyTotal),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg>`,
		}),
		KpiTile({
			label: "Due This Week",
			value: String(upcoming.length),
			trend: upcoming.length > 0 ? -upcoming.reduce((sum, s) => sum + s.amount, 0) : 0,
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 8v4l3 3m6-3a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"/></svg>`,
		}),
	)
}

const renderCategoryBreakdown = (subscriptions: Subscription[]): string => {
	const active = subscriptions.filter((s) => s.status === "active")
	const byCategory = new Map<string, number>()

	for (const sub of active) {
		const catId = sub.categoryId || "uncategorized"
		const current = byCategory.get(catId) || 0
		byCategory.set(catId, current + getMonthlyAmount(sub))
	}

	const segments: DonutSegment[] = Array.from(byCategory.entries()).map(([catId, amount]) => {
		const category = model.categories.find((c) => c.id === catId)
		return {
			label: category?.name || "Uncategorized",
			value: amount,
			color: category?.color || "#6B7280",
		}
	})

	if (segments.length === 0) {
		return html("p", { class: "text-muted-foreground text-center py-8" }, "No active subscriptions")
	}

	return DonutChart({ segments, size: 180, showLegend: true, valueFormat: "currency" })
}

const renderSubscriptionCard = (sub: Subscription): string => {
	const monthlyAmount = getMonthlyAmount(sub)
	const daysUntilBilling = Math.ceil((new Date(sub.nextRenewalDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
	const category = model.categories.find((c) => c.id === sub.categoryId)
	const isActive = sub.status === "active"

	return Card(
		{
			class: cx(
				"hover:border-primary/50 transition-colors",
				!isActive && "opacity-60",
			),
			"data-subscription-id": sub.id,
		},
		CardContent(
			{ class: "pt-6" },
			html(
				"div",
				{ class: "flex items-start justify-between mb-4" },
				html(
					"div",
					{ class: "flex items-center gap-3" },
					html(
						"div",
						{
							class: "size-10 rounded-lg flex items-center justify-center text-xl font-bold",
							style: `background: ${category?.color || "#6B7280"}20; color: ${category?.color || "#6B7280"}`,
						},
						sub.name[0]?.toUpperCase() || "?",
					),
					html(
						"div",
						null,
						html("h3", { class: "font-semibold" }, sub.name),
						html("p", { class: "text-sm text-muted-foreground" }, frequencyLabels[sub.frequency as Frequency] || sub.frequency),
					),
				),
				isActive
					? daysUntilBilling <= 3
						? Badge({ variant: "warning", size: "sm" }, daysUntilBilling === 0 ? "Due today" : `${daysUntilBilling}d`)
						: daysUntilBilling <= 7
							? Badge({ variant: "info", size: "sm" }, `${daysUntilBilling}d`)
							: ""
					: Badge({ variant: "secondary", size: "sm" }, sub.status === "paused" ? "Paused" : "Cancelled"),
			),
			html(
				"div",
				{ class: "grid grid-cols-2 gap-4 text-sm" },
				html(
					"div",
					null,
					html("span", { class: "text-muted-foreground" }, "Amount"),
					html("p", { class: "font-semibold tabular-nums" }, formatCurrency(sub.amount, sub.currency)),
				),
				html(
					"div",
					null,
					html("span", { class: "text-muted-foreground" }, "Monthly Equiv."),
					html("p", { class: "font-semibold tabular-nums" }, formatCurrency(monthlyAmount, sub.currency)),
				),
			),
			html(
				"div",
				{ class: "mt-4 text-sm" },
				html("span", { class: "text-muted-foreground" }, "Next renewal: "),
				html("span", { class: "font-medium" }, formatDate(new Date(sub.nextRenewalDate))),
			),
			category
				? html(
						"div",
						{ class: "mt-3" },
						Badge({ style: `background: ${category.color}20; color: ${category.color}` }, category.name),
					)
				: "",
		),
		CardFooter(
			{ class: "gap-2" },
			Button(
				{ variant: "ghost", size: "sm", "data-action": isActive ? "pause" : "resume", "data-id": sub.id },
				isActive ? "Pause" : "Resume",
			),
			Button({ variant: "ghost", size: "sm", "data-action": "edit", "data-id": sub.id }, "Edit"),
			Button({ variant: "ghost", size: "sm", "data-action": "delete", "data-id": sub.id }, "Delete"),
		),
	)
}

const renderSubscriptionForm = (sub: Subscription | null): string => {
	const categoryOptions: SelectOption[] = [
		{ value: "", label: "No category" },
		...model.categories.map((c) => ({ value: c.id, label: c.name })),
	]

	const accountOptions: SelectOption[] = model.accounts.map((a) => ({
		value: a.id,
		label: `${a.name} (${a.currency})`,
	}))

	return html(
		"form",
		{ class: "space-y-4", "data-form": "subscription" },
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Name"),
			Input({ name: "name", placeholder: "Netflix, Spotify, etc.", value: sub?.name ?? "" }),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Amount"),
				Input({ name: "amount", type: "number", step: "0.01", placeholder: "9.99", value: sub?.amount?.toString() ?? "" }),
			),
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
					value: sub?.currency ?? "USD",
				}),
			),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Account"),
				Select({ name: "accountId", options: accountOptions, value: sub?.accountId ?? model.accounts[0]?.id ?? "" }),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Category"),
				Select({ name: "categoryId", options: categoryOptions, value: sub?.categoryId ?? "" }),
			),
		),
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Frequency"),
			Select({ name: "frequency", options: frequencyOptions, value: sub?.frequency ?? "monthly" }),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Next Renewal Date"),
				Input({
					name: "nextRenewalDate",
					type: "date",
					value: sub?.nextRenewalDate?.split("T")[0] ?? new Date().toISOString().split("T")[0],
				}),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Start Date"),
				Input({
					name: "startDate",
					type: "date",
					value: sub?.startDate?.split("T")[0] ?? new Date().toISOString().split("T")[0],
				}),
			),
		),
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Description (optional)"),
			Input({ name: "description", placeholder: "Premium plan...", value: sub?.description ?? "" }),
		),
	)
}

const renderDialog = (): string => {
	if (!model.dialogOpen) return ""

	const isEdit = model.editingSubscription !== null
	const title = isEdit ? "Edit Subscription" : "Add Subscription"

	return Dialog(
		{ open: true },
		DialogBackdrop({ "data-action": "close-dialog" }),
		DialogHeader(null, DialogTitle(null, title)),
		DialogContent(null, renderSubscriptionForm(model.editingSubscription)),
		DialogFooter(
			null,
			Button({ variant: "outline", "data-action": "close-dialog" }, "Cancel"),
			Button({ variant: "default", "data-action": "save-subscription" }, isEdit ? "Save Changes" : "Add Subscription"),
		),
	)
}

const renderEmptyState = (): string => {
	return EmptyState(
		{ class: "py-16" },
		EmptyStateHeader(
			null,
			html("div", { class: "text-6xl mb-4" }, "🔄"),
			EmptyStateTitle(null, "No subscriptions yet"),
			EmptyStateDescription(null, "Track your recurring subscriptions in one place."),
		),
		EmptyStateContent(
			null,
			Button({ variant: "default", "data-action": "add-subscription" }, "Add Subscription"),
		),
	)
}

const renderFilterBar = (): string => {
	return html(
		"div",
		{ class: "flex flex-wrap items-center gap-2" },
		Button(
			{
				variant: model.filterStatus === "active" ? "secondary" : "ghost",
				size: "sm",
				"data-action": "filter-status",
				"data-value": "active",
			},
			"Active",
		),
		Button(
			{
				variant: model.filterStatus === "paused" ? "secondary" : "ghost",
				size: "sm",
				"data-action": "filter-status",
				"data-value": "paused",
			},
			"Paused",
		),
		Button(
			{
				variant: model.filterStatus === null ? "secondary" : "ghost",
				size: "sm",
				"data-action": "filter-status",
				"data-value": "all",
			},
			"All",
		),
	)
}

export const renderSubscriptionsPage = (): string => {
	if (model.loading === "loading" || model.loading === "idle") {
		return html(
			"div",
			null,
			html("h1", { class: "text-2xl font-bold mb-6" }, "Subscriptions"),
			html(
				"div",
				{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-3" },
				...Array(6).fill(null).map(() => SkeletonCard({ class: "h-48" })),
			),
		)
	}

	const filteredSubs =
		model.filterStatus === null
			? model.subscriptions
			: model.subscriptions.filter((s) => s.status === model.filterStatus)

	if (model.subscriptions.length === 0) {
		return html(
			"div",
			null,
			html("h1", { class: "text-2xl font-bold mb-6" }, "Subscriptions"),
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
			html("h1", { class: "text-2xl font-bold" }, "Subscriptions"),
			Button({ variant: "default", size: "sm", "data-action": "add-subscription" }, "+ Subscription"),
		),
		renderKpiBand(model.subscriptions),
		html(
			"div",
			{ class: "grid gap-6 lg:grid-cols-3" },
			html(
				"div",
				{ class: "lg:col-span-2" },
				html(
					"div",
					{ class: "flex items-center justify-between mb-4" },
					html("h2", { class: "font-semibold" }, "Your Subscriptions"),
					renderFilterBar(),
				),
				html(
					"div",
					{ class: "grid gap-4 sm:grid-cols-2" },
					...filteredSubs.map(renderSubscriptionCard),
				),
			),
			Card(
				null,
				CardHeader(null, CardTitle(null, "Monthly Breakdown")),
				CardContent(null, renderCategoryBreakdown(model.subscriptions)),
			),
		),
		renderDialog(),
	)
}

export const initSubscriptions = async (): Promise<void> => {
	model.loading = "loading"

	subscriptionsStore.subscribe((state) => {
		model.subscriptions = state.data ?? []
		model.loading = state.loading
		model.error = state.error
	})

	categoriesStore.subscribe((state) => {
		model.categories = state.data ?? []
	})

	accountsStore.subscribe((state) => {
		model.accounts = state.data ?? []
	})

	await Promise.all([loadSubscriptions(), loadCategories(), loadAccounts()])
}

export const handleSubscriptionsAction = async (action: string, id?: string, value?: string): Promise<void> => {
	if (action === "add-subscription") {
		model.editingSubscription = null
		model.dialogOpen = true
	}
	if (action === "close-dialog") {
		model.dialogOpen = false
		model.editingSubscription = null
	}
	if (action === "filter-status") {
		if (value === "active") model.filterStatus = "active"
		else if (value === "paused") model.filterStatus = "paused"
		else model.filterStatus = null
	}
	if (action === "edit" && id) {
		const sub = model.subscriptions.find((s) => s.id === id)
		if (sub) {
			model.editingSubscription = sub
			model.dialogOpen = true
		}
	}
	if (action === "pause" && id) {
		await client.subscriptions.update(id, { status: "paused" })
		loadSubscriptions()
	}
	if (action === "resume" && id) {
		await client.subscriptions.update(id, { status: "active" })
		loadSubscriptions()
	}
	if (action === "delete" && id) {
		if (confirm("Delete this subscription?")) {
			await client.subscriptions.delete(id)
			loadSubscriptions()
		}
	}
	if (action === "save-subscription") {
		const form = document.querySelector('[data-form="subscription"]') as HTMLFormElement
		if (form) {
			const formData = new FormData(form)
			const data: Parameters<typeof client.subscriptions.create>[0] = {
				name: formData.get("name") as string,
				accountId: formData.get("accountId") as string,
				categoryId: formData.get("categoryId") as string,
				amount: parseFloat(formData.get("amount") as string) || 0,
				currency: formData.get("currency") as string,
				frequency: formData.get("frequency") as Frequency,
				nextRenewalDate: formData.get("nextRenewalDate") as string,
				startDate: formData.get("startDate") as string,
				description: (formData.get("description") as string) || null,
				status: "active",
			}

			if (model.editingSubscription) {
				await client.subscriptions.update(model.editingSubscription.id, data)
			} else {
				await client.subscriptions.create(data)
			}

			model.dialogOpen = false
			model.editingSubscription = null
			loadSubscriptions()
		}
	}
}
