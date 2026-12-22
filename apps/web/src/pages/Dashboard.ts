/**
 * Dashboard Page
 * 
 * Executive overview with KPIs, charts, recent transactions,
 * upcoming subscriptions, and active goals.
 */
import { html, cx, formatCurrency, formatDate } from "../kit/primitives/html"
import { Card, CardHeader, CardTitle, CardContent } from "../kit/primitives/Frame"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { SkeletonText, SkeletonChart, SkeletonKpiTile, SkeletonTableRow } from "../kit/primitives/Skeleton"
import { EmptyState, EmptyStateHeader, EmptyStateTitle, EmptyStateDescription, EmptyStateContent, EmptyData } from "../kit/primitives/EmptyState"
import { KpiTile } from "../kit/composites/KpiTile"
import { AreaChart, BarChart, DonutChart } from "../kit/charts"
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
	return html(
		"div",
		{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-4" },
		KpiTile({
			title: "Income",
			value: formatCurrency(summary.totalIncome),
			deltaLabel: "this month",
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
			iconColor: "success",
		}),
		KpiTile({
			title: "Expenses",
			value: formatCurrency(summary.totalExpenses),
			deltaLabel: "this month",
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
			iconColor: "destructive",
		}),
		KpiTile({
			title: "Investments",
			value: formatCurrency(summary.totalInvestments),
			delta: summary.investmentGainLossPercent,
			deltaLabel: "gain/loss",
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
		}),
		KpiTile({
			title: "Active Goals",
			value: String(summary.activeGoals),
			delta: summary.goalsProgress,
			deltaLabel: "progress",
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>`,
			iconColor: "primary",
		}),
	)
}

const renderCashflowChart = (cashflow: DashboardCharts["cashflow"]): string => {
	if (cashflow.length === 0) {
		return EmptyData({
			title: "No cashflow data",
			description: "Start adding transactions to see your cashflow trends.",
		})
	}

	const data: BarDataPoint[] = cashflow.map((cf, _i) => ({
		category: cf.period,
		value: cf.net,
		color: cf.net >= 0 ? "var(--color-success)" : "var(--color-destructive)",
	}))

	return html(
		"div",
		{},
		html("h3", { class: "text-sm font-medium text-muted-foreground mb-4" }, "Monthly Cashflow"),
		BarChart({ data, height: 200, valueFormat: "currency" }),
	)
}

const renderSpendingChart = (spending: DashboardCharts["spendingByCategory"]): string => {
	if (spending.length === 0) {
		return EmptyData({
			title: "No spending data",
			description: "Start categorizing expenses to see your spending breakdown.",
		})
	}

	const data: DonutSegment[] = spending.slice(0, 6).map((s, i) => ({
		id: `cat-${i}`,
		label: s.categoryName,
		value: s.amount,
		color: s.categoryColor || "var(--color-muted)",
	}))

	return html(
		"div",
		{},
		html("h3", { class: "text-sm font-medium text-muted-foreground mb-4" }, "Spending by Category"),
		DonutChart({ data, size: 200, showLegend: true, valueFormat: "currency" }),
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
			"tr",
			{ class: "border-b border-border hover:bg-muted/50 transition-colors" },
			html(
				"td",
				{ class: "py-3 px-4" },
				html("div", { class: "font-medium" }, tx.description),
				html("div", { class: "text-sm text-muted-foreground" }, formatDate(new Date(tx.date))),
			),
			html("td", { class: "py-3 px-4" }, Badge({ variant: "default", size: "sm" }, tx.categoryName)),
			html(
				"td",
				{ class: cx("py-3 px-4 text-right tabular-nums font-medium", amountClass) },
				`${amountPrefix}${formatCurrency(Math.abs(tx.amount))}`,
			),
		)
	})

	return html(
		"table",
		{ class: "w-full" },
		html(
			"thead",
			{},
			html(
				"tr",
				{ class: "border-b border-border" },
				html("th", { class: "py-2 px-4 text-left text-sm font-medium text-muted-foreground" }, "Transaction"),
				html("th", { class: "py-2 px-4 text-left text-sm font-medium text-muted-foreground" }, "Category"),
				html("th", { class: "py-2 px-4 text-right text-sm font-medium text-muted-foreground" }, "Amount"),
			),
		),
		html("tbody", {}, ...rows),
	)
}

const renderPortfolioTrend = (history: DashboardCharts["portfolioHistory"]): string => {
	if (history.length === 0) {
		return EmptyData({
			title: "No portfolio data",
			description: "Track your investments to see portfolio trends.",
		})
	}

	const data: AreaDataPoint[] = history.map((h) => ({
		date: new Date(h.date),
		value: h.value,
	}))

	return html(
		"div",
		{},
		html("h3", { class: "text-sm font-medium text-muted-foreground mb-4" }, "Portfolio Trend"),
		AreaChart({ data, height: 200 }),
	)
}

const renderLoadingSkeleton = (): string => {
	return html(
		"div",
		{ class: "space-y-6" },
		html(
			"div",
			{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-4" },
			SkeletonKpiTile({}),
			SkeletonKpiTile({}),
			SkeletonKpiTile({}),
			SkeletonKpiTile({}),
		),
		html(
			"div",
			{ class: "grid gap-6 lg:grid-cols-2" },
			SkeletonChart({}),
			SkeletonChart({}),
		),
		html(
			"div",
			{ class: "grid gap-6 lg:grid-cols-2" },
			Card(
				{},
				CardHeader({}, CardTitle({}, "Recent Transactions")),
				CardContent({}, SkeletonTableRow({}), SkeletonTableRow({}), SkeletonTableRow({})),
			),
			Card(
				{},
				CardHeader({}, CardTitle({}, "Upcoming")),
				CardContent({}, SkeletonText({}), SkeletonText({}), SkeletonText({}), SkeletonText({})),
			),
		),
	)
}

export const renderDashboardPage = (): string => {
	if (model.loading === "loading" || model.loading === "idle") {
		return html(
			"div",
			{},
			html("h1", { class: "text-2xl font-bold mb-6" }, "Dashboard"),
			renderLoadingSkeleton(),
		)
	}

	if (model.error) {
		return html(
			"div",
			{},
			html("h1", { class: "text-2xl font-bold mb-6" }, "Dashboard"),
			EmptyState(
				{ class: "py-16" },
				EmptyStateHeader(
					{},
					html("div", { class: "text-6xl mb-4" }, "⚠️"),
					EmptyStateTitle({}, "Error loading dashboard"),
					EmptyStateDescription({}, model.error),
				),
				EmptyStateContent(
					{},
					Button({ variant: "default", "data-action": "retry" }, "Try Again"),
				),
			),
		)
	}

	const summary = model.summary
	const charts = model.charts
	const transactions = model.recentTransactions ?? []

	if (!summary) {
		return html(
			"div",
			{},
			html("h1", { class: "text-2xl font-bold mb-6" }, "Dashboard"),
			EmptyState(
				{ class: "py-16" },
				EmptyStateHeader(
					{},
					html("div", { class: "text-6xl mb-4" }, "📊"),
					EmptyStateTitle({}, "Welcome to Plutus"),
					EmptyStateDescription({}, "Start by adding accounts and transactions."),
				),
			),
		)
	}

	return html(
		"div",
		{ class: "space-y-6" },
		html("h1", { class: "text-2xl font-bold" }, "Dashboard"),
		renderKpiBand(summary),
		html(
			"div",
			{ class: "grid gap-6 lg:grid-cols-2" },
			Card(
				{},
				CardContent({ class: "pt-6" }, charts ? renderCashflowChart(charts.cashflow) : SkeletonChart({})),
			),
			Card(
				{},
				CardContent({ class: "pt-6" }, charts ? renderSpendingChart(charts.spendingByCategory) : SkeletonChart({})),
			),
		),
		html(
			"div",
			{ class: "grid gap-6 lg:grid-cols-2" },
			Card(
				{},
				CardHeader({}, CardTitle({}, "Recent Transactions")),
				CardContent({}, renderRecentTransactions(transactions)),
			),
			Card(
				{},
				CardContent({ class: "pt-6" }, charts ? renderPortfolioTrend(charts.portfolioHistory) : SkeletonChart({})),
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
		model.recentTransactions = state.data ?? null
	})

	loadDashboard()
}

export const handleDashboardAction = async (action: string): Promise<void> => {
	if (action === "retry") {
		model.loading = "loading"
		model.error = null
		loadDashboard()
	}
}
