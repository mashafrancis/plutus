/**
 * Investments Page
 * 
 * Portfolio KPIs, asset allocation, historical performance, and holdings CRUD.
 */
import { html, cx, formatCurrency, formatPercent, formatDate } from "../kit/primitives/html"
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "../kit/primitives/Frame"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Input, Select, type SelectOption } from "../kit/primitives/Input"
import { Skeleton, SkeletonCard, SkeletonChart, SkeletonTableRow } from "../kit/primitives/Skeleton"
import { EmptyState, EmptyStateHeader, EmptyStateTitle, EmptyStateDescription, EmptyStateContent, EmptyData } from "../kit/primitives/EmptyState"
import { Dialog, DialogBackdrop, DialogHeader, DialogTitle, DialogContent, DialogFooter } from "../kit/primitives/Dialog"
import { KpiTile } from "../kit/composites/KpiTile"
import { DonutChart, AreaChart, type DonutSegment, type AreaDataPoint } from "../kit/charts"
import {
	investmentsStore,
	loadInvestments,
	client,
	type Investment,
	type InvestmentsSummary,
	type PortfolioHistoryPoint,
	type LoadingState,
} from "../data"

const investmentTypeLabels: Record<Investment["type"], string> = {
	stock: "Stock",
	etf: "ETF",
	crypto: "Crypto",
	mutual_fund: "Mutual Fund",
	bond: "Bond",
	real_estate: "Real Estate",
	other: "Other",
}

const investmentTypeColors: Record<Investment["type"], string> = {
	stock: "#3B82F6",
	etf: "#10B981",
	crypto: "#F59E0B",
	mutual_fund: "#8B5CF6",
	bond: "#EC4899",
	real_estate: "#06B6D4",
	other: "#6B7280",
}

const typeOptions: SelectOption[] = [
	{ value: "stock", label: "Stock" },
	{ value: "etf", label: "ETF" },
	{ value: "crypto", label: "Cryptocurrency" },
	{ value: "mutual_fund", label: "Mutual Fund" },
	{ value: "bond", label: "Bond" },
	{ value: "real_estate", label: "Real Estate" },
	{ value: "other", label: "Other" },
]

interface InvestmentsModel {
	investments: Investment[]
	summary: InvestmentsSummary | null
	history: PortfolioHistoryPoint[]
	loading: LoadingState
	error: string | null
	dialogOpen: boolean
	editingInvestment: Investment | null
}

let model: InvestmentsModel = {
	investments: [],
	summary: null,
	history: [],
	loading: "idle",
	error: null,
	dialogOpen: false,
	editingInvestment: null,
}

const renderKpiBand = (summary: InvestmentsSummary): string => {
	const { total } = summary

	return html(
		"div",
		{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-4" },
		KpiTile({
			label: "Portfolio Value",
			value: formatCurrency(total.currentValue),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
		}),
		KpiTile({
			label: "Cost Basis",
			value: formatCurrency(total.costBasis),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
		}),
		KpiTile({
			label: "Total Gain/Loss",
			value: formatCurrency(total.gainLoss),
			trend: total.gainLossPercent,
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
		}),
		KpiTile({
			label: "Holdings",
			value: String(total.count),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M9 21V9"/></svg>`,
		}),
	)
}

const renderAllocationChart = (summary: InvestmentsSummary): string => {
	const segments: DonutSegment[] = summary.byType.map((item) => ({
		label: investmentTypeLabels[item.type as Investment["type"]] || item.type,
		value: item.currentValue,
		color: investmentTypeColors[item.type as Investment["type"]] || "#6B7280",
	}))

	if (segments.length === 0) {
		return EmptyData({ title: "No allocation data", description: "Add investments to see your portfolio allocation." })
	}

	return html(
		"div",
		null,
		html("h3", { class: "text-sm font-medium text-muted-foreground mb-4" }, "Asset Allocation"),
		DonutChart({ segments, size: 220, showLegend: true, valueFormat: "currency" }),
	)
}

const renderHistoryChart = (history: PortfolioHistoryPoint[]): string => {
	if (history.length === 0) {
		return EmptyData({ title: "No history data", description: "Portfolio history will appear after daily snapshots." })
	}

	const data: AreaDataPoint[] = history.map((h) => ({
		date: new Date(h.date),
		value: h.value,
	}))

	return html(
		"div",
		null,
		html("h3", { class: "text-sm font-medium text-muted-foreground mb-4" }, "Portfolio Performance"),
		AreaChart({ data, height: 200, valueFormat: "currency" }),
	)
}

const renderHoldingsTable = (investments: Investment[]): string => {
	if (investments.length === 0) {
		return EmptyData({ title: "No holdings", description: "Add your first investment to start tracking your portfolio." })
	}

	const rows = investments.map((inv) => {
		const currentValue = inv.quantity * inv.currentPrice
		const costBasis = inv.quantity * inv.purchasePrice
		const gainLoss = currentValue - costBasis
		const gainLossPercent = costBasis > 0 ? (gainLoss / costBasis) * 100 : 0

		return html(
			"tr",
			{ class: "border-b border-border hover:bg-muted/50", "data-investment-id": inv.id },
			html(
				"td",
				{ class: "py-3 px-4" },
				html("div", { class: "font-medium" }, inv.name),
				inv.symbol ? html("div", { class: "text-sm text-muted-foreground" }, inv.symbol) : "",
			),
			html(
				"td",
				{ class: "py-3 px-4" },
				Badge({ variant: "secondary", size: "sm" }, investmentTypeLabels[inv.type]),
			),
			html("td", { class: "py-3 px-4 text-right tabular-nums" }, inv.quantity.toLocaleString()),
			html("td", { class: "py-3 px-4 text-right tabular-nums" }, formatCurrency(inv.currentPrice, inv.currency)),
			html("td", { class: "py-3 px-4 text-right tabular-nums font-medium" }, formatCurrency(currentValue, inv.currency)),
			html(
				"td",
				{ class: cx("py-3 px-4 text-right tabular-nums", gainLoss >= 0 ? "text-success" : "text-destructive") },
				html("div", null, `${gainLoss >= 0 ? "+" : ""}${formatCurrency(gainLoss, inv.currency)}`),
				html("div", { class: "text-sm" }, `${gainLossPercent >= 0 ? "+" : ""}${formatPercent(gainLossPercent)}`),
			),
			html(
				"td",
				{ class: "py-3 px-4" },
				html(
					"div",
					{ class: "flex items-center gap-1" },
					Button({ variant: "ghost", size: "icon-xs", "data-action": "edit", "data-id": inv.id, "aria-label": "Edit" }, "✏️"),
					Button({ variant: "ghost", size: "icon-xs", "data-action": "delete", "data-id": inv.id, "aria-label": "Delete" }, "🗑️"),
				),
			),
		)
	})

	return html(
		"div",
		{ class: "overflow-x-auto" },
		html(
			"table",
			{ class: "w-full" },
			html(
				"thead",
				null,
				html(
					"tr",
					{ class: "border-b border-border bg-muted/50" },
					html("th", { class: "py-2 px-4 text-left text-xs font-medium text-muted-foreground" }, "Name"),
					html("th", { class: "py-2 px-4 text-left text-xs font-medium text-muted-foreground" }, "Type"),
					html("th", { class: "py-2 px-4 text-right text-xs font-medium text-muted-foreground" }, "Quantity"),
					html("th", { class: "py-2 px-4 text-right text-xs font-medium text-muted-foreground" }, "Price"),
					html("th", { class: "py-2 px-4 text-right text-xs font-medium text-muted-foreground" }, "Value"),
					html("th", { class: "py-2 px-4 text-right text-xs font-medium text-muted-foreground" }, "Gain/Loss"),
					html("th", { class: "py-2 px-4 w-20" }),
				),
			),
			html("tbody", null, ...rows),
		),
	)
}

const renderInvestmentForm = (investment: Investment | null): string => {
	return html(
		"form",
		{ class: "space-y-4", "data-form": "investment" },
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Name"),
				Input({ name: "name", placeholder: "Apple Inc.", value: investment?.name ?? "" }),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Symbol (optional)"),
				Input({ name: "symbol", placeholder: "AAPL", value: investment?.symbol ?? "" }),
			),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Type"),
				Select({ name: "type", options: typeOptions, value: investment?.type ?? "stock" }),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Quantity"),
				Input({ name: "quantity", type: "number", step: "0.00000001", placeholder: "10", value: investment?.quantity?.toString() ?? "" }),
			),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Purchase Price"),
				Input({ name: "purchasePrice", type: "number", step: "0.01", placeholder: "150.00", value: investment?.purchasePrice?.toString() ?? "" }),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Current Price"),
				Input({ name: "currentPrice", type: "number", step: "0.01", placeholder: "175.00", value: investment?.currentPrice?.toString() ?? "" }),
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
					value: investment?.currency ?? "USD",
				}),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Purchase Date"),
				Input({ name: "purchaseDate", type: "date", value: investment?.purchaseDate?.split("T")[0] ?? new Date().toISOString().split("T")[0] }),
			),
		),
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Notes (optional)"),
			Input({ name: "notes", placeholder: "Long-term hold...", value: investment?.notes ?? "" }),
		),
	)
}

const renderDialog = (): string => {
	if (!model.dialogOpen) return ""

	const isEdit = model.editingInvestment !== null
	const title = isEdit ? "Edit Investment" : "Add Investment"

	return Dialog(
		{ open: true },
		DialogBackdrop({ "data-action": "close-dialog" }),
		DialogHeader(null, DialogTitle(null, title)),
		DialogContent(null, renderInvestmentForm(model.editingInvestment)),
		DialogFooter(
			null,
			Button({ variant: "outline", "data-action": "close-dialog" }, "Cancel"),
			Button({ variant: "default", "data-action": "save-investment" }, isEdit ? "Save Changes" : "Add Investment"),
		),
	)
}

const renderEmptyState = (): string => {
	return EmptyState(
		{ class: "py-16" },
		EmptyStateHeader(
			null,
			html("div", { class: "text-6xl mb-4" }, "📈"),
			EmptyStateTitle(null, "No investments yet"),
			EmptyStateDescription(null, "Start tracking your investment portfolio."),
		),
		EmptyStateContent(
			null,
			Button({ variant: "default", "data-action": "add-investment" }, "Add Investment"),
		),
	)
}

export const renderInvestmentsPage = (): string => {
	if (model.loading === "loading" || model.loading === "idle") {
		return html(
			"div",
			null,
			html("h1", { class: "text-2xl font-bold mb-6" }, "Investments"),
			html(
				"div",
				{ class: "space-y-6" },
				html("div", { class: "grid gap-4 md:grid-cols-2 lg:grid-cols-4" }, ...Array(4).fill(null).map(() => SkeletonCard({ class: "h-24" }))),
				html("div", { class: "grid gap-6 lg:grid-cols-2" }, SkeletonChart({ height: 200 }), SkeletonChart({ height: 200 })),
				...Array(5).fill(null).map(() => SkeletonTableRow({ columns: 7 })),
			),
		)
	}

	if (model.investments.length === 0) {
		return html(
			"div",
			null,
			html("h1", { class: "text-2xl font-bold mb-6" }, "Investments"),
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
			html("h1", { class: "text-2xl font-bold" }, "Investments"),
			Button({ variant: "default", size: "sm", "data-action": "add-investment" }, "+ Investment"),
		),
		model.summary ? renderKpiBand(model.summary) : "",
		html(
			"div",
			{ class: "grid gap-6 lg:grid-cols-2" },
			Card(null, CardContent({ class: "pt-6" }, model.summary ? renderAllocationChart(model.summary) : "")),
			Card(null, CardContent({ class: "pt-6" }, renderHistoryChart(model.history))),
		),
		Card(
			null,
			CardHeader(null, CardTitle(null, "Holdings")),
			CardContent({ class: "p-0" }, renderHoldingsTable(model.investments)),
		),
		renderDialog(),
	)
}

export const initInvestments = async (): Promise<void> => {
	model.loading = "loading"

	investmentsStore.subscribe((state) => {
		model.investments = state.data ?? []
		model.loading = state.loading
		model.error = state.error
	})

	await loadInvestments()

	try {
		const [summaryResult, historyResult] = await Promise.all([
			client.investments.summary(),
			client.investments.history(30),
		])
		model.summary = summaryResult.summary
		model.history = historyResult.history
	} catch (e) {
		console.error("Failed to load investment data:", e)
	}
}

export const handleInvestmentsAction = async (action: string, id?: string): Promise<void> => {
	if (action === "add-investment") {
		model.editingInvestment = null
		model.dialogOpen = true
	}
	if (action === "close-dialog") {
		model.dialogOpen = false
		model.editingInvestment = null
	}
	if (action === "edit" && id) {
		const investment = model.investments.find((i) => i.id === id)
		if (investment) {
			model.editingInvestment = investment
			model.dialogOpen = true
		}
	}
	if (action === "delete" && id) {
		if (confirm("Delete this investment?")) {
			await client.investments.delete(id)
			loadInvestments()
		}
	}
	if (action === "save-investment") {
		const form = document.querySelector('[data-form="investment"]') as HTMLFormElement
		if (form) {
			const formData = new FormData(form)
			const data = {
				name: formData.get("name") as string,
				symbol: (formData.get("symbol") as string) || null,
				type: formData.get("type") as Investment["type"],
				quantity: parseFloat(formData.get("quantity") as string) || 0,
				purchasePrice: parseFloat(formData.get("purchasePrice") as string) || 0,
				currentPrice: parseFloat(formData.get("currentPrice") as string) || 0,
				currency: formData.get("currency") as string,
				purchaseDate: formData.get("purchaseDate") as string,
				notes: (formData.get("notes") as string) || null,
			}

			if (model.editingInvestment) {
				await client.investments.update(model.editingInvestment.id, data)
			} else {
				await client.investments.create(data)
			}

			model.dialogOpen = false
			model.editingInvestment = null
			loadInvestments()
		}
	}
}
