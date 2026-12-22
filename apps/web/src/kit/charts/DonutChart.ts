/**
 * DonutChart Component
 * 
 * Allocation ring with center metric and interactive legend.
 * Following bklit design language for asset allocation, spending breakdown.
 */
import * as d3Shape from "d3-shape"
import { uid, svg, html, formatNumber, formatCurrency, cx } from "../primitives/html"
import { CHART_COLORS } from "./core"

/** Donut segment */
export interface DonutSegment {
	readonly id: string
	readonly label: string
	readonly value: number
	readonly color?: string
}

/** Donut chart props */
export interface DonutChartProps {
	readonly data: readonly DonutSegment[]
	readonly size?: number
	readonly innerRadius?: number
	readonly outerRadius?: number
	readonly padAngle?: number
	readonly cornerRadius?: number
	readonly showLabels?: boolean
	readonly showLegend?: boolean
	readonly legendPosition?: "right" | "bottom"
	readonly centerValue?: string | number
	readonly centerLabel?: string
	readonly valueFormat?: "number" | "currency" | "percent"
	readonly class?: string
	readonly id?: string
}

/** Default colors for segments */
const DEFAULT_COLORS = [
	CHART_COLORS.primary,
	CHART_COLORS.secondary,
	CHART_COLORS.tertiary,
	CHART_COLORS.quaternary,
	CHART_COLORS.quinary,
]

export const DonutChart = (props: DonutChartProps): string => {
	const {
		data,
		size = 200,
		innerRadius: innerRadiusProp,
		outerRadius: outerRadiusProp,
		padAngle = 0.02,
		cornerRadius = 4,
		showLabels = false,
		showLegend = true,
		legendPosition = "right",
		centerValue,
		centerLabel,
		valueFormat = "number",
		class: className,
		id: providedId,
	} = props

	if (data.length === 0) {
		return svg(
			{ width: size, height: size, viewBox: `0 0 ${size} ${size}` },
			`<text x="${size / 2}" y="${size / 2}" text-anchor="middle" fill="var(--color-muted-foreground)">No data</text>`,
		)
	}

	const chartId = providedId ?? uid("donut")
	const outerRadius = outerRadiusProp ?? size / 2 - 10
	const innerRadius = innerRadiusProp ?? outerRadius * 0.6

	// Calculate total
	const total = data.reduce((sum, d) => sum + d.value, 0)

	// Create pie generator
	const pieGenerator = d3Shape
		.pie<DonutSegment>()
		.value((d) => d.value)
		.padAngle(padAngle)
		.sort(null)

	// Create arc generator
	const arcGenerator = d3Shape
		.arc<d3Shape.PieArcDatum<DonutSegment>>()
		.innerRadius(innerRadius)
		.outerRadius(outerRadius)
		.cornerRadius(cornerRadius)

	// Generate arcs
	const arcs = pieGenerator(data as DonutSegment[])

	// Render segments
	const segments = arcs
		.map((arc, i) => {
			const color = arc.data.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length]
			const path = arcGenerator(arc) ?? ""

			return `<path d="${path}" fill="${color}" class="transition-opacity hover:opacity-80" data-segment="${arc.data.id}" />`
		})
		.join("")

	// Center text
	const centerText = centerValue !== undefined
		? `
			<text x="0" y="${centerLabel ? "-8" : "0"}" text-anchor="middle" dominant-baseline="middle" fill="var(--color-foreground)" font-size="24" font-weight="600" class="tabular-nums">
				${typeof centerValue === "number" ? formatValue(centerValue, valueFormat) : centerValue}
			</text>
			${centerLabel ? `<text x="0" y="12" text-anchor="middle" fill="var(--color-muted-foreground)" font-size="12">${centerLabel}</text>` : ""}
		`
		: ""

	// Labels
	const labels = showLabels
		? arcs
				.map((arc) => {
					const [x, y] = arcGenerator.centroid(arc)
					const pct = ((arc.data.value / total) * 100).toFixed(0)
					return `<text x="${x}" y="${y}" text-anchor="middle" dominant-baseline="middle" fill="white" font-size="11" font-weight="500">${pct}%</text>`
				})
				.join("")
		: ""

	const svgContent = svg(
		{
			width: size,
			height: size,
			viewBox: `${-size / 2} ${-size / 2} ${size} ${size}`,
			class: "shrink-0",
			role: "img",
			"aria-label": "Donut chart",
		},
		segments,
		labels,
		centerText,
	)

	// Legend
	if (!showLegend) {
		return html("div", { class: className }, svgContent)
	}

	const legendItems = data
		.map((d, i) => {
			const color = d.color ?? DEFAULT_COLORS[i % DEFAULT_COLORS.length]
			const pct = ((d.value / total) * 100).toFixed(1)

			return `
				<div class="flex items-center justify-between gap-4 text-sm" data-legend="${d.id}">
					<div class="flex items-center gap-2">
						<span class="size-2.5 rounded-full shrink-0" style="background-color: ${color}"></span>
						<span class="text-muted-foreground">${d.label}</span>
					</div>
					<div class="flex items-center gap-2 tabular-nums">
						<span class="font-medium">${formatValue(d.value, valueFormat)}</span>
						<span class="text-muted-foreground text-xs">${pct}%</span>
					</div>
				</div>
			`
		})
		.join("")

	const legend = html(
		"div",
		{ class: "flex flex-col gap-2 min-w-[140px]" },
		legendItems,
	)

	const layoutClass = legendPosition === "bottom"
		? "flex-col items-center gap-4"
		: "flex-row items-start gap-6"

	return html(
		"div",
		{ class: cx("flex", layoutClass, className), id: chartId },
		svgContent,
		legend,
	)
}

const formatValue = (value: number, format: string): string => {
	switch (format) {
		case "currency":
			return formatCurrency(value)
		case "percent":
			return `${(value * 100).toFixed(1)}%`
		default:
			return formatNumber(value)
	}
}

/** Ring chart (single-value donut) */
export interface RingChartProps {
	readonly value: number
	readonly max?: number
	readonly size?: number
	readonly strokeWidth?: number
	readonly color?: string
	readonly trackColor?: string
	readonly showValue?: boolean
	readonly valueLabel?: string
	readonly class?: string
}

export const RingChart = (props: RingChartProps): string => {
	const {
		value,
		max = 100,
		size = 120,
		strokeWidth = 12,
		color = CHART_COLORS.primary,
		trackColor = "var(--color-muted)",
		showValue = true,
		valueLabel,
		class: className,
	} = props

	const percent = Math.min(100, Math.max(0, (value / max) * 100))
	const radius = (size - strokeWidth) / 2
	const circumference = radius * 2 * Math.PI
	const strokeDashoffset = circumference - (percent / 100) * circumference

	return svg(
		{
			width: size,
			height: size,
			viewBox: `0 0 ${size} ${size}`,
			class: className,
			role: "img",
			"aria-label": `${percent.toFixed(0)}%`,
		},
		// Track
		`<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="${trackColor}" stroke-width="${strokeWidth}" />`,
		// Progress
		`<circle cx="${size / 2}" cy="${size / 2}" r="${radius}" fill="none" stroke="${color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-dasharray="${circumference}" stroke-dashoffset="${strokeDashoffset}" transform="rotate(-90 ${size / 2} ${size / 2})" style="transition: stroke-dashoffset 0.3s ease" />`,
		// Center text
		showValue
			? `
				<text x="${size / 2}" y="${size / 2 - (valueLabel ? 6 : 0)}" text-anchor="middle" dominant-baseline="middle" fill="var(--color-foreground)" font-size="${size / 5}" font-weight="600" class="tabular-nums">${percent.toFixed(0)}%</text>
				${valueLabel ? `<text x="${size / 2}" y="${size / 2 + 10}" text-anchor="middle" fill="var(--color-muted-foreground)" font-size="${size / 10}">${valueLabel}</text>` : ""}
			`
			: "",
	)
}

/** Multi-ring chart (nested rings) */
export interface MultiRingData {
	readonly id: string
	readonly label: string
	readonly value: number
	readonly max: number
	readonly color: string
}

export interface MultiRingChartProps {
	readonly data: readonly MultiRingData[]
	readonly size?: number
	readonly strokeWidth?: number
	readonly gap?: number
	readonly showLegend?: boolean
	readonly class?: string
}

export const MultiRingChart = (props: MultiRingChartProps): string => {
	const {
		data,
		size = 160,
		strokeWidth = 10,
		gap = 4,
		showLegend = true,
		class: className,
	} = props

	const center = size / 2
	const rings = data.map((d, i) => {
		const radius = center - strokeWidth / 2 - i * (strokeWidth + gap)
		const percent = Math.min(100, Math.max(0, (d.value / d.max) * 100))
		const circumference = radius * 2 * Math.PI
		const strokeDashoffset = circumference - (percent / 100) * circumference

		return `
			<circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="var(--color-muted)" stroke-width="${strokeWidth}" />
			<circle cx="${center}" cy="${center}" r="${radius}" fill="none" stroke="${d.color}" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-dasharray="${circumference}" stroke-dashoffset="${strokeDashoffset}" transform="rotate(-90 ${center} ${center})" />
		`
	}).join("")

	const svgContent = svg(
		{
			width: size,
			height: size,
			viewBox: `0 0 ${size} ${size}`,
			class: "shrink-0",
		},
		rings,
	)

	if (!showLegend) {
		return html("div", { class: className }, svgContent)
	}

	const legend = data
		.map((d) => {
			const pct = ((d.value / d.max) * 100).toFixed(0)
			return `
				<div class="flex items-center justify-between gap-3 text-sm">
					<div class="flex items-center gap-2">
						<span class="size-2.5 rounded-full" style="background-color: ${d.color}"></span>
						<span class="text-muted-foreground">${d.label}</span>
					</div>
					<span class="font-medium tabular-nums">${pct}%</span>
				</div>
			`
		})
		.join("")

	return html(
		"div",
		{ class: cx("flex items-center gap-6", className) },
		svgContent,
		html("div", { class: "flex flex-col gap-2" }, legend),
	)
}
