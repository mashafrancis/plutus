/**
 * KpiTile & KpiBand Composites
 * 
 * Key Performance Indicator display components following ReUI Pro's dashboard-7
 * and data-grid-advanced-2 patterns.
 */
import { cx, html, formatNumber, formatCurrency, formatCompact } from "../primitives/html"
import { Badge, DeltaBadge } from "../primitives/Badge"
import { Frame, FramePanel } from "../primitives/Frame"

/** KPI Tile Props */
export interface KpiTileProps {
	readonly title: string
	readonly value: number | string
	readonly delta?: number
	readonly deltaLabel?: string
	readonly icon?: string
	readonly iconColor?: "primary" | "success" | "warning" | "destructive" | "info"
	readonly format?: "number" | "currency" | "compact" | "percent"
	readonly currency?: string
	readonly sparkline?: readonly number[]
	readonly class?: string
}

const iconColorClasses: Record<string, string> = {
	primary: "bg-primary/10 text-primary",
	success: "bg-success-light text-success",
	warning: "bg-warning-light text-warning",
	destructive: "bg-destructive-light text-destructive",
	info: "bg-info-light text-info",
}

const formatValue = (value: number | string, format?: string, currency?: string): string => {
	if (typeof value === "string") return value
	switch (format) {
		case "currency":
			return formatCurrency(value, currency)
		case "compact":
			return formatCompact(value)
		case "percent":
			return `${(value * 100).toFixed(1)}%`
		default:
			return formatNumber(value)
	}
}

/** Render CSS bar sparkline */
const renderSparkline = (data: readonly number[]): string => {
	if (data.length === 0) return ""
	
	const max = Math.max(...data)
	const min = Math.min(...data)
	const range = max - min || 1

	const bars = data
		.map((value, i) => {
			const height = Math.max(16, ((value - min) / range) * 100)
			const isLast = i === data.length - 1
			return html("div", {
				class: cx(
					"w-1 rounded-full",
					isLast ? "bg-primary" : "bg-primary/30",
				),
				style: `height: ${height}%`,
			})
		})
		.join("")

	return html(
		"div",
		{
			class: "flex items-end gap-0.5 h-10",
			"aria-hidden": true,
		},
		bars,
	)
}

/** KPI Tile */
export const KpiTile = (props: KpiTileProps): string => {
	const {
		title,
		value,
		delta,
		deltaLabel,
		icon,
		iconColor = "primary",
		format,
		currency,
		sparkline,
		class: className,
	} = props

	const iconTile = icon
		? html(
				"div",
				{
					class: cx(
						"size-10 rounded-lg flex items-center justify-center",
						"border-2 border-background shadow-icon-tile",
						iconColorClasses[iconColor],
					),
				},
				html("span", { class: "[&>svg]:size-5" }, icon),
			)
		: ""

	const deltaBadge = delta !== undefined
		? DeltaBadge(delta, { format: "percent" })
		: ""

	const sparklineEl = sparkline
		? renderSparkline(sparkline)
		: ""

	return Frame(
		{ class: className },
		FramePanel(
			{ class: "min-h-28 justify-between gap-3" },
			// Header row: icon, title, delta
			html(
				"div",
				{ class: "flex items-start justify-between gap-3" },
				html(
					"div",
					{ class: "flex items-center gap-3" },
					iconTile,
					html(
						"div",
						{ class: "space-y-0.5" },
						html("span", { class: "text-sm font-medium text-foreground" }, title),
						deltaLabel
							? html("span", { class: "block text-xs text-muted-foreground" }, deltaLabel)
							: "",
					),
				),
				deltaBadge,
			),
			// Value row
			html(
				"div",
				{ class: "grid grid-cols-[1fr_auto] items-end gap-4" },
				html(
					"span",
					{ class: "text-xl font-semibold tracking-tight tabular-nums" },
					formatValue(value, format, currency),
				),
				sparklineEl,
			),
		),
	)
}

/** KPI Band (row of KPI tiles) */
export interface KpiBandProps {
	readonly tiles: readonly KpiTileProps[]
	readonly columns?: 2 | 3 | 4
	readonly class?: string
}

export const KpiBand = (props: KpiBandProps): string => {
	const {
		tiles,
		columns = 4,
		class: className,
	} = props

	const colsClass = {
		2: "sm:grid-cols-2",
		3: "sm:grid-cols-2 lg:grid-cols-3",
		4: "sm:grid-cols-2 lg:grid-cols-4",
	}[columns]

	const tilesHtml = tiles.map((tile) => KpiTile(tile)).join("")

	return html(
		"div",
		{
			class: cx(
				"grid gap-2 xl:gap-3",
				colsClass,
				className,
			),
		},
		tilesHtml,
	)
}

/** Region scorecard (toggle button variant from data-grid-advanced-2) */
export interface RegionCardProps {
	readonly region: string
	readonly profit: number
	readonly trend: number
	readonly gains: number
	readonly losses: number
	readonly active?: boolean
	readonly class?: string
}

export const RegionCard = (props: RegionCardProps): string => {
	const {
		region,
		profit,
		trend,
		gains,
		losses,
		active = false,
		class: className,
	} = props

	const total = gains + losses || 1
	const gainsWidth = (gains / total) * 100
	const lossesWidth = (losses / total) * 100

	return html(
		"button",
		{
			type: "button",
			class: cx(
				"flex flex-col gap-2 p-3 rounded-lg border text-left transition-colors",
				active
					? "border-foreground/30 bg-muted/50"
					: "border-border hover:border-foreground/20 hover:bg-muted/30",
				className,
			),
			"aria-pressed": active,
			"data-region": region,
		},
		html(
			"div",
			{ class: "flex items-center justify-between gap-2" },
			html("span", { class: "text-sm font-medium" }, region),
			DeltaBadge(trend, { format: "percent" }),
		),
		html(
			"span",
			{ class: "text-lg font-semibold tabular-nums" },
			formatCurrency(profit),
		),
		// Gain/loss split bar
		html(
			"div",
			{ class: "flex h-1.5 w-full rounded-full overflow-hidden" },
			html("div", {
				class: "bg-success h-full",
				style: `width: ${gainsWidth}%`,
			}),
			html("div", {
				class: "bg-destructive h-full",
				style: `width: ${lossesWidth}%`,
			}),
		),
	)
}

/** Region scorecard band */
export interface RegionBandProps {
	readonly cards: readonly RegionCardProps[]
	readonly activeRegion?: string
	readonly class?: string
}

export const RegionBand = (props: RegionBandProps): string => {
	const { cards, activeRegion, class: className } = props

	const cardsHtml = cards
		.map((card) => RegionCard({ ...card, active: card.region === activeRegion }))
		.join("")

	return html(
		"div",
		{
			class: cx(
				"flex gap-2 overflow-x-auto pb-2 snap-x snap-mandatory",
				"@md:grid @md:grid-cols-2 @4xl:grid-cols-4 @md:overflow-visible @md:pb-0",
				className,
			),
		},
		cardsHtml,
	)
}
