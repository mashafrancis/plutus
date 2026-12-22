/**
 * Dashboard Page
 * 
 * Executive overview with NetWorthBand, KPIs, charts, recent transactions,
 * upcoming subscriptions, and active goals.
 */
import { html, cx, formatCurrency, formatPercent, formatDate } from "../kit/primitives/html"
import { Card, CardHeader, CardTitle, CardContent, Frame, FramePanel, FrameHeader, FrameTitle, FrameDescription } from "../kit/primitives/Frame"
import { Badge, DeltaBadge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Skeleton, SkeletonText, SkeletonChart, SkeletonKpiTile, SkeletonTableRow } from "../kit/primitives/Skeleton"
import { EmptyState, EmptyStateHeader, EmptyStateTitle, EmptyStateDescription, EmptyStateContent, EmptyData } from "../kit/primitives/EmptyState"
import { NetWorthBand, KpiTile, KpiBand } from "../kit/composites/KpiTile"
import { AreaChart, BarChart, GoalProgress, DonutChart } from "../kit/charts"
import type { AreaDataPoint, BarDataPoint, DonutSegment } from "../kit/charts"
import {
	dashboardStore,
	dashboardChartsStore,
	recentTransactionsStore,
	loadDashboard,
	type DashboardSummary,
	type DashboardCharts,
	type RecentTransaction,
	type LoadingState,
} from "../data"

interface DashboardModel {
	summary: DashboardSummary | null
	charts: DashboardCharts | null
	recentTransactions: RecentTransaction[] | null
	loading: LoadingState
	error: string | null
}

let model: DashboardModel = {
	summary: null,
	charts: null,
	recentTransactions: null,
	loading: "idle",
	error: null,
}

const renderKpiBand = (summary: DashboardSummary): string => {
	const kpis = [
		{
			label: "Income",
			value: formatCurrency(summary.totalIncome),
			trend: 0,
			trendLabel: "this month",
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
			color: "text-success",
		},
		{
			label: "Expenses",
			value: formatCurrency(summary.totalExpenses),
			trend: 0,
			trendLabel: "this month",
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
			color: "text-destructive",
		},
		{
			label: "Investments",
			value: formatCurrency(summary.totalInvestments),
			trend: summary.investmentGainLossPercent,
			trendLabel: "gain/loss",
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
			color: summary.investmentGainLoss >= 0 ? "text-success" : "text-destructive",
		},
		{
			label: "Active Goals",
			value: String(summary.activeGoals),
			trend: summary.goalsProgress,
			trendLabel: "progress",
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>`,
			color: "text-primary",
		},
	]

	return html(
		"div",
		{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-4" },
		...kpis.map((kpi) =>
			KpiTile({
				label: kpi.label,
				value: kpi.value,
				trend: kpi.trend,
				icon: kpi.icon,
			}),
		),
	)
}

const renderCashflowChart = (cashflow: DashboardCharts["cashflow"]): string => {
	if (cashflow.length === 0) {
		return EmptyData({
			title: "No cashflow data",
			description: "Start adding transactions to see your cashflow trends.",
		})
	}

	const data: BarDataPoint[] = cashflow.map((cf) => ({
		label: cf.period,
		value: cf.net,
		color: cf.net >= 0 ? "var(--color-success)" : "var(--color-destructive)",
	}))

	return html(
		"div",
		null,
		html("h3", { class: "text-sm font-medium text-muted-foreground mb-4" }, "Monthly Cashflow"),
		BarChart({ data, height: 200, showValues: true, valueFormat: "currency" }),
	)
}

const renderSpendingChart = (spending: DashboardCharts["spendingByCategory"]): string => {
	if (spending.length === 0) {
		return EmptyData({
			title: "No spending data",
			description: "Start categorizing expenses to see your spending breakdown.",
		})
	}

	const segments: DonutSegment[] = spending.slice(0, 6).map((s) => ({
		label: s.categoryName,
		value: s.amount,
		color: s.categoryColor || "var(--color-muted)",
	}))

	return html(
		"div",
		null,
		html("h3", { class: "text-sm font-medium text-muted-foreground mb-4" }, "Spending by Category"),
		DonutChart({ segments, size: 200, showLegend: true, valueFormat: "currency" }),
	)
}

const renderRecentTransactions = (transactions: RecentTransaction[]): string => {
	if (transactions.length === 0) {
		return EmptyData({
			title: "No recent transactions",
			description: "Add your first transaction to get started.",
		})
	}

	const rows = transactions.map((tx) => {
		const isExpense = tx.type === "expense"
		const amountClass = isExpense ? "text-destructive" : "text-success"
		const amountPrefix = isExpense ? "-" : "+"

		return html(
			"div",
			{ class: "flex items-center gap-4 py-3 border-b border-border last:border-0" },
			html(
				"div",
				{
					class: "size-10 rounded-full flex items-center justify-center text-lg",
					style: `background: ${tx.categoryColor}20; color: ${tx.categoryColor}`,
				},
				tx.categoryIcon,
			),
			html(
				"div",
				{ class: "flex-1 min-w-0" },
				html("div", { class: "font-medium truncate" }, tx.description),
				html(
					"div",
					{ class: "text-sm text-muted-foreground" },
					`${tx.accountName} · ${formatDate(new Date(tx.date))}`,
				),
			),
			html(
				"div",
				{ class: cx("font-semibold tabular-nums", amountClass) },
				`${amountPrefix}${formatCurrency(tx.amount)}`,
			),
		)
	})

	return html(
		"div",
		null,
		html(
			"div",
			{ class: "flex items-center justify-between mb-4" },
			html("h3", { class: "text-sm font-medium text-muted-foreground" }, "Recent Transactions"),
			html(
				"a",
				{ href: "/transactions", class: "text-sm text-primary hover:underline" },
				"View all",
			),
		),
		html("div", { class: "space-y-0" }, ...rows),
	)
}

const renderUpcomingSubscriptions = (renewals: DashboardCharts["upcomingRenewals"]): string => {
	if (renewals.length === 0) {
		return html(
			"div",
			{ class: "text-center py-8 text-muted-foreground" },
			"No upcoming renewals in the next 2 weeks.",
		)
	}

	const rows = renewals.slice(0, 5).map((sub) => {
		const daysUntil = Math.ceil(
			(new Date(sub.nextRenewalDate).getTime() - Date.now()) / (1000 * 60 * 60 * 24),
		)
		const urgency = daysUntil <= 3 ? "warning" : "info"

		return html(
			"div",
			{ class: "flex items-center gap-4 py-3 border-b border-border last:border-0" },
			html(
				"div",
				{ class: "flex-1 min-w-0" },
				html("div", { class: "font-medium truncate" }, sub.name),
				html("div", { class: "text-sm text-muted-foreground" }, `${sub.frequency}`),
			),
			html(
				"div",
				{ class: "text-right" },
				html("div", { class: "font-semibold tabular-nums" }, formatCurrency(sub.amount)),
				Badge({ variant: `${urgency}-light` as never, size: "sm" }, `${daysUntil}d`),
			),
		)
	})

	return html(
		"div",
		null,
		html(
			"div",
			{ class: "flex items-center justify-between mb-4" },
			html("h3", { class: "text-sm font-medium text-muted-foreground" }, "Upcoming Renewals"),
			html(
				"a",
				{ href: "/subscriptions", class: "text-sm text-primary hover:underline" },
				"View all",
			),
		),
		html("div", { class: "space-y-0" }, ...rows),
	)
}

const renderLoadingSkeleton = (): string => {
	return html(
		"div",
		{ class: "space-y-6" },
		html(
			"div",
			{ class: "rounded-lg border border-border bg-card p-6" },
			SkeletonText({ lines: 1, class: "w-24 mb-2" }),
			Skeleton({ class: "h-10 w-48 mb-2" }),
			SkeletonText({ lines: 1, class: "w-32" }),
		),
		html(
			"div",
			{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-4" },
			SkeletonKpiTile(),
			SkeletonKpiTile(),
			SkeletonKpiTile(),
			SkeletonKpiTile(),
		),
		html(
			"div",
			{ class: "grid gap-6 lg:grid-cols-2" },
			html(
				"div",
				{ class: "rounded-lg border border-border bg-card p-6" },
				SkeletonChart({ height: 200 }),
			),
			html(
				"div",
				{ class: "rounded-lg border border-border bg-card p-6" },
				SkeletonChart({ height: 200 }),
			),
		),
	)
}

const renderErrorState = (error: string): string => {
	return html(
		"div",
		{ class: "flex items-center justify-center min-h-[400px]" },
		html(
			"div",
			{ class: "text-center" },
			html("div", { class: "text-6xl mb-4" }, "😕"),
			html("h2", { class: "text-xl font-semibold mb-2" }, "Failed to load dashboard"),
			html("p", { class: "text-muted-foreground mb-4" }, error),
			Button({ variant: "outline", "data-action": "retry" }, "Try Again"),
		),
	)
}

export const renderDashboardPage = (): string => {
	if (model.loading === "loading" || model.loading === "idle") {
		return html(
			"div",
			null,
			html("h1", { class: "text-2xl font-bold mb-6" }, "Dashboard"),
			renderLoadingSkeleton(),
		)
	}

	if (model.loading === "error" && model.error) {
		return html(
			"div",
			null,
			html("h1", { class: "text-2xl font-bold mb-6" }, "Dashboard"),
			renderErrorState(model.error),
		)
	}

	const { summary, charts, recentTransactions } = model

	if (!summary || !charts) {
		return renderLoadingSkeleton()
	}

	return html(
		"div",
		{ class: "space-y-6" },
		html(
			"div",
			{ class: "flex items-center justify-between" },
			html("h1", { class: "text-2xl font-bold" }, "Dashboard"),
			html(
				"div",
				{ class: "flex items-center gap-2" },
				Button({ variant: "outline", size: "sm" }, "Export"),
				Button({ variant: "default", size: "sm", "data-action": "add-transaction" }, "+ Transaction"),
			),
		),
		NetWorthBand({
			amount: summary.netWorth,
			change: summary.netWorthChange,
			changePercent: summary.netWorthChangePercent,
			period: "this month",
		}),
		renderKpiBand(summary),
		html(
			"div",
			{ class: "grid gap-6 lg:grid-cols-2" },
			Card(
				null,
				CardContent({ class: "pt-6" }, renderCashflowChart(charts.cashflow)),
			),
			Card(
				null,
				CardContent({ class: "pt-6" }, renderSpendingChart(charts.spendingByCategory)),
			),
		),
		html(
			"div",
			{ class: "grid gap-6 lg:grid-cols-2" },
			Card(
				null,
				CardContent({ class: "pt-6" }, renderRecentTransactions(recentTransactions ?? [])),
			),
			Card(
				null,
				CardContent({ class: "pt-6" }, renderUpcomingSubscriptions(charts.upcomingRenewals)),
			),
		),
	)
}

export const initDashboard = (): void => {
	model.loading = "loading"

	dashboardStore.subscribe((state) => {
		model.summary = state.data
		model.loading = state.loading
		model.error = state.error
	})

	dashboardChartsStore.subscribe((state) => {
		model.charts = state.data
	})

	recentTransactionsStore.subscribe((state) => {
		model.recentTransactions = state.data
	})

	loadDashboard()
}

export const handleDashboardAction = (action: string): void => {
	if (action === "retry") {
		loadDashboard()
	}
	if (action === "add-transaction") {
		window.location.href = "/transactions?action=new"
	}
}
