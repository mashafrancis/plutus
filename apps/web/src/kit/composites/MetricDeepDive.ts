/**
 * MetricDeepDiveCard Composite
 * 
 * Detailed metric analysis card following ReUI Pro's solution-analytics-8 pattern.
 * Header with period selector, chart slot, KPI rail, and alert footer.
 */
import { cx, html, formatNumber } from "../primitives/html"
import { Badge, DeltaBadge, type BadgeVariant } from "../primitives/Badge"
import { Button } from "../primitives/Button"
import { Frame, FrameHeader, FrameTitle, FramePanel, FrameFooter } from "../primitives/Frame"
import { Select, type SelectOption } from "../primitives/Input"
import { Separator, DotSeparator } from "../primitives/Separator"
import { Avatar, AvatarGroup } from "../primitives/Avatar"

/** Period options */
export const PERIOD_OPTIONS: readonly SelectOption[] = [
	{ value: "4w", label: "Last 4 weeks" },
	{ value: "8w", label: "Last 8 weeks" },
	{ value: "12w", label: "Last 12 weeks" },
	{ value: "ytd", label: "Year to date" },
]

/** Health status */
export type HealthStatus = "on-track" | "at-risk" | "behind"

const healthBadgeVariant: Record<HealthStatus, BadgeVariant> = {
	"on-track": "success-light",
	"at-risk": "warning-light",
	"behind": "destructive-light",
}

const healthLabel: Record<HealthStatus, string> = {
	"on-track": "On track",
	"at-risk": "At risk",
	"behind": "Behind",
}

/** Metric Deep Dive Props */
export interface MetricDeepDiveProps {
	readonly title: string
	readonly health: HealthStatus
	readonly metricId?: string
	readonly owners?: readonly { name: string; avatarUrl?: string }[]
	readonly lastUpdated?: string
	readonly period?: string
	readonly chartSlot?: string
	readonly kpis?: readonly MetricKpi[]
	readonly alertRule?: { label: string; threshold: string; status: "active" | "paused" }
	readonly class?: string
}

export interface MetricKpi {
	readonly label: string
	readonly value: number | string
	readonly delta?: number
	readonly priorLabel?: string
	readonly priorValue?: number | string
}

/** Metric KPI tile */
const MetricKpiTile = (kpi: MetricKpi): string => {
	const deltaBadge = kpi.delta !== undefined
		? DeltaBadge(kpi.delta, { format: "percent" })
		: ""

	const priorLine = kpi.priorLabel && kpi.priorValue !== undefined
		? html(
				"div",
				{ class: "flex items-center gap-1 text-xs text-muted-foreground" },
				html("span", null, kpi.priorLabel),
				html("span", { class: "font-medium tabular-nums" }, String(kpi.priorValue)),
			)
		: ""

	return html(
		"div",
		{ class: "rounded-lg border border-border bg-card p-4 space-y-3" },
		html("span", { class: "text-xs text-muted-foreground" }, kpi.label),
		html(
			"div",
			{ class: "flex items-baseline gap-2" },
			html("span", { class: "text-2xl font-medium tabular-nums" }, String(kpi.value)),
			deltaBadge,
		),
		kpi.priorLabel ? Separator() : "",
		priorLine,
	)
}

/** Metric Deep Dive Card */
export const MetricDeepDiveCard = (props: MetricDeepDiveProps): string => {
	const {
		title,
		health,
		metricId,
		owners,
		lastUpdated,
		period = "4w",
		chartSlot,
		kpis,
		alertRule,
		class: className,
	} = props

	// Header: breadcrumb, title, health, id
	const breadcrumb = html(
		"nav",
		{ class: "flex items-center gap-1 text-sm text-muted-foreground mb-2" },
		html("a", { href: "#", class: "hover:text-foreground" }, "Metrics"),
		html("span", null, "/"),
		html("span", { class: "text-foreground" }, title),
	)

	const titleRow = html(
		"div",
		{ class: "flex flex-wrap items-center gap-3" },
		html("h1", { class: "text-2xl font-semibold tracking-tight" }, title),
		Badge({ variant: healthBadgeVariant[health] }, healthLabel[health]),
		metricId
			? html("code", { class: "text-xs font-mono text-muted-foreground" }, metricId)
			: "",
	)

	// Owners and meta
	const ownersEl = owners && owners.length > 0
		? AvatarGroup({ avatars: owners.map((o) => ({ name: o.name, src: o.avatarUrl })), size: "sm" })
		: ""

	const metaRow = html(
		"div",
		{ class: "flex items-center gap-3 text-sm text-muted-foreground mt-2" },
		ownersEl,
		lastUpdated
			? html(
					"span",
					{ class: "flex items-center gap-1.5" },
					html("span", null, "Updated"),
					html("span", { class: "font-medium text-foreground" }, lastUpdated),
				)
			: "",
	)

	// Actions: period selector, watch, refresh, more
	const actions = html(
		"div",
		{ class: "flex items-center gap-2" },
		Select({
			options: PERIOD_OPTIONS as SelectOption[],
			value: period,
			class: "w-[9.5rem]",
			"aria-label": "Select period",
		}),
		Button(
			{ variant: "outline", size: "sm", "data-action": "watch" },
			`<svg class="size-4 mr-1.5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>Watch`,
		),
		Button(
			{ variant: "ghost", size: "icon-sm", "aria-label": "Refresh", "data-action": "refresh" },
			`<svg class="size-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12a9 9 0 0 0-9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5"/><path d="M3 12a9 9 0 0 0 9 9 9.75 9.75 0 0 0 6.74-2.74L21 16"/><path d="M16 16h5v5"/></svg>`,
		),
	)

	// KPI rail
	const kpiRail = kpis && kpis.length > 0
		? html(
				"div",
				{ class: "grid grid-cols-2 lg:grid-cols-4 gap-4 lg:gap-6" },
				...kpis.map(MetricKpiTile),
			)
		: ""

	// Alert footer
	const alertFooter = alertRule
		? html(
				"div",
				{ class: "flex items-center justify-between gap-4 text-sm" },
				html(
					"div",
					{ class: "flex items-center gap-2" },
					`<svg class="size-4 text-muted-foreground" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`,
					html("span", { class: "text-muted-foreground" }, alertRule.label),
					html("span", { class: "font-medium" }, alertRule.threshold),
				),
				Badge(
					{ variant: alertRule.status === "active" ? "success-light" : "default", size: "sm" },
					alertRule.status === "active" ? "Active" : "Paused",
				),
			)
		: ""

	return html(
		"div",
		{ class: cx("max-w-6xl space-y-6", className) },
		// Header section
		html(
			"div",
			{ class: "border-b border-border pb-5 space-y-4" },
			breadcrumb,
			html(
				"div",
				{ class: "flex flex-wrap items-start justify-between gap-4" },
				html("div", null, titleRow, metaRow),
				actions,
			),
		),
		// KPI rail
		kpiRail,
		// Chart section
		chartSlot
			? Frame(
					{},
					FrameHeader(
						{ border: true },
						html(
							"div",
							{ class: "flex items-center gap-2" },
							html("div", { class: "size-3 rounded-full bg-chart-1" }),
							FrameTitle(null, "Trend"),
						),
					),
					FramePanel({ class: "h-[300px]" }, chartSlot),
					alertFooter ? FrameFooter(null, alertFooter) : "",
				)
			: "",
	)
}

/** Cohort breakdown row (hatched progress bar) */
export interface CohortRowProps {
	readonly name: string
	readonly code?: string
	readonly current: number
	readonly total: number
	readonly class?: string
}

export const CohortRow = (props: CohortRowProps): string => {
	const { name, code, current, total, class: className } = props
	const percent = total > 0 ? (current / total) * 100 : 0

	// Color based on percentage
	let colorClass = "bg-warning"
	if (percent >= 65) colorClass = "bg-success"
	else if (percent >= 45) colorClass = "bg-primary"

	return html(
		"div",
		{ class: cx("space-y-1.5", className) },
		html(
			"div",
			{ class: "flex items-center justify-between gap-2" },
			html(
				"div",
				{ class: "flex items-center gap-2" },
				html("span", { class: "text-sm font-medium" }, name),
				code ? html("code", { class: "text-xs font-mono text-muted-foreground" }, code) : "",
			),
			html(
				"span",
				{ class: "text-sm text-muted-foreground tabular-nums" },
				`${current} of ${total} (${percent.toFixed(0)}%)`,
			),
		),
		// Hatched track progress bar
		html(
			"div",
			{ class: "relative h-1.5 w-full rounded-full overflow-hidden" },
			html("div", {
				class: "absolute inset-0 bg-muted",
				style: `background-image: repeating-linear-gradient(135deg, transparent, transparent 2px, var(--color-border) 2px, var(--color-border) 4px)`,
			}),
			html("div", {
				class: cx("relative h-full rounded-full", colorClass),
				style: `width: ${percent}%`,
			}),
		),
	)
}

/** Cohort breakdown section */
export interface CohortBreakdownProps {
	readonly title?: string
	readonly rows: readonly CohortRowProps[]
	readonly class?: string
}

export const CohortBreakdown = (props: CohortBreakdownProps): string => {
	const { title = "Cohort Breakdown", rows, class: className } = props

	return Frame(
		{ class: className },
		FrameHeader(null, FrameTitle(null, title)),
		FramePanel(
			{ class: "space-y-4" },
			...rows.map(CohortRow),
		),
	)
}
