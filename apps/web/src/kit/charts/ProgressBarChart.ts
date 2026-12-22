/**
 * ProgressBarChart / CohortBar Components
 * 
 * Hatched-track goal & budget progress bars from solution-analytics-8.
 * Following bklit design language.
 */
import { uid, html, cx, formatNumber, formatCurrency } from "../primitives/html"

/** Progress bar variant */
export type ProgressVariant = "default" | "success" | "warning" | "danger" | "gradient"

/** Progress bar props */
export interface ProgressBarChartProps {
	readonly value: number
	readonly max?: number
	readonly target?: number
	readonly variant?: ProgressVariant
	readonly showLabel?: boolean
	readonly showValue?: boolean
	readonly label?: string
	readonly valueFormat?: "number" | "currency" | "percent"
	readonly height?: number
	readonly hatched?: boolean
	readonly animated?: boolean
	readonly class?: string
}

/** Get variant color */
const getVariantColor = (variant: ProgressVariant): string => {
	switch (variant) {
		case "success":
			return "var(--color-chart-positive)"
		case "warning":
			return "var(--color-chart-warning)"
		case "danger":
			return "var(--color-chart-negative)"
		case "gradient":
			return "var(--color-chart-primary)"
		default:
			return "var(--color-chart-primary)"
	}
}

export const ProgressBarChart = (props: ProgressBarChartProps): string => {
	const {
		value,
		max = 100,
		target,
		variant = "default",
		showLabel = true,
		showValue = true,
		label,
		valueFormat = "percent",
		height = 8,
		hatched = false,
		animated = false,
		class: className,
	} = props

	const percent = Math.min(100, Math.max(0, (value / max) * 100))
	const targetPercent = target ? Math.min(100, (target / max) * 100) : null
	const id = uid("progress")
	const color = getVariantColor(variant)

	// Hatched pattern
	const hatchPattern = hatched
		? `
			<pattern id="${id}-hatch" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
				<line x1="0" y1="0" x2="0" y2="6" stroke="currentColor" stroke-width="2" opacity="0.15" />
			</pattern>
		`
		: ""

	// Gradient for smooth color
	const gradient = variant === "gradient"
		? `
			<linearGradient id="${id}-gradient" x1="0%" y1="0%" x2="100%" y2="0%">
				<stop offset="0%" stop-color="var(--color-chart-primary)" />
				<stop offset="100%" stop-color="var(--color-chart-secondary)" />
			</linearGradient>
		`
		: ""

	const fill = variant === "gradient" ? `url(#${id}-gradient)` : color

	// SVG bar
	const svgBar = `
		<svg class="w-full overflow-visible" height="${height}" role="progressbar" aria-valuenow="${value}" aria-valuemin="0" aria-valuemax="${max}">
			<defs>
				${hatchPattern}
				${gradient}
			</defs>
			<!-- Track -->
			<rect x="0" y="0" width="100%" height="${height}" rx="${height / 2}" fill="var(--color-muted)" />
			${hatched ? `<rect x="0" y="0" width="100%" height="${height}" rx="${height / 2}" fill="url(#${id}-hatch)" />` : ""}
			<!-- Progress -->
			<rect x="0" y="0" width="${percent}%" height="${height}" rx="${height / 2}" fill="${fill}" ${animated ? 'style="transition: width 0.5s ease"' : ""} />
			${targetPercent !== null
				? `<line x1="${targetPercent}%" y1="-2" x2="${targetPercent}%" y2="${height + 2}" stroke="var(--color-foreground)" stroke-width="2" stroke-dasharray="2 2" />`
				: ""
			}
		</svg>
	`

	// Value formatting
	const formattedValue = (() => {
		switch (valueFormat) {
			case "currency":
				return formatCurrency(value)
			case "number":
				return formatNumber(value)
			default:
				return `${percent.toFixed(0)}%`
		}
	})()

	if (!showLabel && !showValue) {
		return html("div", { class: className }, svgBar)
	}

	return html(
		"div",
		{ class: cx("flex flex-col gap-1", className) },
		showLabel || showValue
			? html(
					"div",
					{ class: "flex items-center justify-between text-sm" },
					label ? `<span class="text-muted-foreground">${label}</span>` : "",
					showValue ? `<span class="font-medium tabular-nums">${formattedValue}</span>` : "",
			  )
			: "",
		svgBar,
	)
}

/** Cohort progress bar with breakdown */
export interface CohortSegment {
	readonly id: string
	readonly label: string
	readonly value: number
	readonly color: string
	readonly hatched?: boolean
}

export interface CohortBarProps {
	readonly segments: readonly CohortSegment[]
	readonly total?: number
	readonly height?: number
	readonly showLabels?: boolean
	readonly showLegend?: boolean
	readonly class?: string
}

export const CohortBar = (props: CohortBarProps): string => {
	const {
		segments,
		total: totalProp,
		height = 24,
		showLabels = false,
		showLegend = true,
		class: className,
	} = props

	const total = totalProp ?? segments.reduce((sum, s) => sum + s.value, 0)
	const id = uid("cohort")

	// Generate hatched patterns
	const patterns = segments
		.filter((s) => s.hatched)
		.map(
			(s) => `
				<pattern id="${id}-hatch-${s.id}" patternUnits="userSpaceOnUse" width="6" height="6" patternTransform="rotate(45)">
					<rect width="6" height="6" fill="${s.color}" />
					<line x1="0" y1="0" x2="0" y2="6" stroke="white" stroke-width="2" opacity="0.3" />
				</pattern>
			`,
		)
		.join("")

	// Calculate widths
	let currentX = 0
	const rects = segments
		.map((s) => {
			const width = (s.value / total) * 100
			const x = currentX
			currentX += width

			const fill = s.hatched ? `url(#${id}-hatch-${s.id})` : s.color
			const pct = ((s.value / total) * 100).toFixed(0)

			return `
				<rect x="${x}%" y="0" width="${width}%" height="${height}" fill="${fill}" />
				${showLabels && width > 8
					? `<text x="${x + width / 2}%" y="${height / 2}" text-anchor="middle" dominant-baseline="middle" fill="white" font-size="11" font-weight="500">${pct}%</text>`
					: ""
				}
			`
		})
		.join("")

	const svgBar = `
		<svg class="w-full overflow-hidden rounded" height="${height}">
			<defs>${patterns}</defs>
			<rect x="0" y="0" width="100%" height="${height}" fill="var(--color-muted)" rx="4" />
			<g clip-path="inset(0 round 4px)">${rects}</g>
		</svg>
	`

	if (!showLegend) {
		return html("div", { class: className }, svgBar)
	}

	const legend = html(
		"div",
		{ class: "flex flex-wrap items-center gap-x-4 gap-y-1 mt-2" },
		segments
			.map((s) => {
				const pct = ((s.value / total) * 100).toFixed(1)
				return `
					<div class="flex items-center gap-1.5 text-xs">
						<span class="size-2.5 rounded-sm ${s.hatched ? "bg-stripes" : ""}" style="background-color: ${s.color}"></span>
						<span class="text-muted-foreground">${s.label}</span>
						<span class="font-medium tabular-nums">${pct}%</span>
					</div>
				`
			})
			.join(""),
	)

	return html("div", { class: className }, svgBar, legend)
}

/** Goal progress bar with target marker */
export interface GoalProgressProps {
	readonly current: number
	readonly target: number
	readonly label?: string
	readonly showValues?: boolean
	readonly valueFormat?: "number" | "currency"
	readonly variant?: "default" | "success" | "warning" | "danger"
	readonly height?: number
	readonly class?: string
}

export const GoalProgress = (props: GoalProgressProps): string => {
	const {
		current,
		target,
		label,
		showValues = true,
		valueFormat = "currency",
		variant: variantProp,
		height = 12,
		class: className,
	} = props

	const percent = Math.min(150, (current / target) * 100)
	const variant = variantProp ?? (percent >= 100 ? "success" : percent >= 75 ? "warning" : "default")
	const color = getVariantColor(variant)

	const format = (v: number) =>
		valueFormat === "currency" ? formatCurrency(v) : formatNumber(v)

	const header = html(
		"div",
		{ class: "flex items-center justify-between mb-1" },
		label ? `<span class="text-sm text-muted-foreground">${label}</span>` : "",
		showValues
			? `<span class="text-sm font-medium tabular-nums">${format(current)} / ${format(target)}</span>`
			: "",
	)

	const bar = `
		<div class="relative" style="height: ${height}px">
			<div class="absolute inset-0 rounded-full bg-muted"></div>
			<div class="absolute inset-y-0 left-0 rounded-full" style="width: ${Math.min(100, percent)}%; background-color: ${color}; transition: width 0.3s ease"></div>
			${percent > 100
				? `<div class="absolute inset-y-0 rounded-r-full" style="left: 100%; width: ${Math.min(50, percent - 100)}%; background: repeating-linear-gradient(45deg, ${color}, ${color} 2px, transparent 2px, transparent 6px)"></div>`
				: ""
			}
			<div class="absolute top-1/2 -translate-y-1/2 w-0.5 h-[150%]" style="left: 100%; background-color: var(--color-foreground)"></div>
		</div>
	`

	return html("div", { class: className }, header, bar)
}

/** Budget progress bar with overspend indicator */
export interface BudgetProgressProps {
	readonly spent: number
	readonly budget: number
	readonly label?: string
	readonly showOverspend?: boolean
	readonly class?: string
}

export const BudgetProgress = (props: BudgetProgressProps): string => {
	const {
		spent,
		budget,
		label,
		showOverspend = true,
		class: className,
	} = props

	const percent = (spent / budget) * 100
	const isOverBudget = percent > 100
	const variant = isOverBudget ? "danger" : percent > 85 ? "warning" : "default"
	const color = getVariantColor(variant)

	const header = html(
		"div",
		{ class: "flex items-center justify-between mb-1" },
		label ? `<span class="text-sm text-muted-foreground">${label}</span>` : "",
		`<span class="text-sm tabular-nums ${isOverBudget ? "text-destructive font-medium" : ""}">
			${formatCurrency(spent)} / ${formatCurrency(budget)}
			${isOverBudget && showOverspend ? ` (+${formatCurrency(spent - budget)})` : ""}
		</span>`,
	)

	const bar = `
		<div class="relative h-2 rounded-full bg-muted overflow-hidden">
			<div class="absolute inset-y-0 left-0 rounded-full" style="width: ${Math.min(100, percent)}%; background-color: ${color}"></div>
			${isOverBudget && showOverspend
				? `<div class="absolute inset-y-0 rounded-r-full animate-pulse" style="left: 100%; width: ${Math.min(50, percent - 100)}%; transform: translateX(-100%); background: linear-gradient(90deg, ${color}, var(--color-destructive))"></div>`
				: ""
			}
		</div>
	`

	return html("div", { class: className }, header, bar)
}

/** Stacked horizontal progress (for breakdown) */
export interface StackedProgressSegment {
	readonly value: number
	readonly color: string
	readonly label?: string
}

export interface StackedProgressProps {
	readonly segments: readonly StackedProgressSegment[]
	readonly height?: number
	readonly gap?: number
	readonly class?: string
}

export const StackedProgress = (props: StackedProgressProps): string => {
	const {
		segments,
		height = 8,
		gap = 2,
		class: className,
	} = props

	const total = segments.reduce((sum, s) => sum + s.value, 0)
	if (total === 0) return html("div", { class: className })

	let currentX = 0
	const bars = segments
		.filter((s) => s.value > 0)
		.map((s, i, arr) => {
			const width = (s.value / total) * 100
			const x = currentX
			currentX += width + (i < arr.length - 1 ? (gap / 100) * 100 : 0)

			const isFirst = i === 0
			const isLast = i === arr.length - 1
			const radius = height / 2
			const borderRadius = `${isFirst ? radius : 0}px ${isLast ? radius : 0}px ${isLast ? radius : 0}px ${isFirst ? radius : 0}px`

			return `<div class="absolute inset-y-0" style="left: ${x}%; width: calc(${width}% - ${i < arr.length - 1 ? gap : 0}px); background-color: ${s.color}; border-radius: ${borderRadius}"></div>`
		})
		.join("")

	return html(
		"div",
		{ class: cx("relative rounded-full bg-muted", className), style: `height: ${height}px` },
		bars,
	)
}
