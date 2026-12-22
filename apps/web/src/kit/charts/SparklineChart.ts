/**
 * SparklineChart Component
 * 
 * Compact bar/line sparkline for KPI tiles.
 * Following bklit design language for inline metrics.
 */
import * as d3Shape from "d3-shape"
import { uid, svg } from "../primitives/html"
import {
	createLinearScale,
	CHART_COLORS,
} from "./core"

/** Sparkline variant */
export type SparklineVariant = "line" | "bar" | "area"

/** Sparkline props */
export interface SparklineChartProps {
	readonly data: readonly number[]
	readonly variant?: SparklineVariant
	readonly width?: number
	readonly height?: number
	readonly color?: string
	readonly highlightLast?: boolean
	readonly showMarker?: boolean
	readonly barGap?: number
	readonly class?: string
}

export const SparklineChart = (props: SparklineChartProps): string => {
	const {
		data,
		variant = "line",
		width = 100,
		height = 32,
		color = CHART_COLORS.primary,
		highlightLast = true,
		showMarker = true,
		barGap = 1,
		class: className,
	} = props

	if (data.length === 0) {
		return svg({ width, height, class: className })
	}

	const chartId = uid("sparkline")
	const padding = { x: 2, y: 2 }
	const innerWidth = width - padding.x * 2
	const innerHeight = height - padding.y * 2

	const minValue = Math.min(...data)
	const maxValue = Math.max(...data)
	const range = maxValue - minValue || 1

	const yScale = createLinearScale([minValue, maxValue], [innerHeight, 0], false)

	let content = ""

	if (variant === "bar") {
		// Bar sparkline
		const barWidth = (innerWidth - barGap * (data.length - 1)) / data.length

		content = data
			.map((value, i) => {
				const x = padding.x + i * (barWidth + barGap)
				const barHeight = ((value - minValue) / range) * innerHeight
				const y = padding.y + innerHeight - barHeight
				const isLast = highlightLast && i === data.length - 1

				return `<rect x="${x}" y="${y}" width="${barWidth}" height="${Math.max(2, barHeight)}" rx="1" fill="${isLast ? color : `${color}30`}" />`
			})
			.join("")
	} else {
		// Line or area sparkline
		const points = data.map((value, i) => ({
			x: padding.x + (i / (data.length - 1)) * innerWidth,
			y: padding.y + yScale(value),
		}))

		const lineGenerator = d3Shape
			.line<{ x: number; y: number }>()
			.x((d) => d.x)
			.y((d) => d.y)
			.curve(d3Shape.curveMonotoneX)

		const linePath = lineGenerator(points) ?? ""

		if (variant === "area") {
			// Area sparkline
			const areaGenerator = d3Shape
				.area<{ x: number; y: number }>()
				.x((d) => d.x)
				.y0(height - padding.y)
				.y1((d) => d.y)
				.curve(d3Shape.curveMonotoneX)

			const areaPath = areaGenerator(points) ?? ""
			const gradientId = `${chartId}-grad`

			content = `
				<defs>
					<linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">
						<stop offset="0%" stop-color="${color}" stop-opacity="0.3" />
						<stop offset="100%" stop-color="${color}" stop-opacity="0.05" />
					</linearGradient>
				</defs>
				<path d="${areaPath}" fill="url(#${gradientId})" />
				<path d="${linePath}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />
			`
		} else {
			// Line sparkline
			content = `<path d="${linePath}" fill="none" stroke="${color}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" />`
		}

		// End marker
		if (showMarker && points.length > 0) {
			const lastPoint = points[points.length - 1]
			content += `<circle cx="${lastPoint.x}" cy="${lastPoint.y}" r="2.5" fill="${color}" />`
		}
	}

	return svg(
		{
			width,
			height,
			viewBox: `0 0 ${width} ${height}`,
			class: className,
			"aria-hidden": true,
		},
		content,
	)
}

/** Mini trend indicator (up/down arrow with value) */
export interface TrendIndicatorProps {
	readonly value: number
	readonly format?: "percent" | "number"
	readonly size?: "sm" | "default"
	readonly class?: string
}

export const TrendIndicator = (props: TrendIndicatorProps): string => {
	const {
		value,
		format = "percent",
		size = "default",
		class: className,
	} = props

	const isPositive = value >= 0
	const color = isPositive ? CHART_COLORS.positive : CHART_COLORS.negative
	const arrow = isPositive ? "↑" : "↓"
	const formatted = format === "percent"
		? `${Math.abs(value).toFixed(1)}%`
		: Math.abs(value).toLocaleString()

	const sizeClass = size === "sm" ? "text-xs" : "text-sm"

	return `<span class="${sizeClass} font-medium tabular-nums ${className ?? ""}" style="color: ${color}">${arrow} ${formatted}</span>`
}

/** CSS-only bar sparkline (for simpler use cases) */
export interface CssSparklineProps {
	readonly data: readonly number[]
	readonly height?: number
	readonly color?: string
	readonly highlightLast?: boolean
	readonly class?: string
}

export const CssSparkline = (props: CssSparklineProps): string => {
	const {
		data,
		height = 40,
		color = "var(--color-primary)",
		highlightLast = true,
		class: className,
	} = props

	if (data.length === 0) return ""

	const max = Math.max(...data)
	const min = Math.min(...data)
	const range = max - min || 1

	const bars = data
		.map((value, i) => {
			const pct = Math.max(16, ((value - min) / range) * 100)
			const isLast = highlightLast && i === data.length - 1
			return `<div class="w-1 rounded-full" style="height: ${pct}%; background-color: ${isLast ? color : `color-mix(in oklch, ${color} 30%, transparent)`}"></div>`
		})
		.join("")

	return `<div class="flex items-end gap-0.5 ${className ?? ""}" style="height: ${height}px">${bars}</div>`
}
