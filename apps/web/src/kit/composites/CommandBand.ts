/**
 * CommandBand Composite
 * 
 * Hero band with primary balance/action following ReUI Pro's dashboard-8 pattern.
 * Used for "Clear to Release", "Net Worth", and other prominent financial metrics.
 */
import { cx, html, formatCurrency } from "../primitives/html"
import { Badge } from "../primitives/Badge"
import { Button } from "../primitives/Button"
import { Frame, FramePanel } from "../primitives/Frame"
import { DotSeparator } from "../primitives/Separator"

/** Command Band Props */
export interface CommandBandProps {
	readonly title: string
	readonly subtitle?: string
	readonly owner?: { name: string; variant?: "primary" | "success" | "warning" | "info" }
	readonly date?: string
	readonly status?: string
	readonly amount: number
	readonly amountLabel?: string
	readonly settlingAmount?: number
	readonly settlingLabel?: string
	readonly primaryAction?: { label: string; onClick?: string }
	readonly secondaryAction?: { label: string; onClick?: string }
	readonly summaryTiles?: readonly CommandBandTile[]
	readonly class?: string
}

export interface CommandBandTile {
	readonly icon: string
	readonly label: string
	readonly value: string | number
	readonly format?: "currency" | "number" | "text"
}

export const CommandBand = (props: CommandBandProps): string => {
	const {
		title,
		subtitle,
		owner,
		date,
		status,
		amount,
		amountLabel = "Amount",
		settlingAmount,
		settlingLabel = "settling",
		primaryAction,
		secondaryAction,
		summaryTiles,
		class: className,
	} = props

	// Left side: metadata
	const ownerBadge = owner
		? Badge({ variant: `${owner.variant ?? "primary"}-light` as never }, owner.name)
		: ""

	const _metaLine = [date, status].filter(Boolean).join(" · ")

	const leftContent = html(
		"div",
		{ class: "flex flex-col gap-1" },
		html(
			"div",
			{ class: "flex flex-wrap items-center gap-2" },
			ownerBadge,
			date ? html("span", { class: "text-xs text-muted-foreground" }, date) : "",
		),
		html("h2", { class: "text-2xl font-semibold tracking-tight" }, title),
		subtitle || status
			? html(
					"div",
					{ class: "flex items-center gap-1.5 text-sm text-muted-foreground" },
					subtitle ? html("span", null, subtitle) : "",
					subtitle && status ? DotSeparator() : "",
					status ? html("span", null, status) : "",
				)
			: "",
	)

	// Right side: amount and actions
	const settlingLine = settlingAmount !== undefined
		? html(
				"span",
				{ class: "text-sm text-muted-foreground" },
				`${formatCurrency(settlingAmount)} ${settlingLabel}`,
			)
		: ""

	const actions = html(
		"div",
		{ class: "grid grid-cols-2 gap-2 mt-3" },
		primaryAction
			? Button(
					{ variant: "default", class: "w-full", "data-action": primaryAction.onClick },
					primaryAction.label,
				)
			: "",
		secondaryAction
			? Button(
					{ variant: "outline", class: "w-full", "data-action": secondaryAction.onClick },
					secondaryAction.label,
				)
			: "",
	)

	const rightContent = html(
		"div",
		{ class: "lg:w-[360px] lg:border-l lg:border-border lg:pl-6 pt-4 lg:pt-0 border-t lg:border-t-0" },
		html("span", { class: "text-xs font-medium text-muted-foreground uppercase tracking-wide" }, amountLabel),
		html("div", { class: "text-3xl font-semibold tracking-tight tabular-nums" }, formatCurrency(amount)),
		settlingLine,
		actions,
	)

	// Summary tiles
	const tilesHtml = summaryTiles && summaryTiles.length > 0
		? html(
				"div",
				{ class: "grid gap-2 sm:grid-cols-2 xl:grid-cols-4 mt-4 pt-4 border-t border-border" },
				...summaryTiles.map((tile) =>
					html(
						"div",
						{ class: "flex items-center gap-3" },
						html(
							"div",
							{
								class: "size-10.5 rounded-lg flex items-center justify-center border-2 border-background bg-muted shadow-icon-tile [&>svg]:size-5",
							},
							tile.icon,
						),
						html(
							"div",
							{ class: "space-y-0.5" },
							html("span", { class: "block text-xs text-muted-foreground" }, tile.label),
							html(
								"span",
								{ class: "block text-sm font-semibold tabular-nums" },
								tile.format === "currency" && typeof tile.value === "number"
									? formatCurrency(tile.value)
									: String(tile.value),
							),
						),
					),
				),
			)
		: ""

	return Frame(
		{ class: className },
		FramePanel(
			{ class: "gap-4" },
			html(
				"div",
				{ class: "flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4" },
				leftContent,
				rightContent,
			),
			tilesHtml,
		),
	)
}

/** Net Worth Band (simplified variant) */
export interface NetWorthBandProps {
	readonly amount: number
	readonly change: number
	readonly changePercent: number
	readonly period?: string
	readonly class?: string
}

export const NetWorthBand = (props: NetWorthBandProps): string => {
	const {
		amount,
		change,
		changePercent,
		period = "this month",
		class: className,
	} = props

	const isPositive = change >= 0

	return html(
		"div",
		{
			class: cx(
				"rounded-lg border border-border bg-card p-6",
				className,
			),
		},
		html("span", { class: "text-sm text-muted-foreground" }, "Net Worth"),
		html(
			"div",
			{ class: "flex items-baseline gap-3 mt-1" },
			html("span", { class: "text-4xl font-bold tracking-tight tabular-nums" }, formatCurrency(amount)),
			html(
				"span",
				{
					class: cx(
						"text-sm font-medium tabular-nums",
						isPositive ? "text-success" : "text-destructive",
					),
				},
				`${isPositive ? "+" : ""}${formatCurrency(change)} (${changePercent >= 0 ? "+" : ""}${changePercent.toFixed(1)}%) ${period}`,
			),
		),
	)
}

/** Balance Card (simple balance display) */
export interface BalanceCardProps {
	readonly label: string
	readonly amount: number
	readonly icon?: string
	readonly trend?: number
	readonly class?: string
}

export const BalanceCard = (props: BalanceCardProps): string => {
	const { label, amount, icon, trend, class: className } = props

	const iconEl = icon
		? html(
				"div",
				{
					class: "size-10 rounded-lg flex items-center justify-center bg-primary/10 text-primary [&>svg]:size-5",
				},
				icon,
			)
		: ""

	const trendEl = trend !== undefined
		? html(
				"span",
				{
					class: cx(
						"text-sm font-medium",
						trend >= 0 ? "text-success" : "text-destructive",
					),
				},
				`${trend >= 0 ? "↑" : "↓"} ${Math.abs(trend).toFixed(1)}%`,
			)
		: ""

	return html(
		"div",
		{
			class: cx(
				"flex items-center gap-4 rounded-lg border border-border bg-card p-4",
				className,
			),
		},
		iconEl,
		html(
			"div",
			{ class: "flex-1" },
			html("span", { class: "text-sm text-muted-foreground" }, label),
			html(
				"div",
				{ class: "flex items-baseline gap-2" },
				html("span", { class: "text-2xl font-semibold tabular-nums" }, formatCurrency(amount)),
				trendEl,
			),
		),
	)
}
