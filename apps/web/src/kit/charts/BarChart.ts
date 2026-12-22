/**
 * BarChart Component
 * 
 * Grouped/stacked/horizontal bars for Income vs Expense, Category/Channel spend.
 * Following bklit design language.
 */
import { uid } from "../primitives/html"
import {
	calcDimensions,
	createBandScale,
	createLinearScale,
	renderYAxis,
	renderCategoryXAxis,
	renderGrid,
	createPattern,
	chartWrapper,
	CHART_COLORS,
	type ChartMargin,
} from "./core"

/** Bar chart data point */
export interface BarDataPoint {
	readonly category: string
	readonly value: number
	readonly color?: string
}

/** Bar chart series */
export interface BarSeries {
	readonly id: string
	readonly label: string
	readonly color: string
	readonly pattern?: "diagonal" | "horizontal" | "vertical" | "dots"
}

/** Bar chart props */
export interface BarChartProps<T = BarDataPoint> {
	readonly data: readonly T[]
	readonly categoryAccessor?: (d: T) => string
	readonly valueAccessor?: (d: T) => number
	readonly colorAccessor?: (d: T) => string | undefined
	readonly series?: readonly BarSeries[]
	readonly seriesValueAccessor?: (d: T, seriesId: string) => number
	readonly width?: number
	readonly height?: number
	readonly margin?: Partial<ChartMargin>
	readonly orientation?: "vertical" | "horizontal"
	readonly stacked?: boolean
	readonly showGrid?: boolean
	readonly barRadius?: number
	readonly barGap?: number
	readonly groupGap?: number
	readonly valueFormat?: "number" | "currency" | "compact" | "percent"
	readonly class?: string
	readonly id?: string
}

export const BarChart = <T extends BarDataPoint = BarDataPoint>(
	props: BarChartProps<T>,
): string => {
	const {
		data,
		categoryAccessor = (d: T) => d.category,
		valueAccessor = (d: T) => d.value,
		colorAccessor = (d: T) => d.color,
		series,
		seriesValueAccessor,
		width = 400,
		height = 200,
		margin,
		orientation = "vertical",
		stacked = false,
		showGrid = true,
		barRadius = 4,
		barGap = 0.2,
		groupGap = 0.1,
		valueFormat = "compact",
		class: className,
		id: providedId,
	} = props

	if (data.length === 0) {
		return chartWrapper(
			calcDimensions(width, height, margin),
			`<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="var(--color-muted-foreground)">No data</text>`,
		)
	}

	const chartId = providedId ?? uid("bar-chart")
	const dims = calcDimensions(width, height, margin)
	const isHorizontal = orientation === "horizontal"
	const hasSeries = series && series.length > 0 && seriesValueAccessor

	// Get categories
	const categories = data.map(categoryAccessor)

	// Calculate max value
	let maxValue = 0
	for (const d of data) {
		if (hasSeries && series && seriesValueAccessor) {
			if (stacked) {
				maxValue = Math.max(maxValue, series.reduce((sum, s) => sum + seriesValueAccessor(d, s.id), 0))
			} else {
				for (const s of series) {
					maxValue = Math.max(maxValue, seriesValueAccessor(d, s.id))
				}
			}
		} else {
			maxValue = Math.max(maxValue, valueAccessor(d))
		}
	}

	// Create scales
	const categoryScale = createBandScale(
		categories,
		isHorizontal ? [0, dims.innerHeight] : [0, dims.innerWidth],
		barGap,
	)

	const valueScale = createLinearScale(
		[0, maxValue],
		isHorizontal ? [0, dims.innerWidth] : [dims.innerHeight, 0],
	)

	// Create defs (patterns for series)
	let defs = ""
	if (hasSeries && series) {
		for (const s of series) {
			if (s.pattern) {
				defs += createPattern(`${chartId}-pattern-${s.id}`, s.pattern, s.color)
			}
		}
	}

	// Generate bars
	let bars = ""
	const bandWidth = categoryScale.bandwidth()

	if (hasSeries && series && seriesValueAccessor) {
		const seriesCount = series.length
		const barWidth = stacked ? bandWidth : (bandWidth - groupGap * (seriesCount - 1)) / seriesCount

		for (let i = 0; i < data.length; i++) {
			const d = data[i]
			const category = categoryAccessor(d)
			const categoryPos = categoryScale(category) ?? 0

			if (stacked) {
				// Stacked bars
				let currentBase = 0
				for (const s of series) {
					const value = seriesValueAccessor(d, s.id)
					const barHeight = isHorizontal
						? valueScale(value)
						: dims.innerHeight - valueScale(value + currentBase) - (dims.innerHeight - valueScale(currentBase))

					const fill = s.pattern ? `url(#${chartId}-pattern-${s.id})` : s.color

					if (isHorizontal) {
						bars += `<rect x="${valueScale(currentBase)}" y="${categoryPos}" width="${barHeight}" height="${bandWidth}" rx="${barRadius}" fill="${fill}" />`
					} else {
						bars += `<rect x="${categoryPos}" y="${valueScale(value + currentBase)}" width="${bandWidth}" height="${Math.abs(barHeight)}" rx="${barRadius}" fill="${fill}" />`
					}

					currentBase += value
				}
			} else {
				// Grouped bars
				for (let j = 0; j < series.length; j++) {
					const s = series[j]
					const value = seriesValueAccessor(d, s.id)
					const offset = j * (barWidth + groupGap)
					const fill = s.pattern ? `url(#${chartId}-pattern-${s.id})` : s.color

					if (isHorizontal) {
						const barLength = valueScale(value)
						bars += `<rect x="0" y="${categoryPos + offset}" width="${barLength}" height="${barWidth}" rx="${barRadius}" fill="${fill}" />`
					} else {
						const barHeight = dims.innerHeight - valueScale(value)
						bars += `<rect x="${categoryPos + offset}" y="${valueScale(value)}" width="${barWidth}" height="${barHeight}" rx="${barRadius}" fill="${fill}" />`
					}
				}
			}
		}
	} else {
		// Simple single-series bars
		for (const d of data) {
			const category = categoryAccessor(d)
			const value = valueAccessor(d)
			const categoryPos = categoryScale(category) ?? 0
			const fill = colorAccessor(d) ?? CHART_COLORS.primary

			if (isHorizontal) {
				const barLength = valueScale(value)
				bars += `<rect x="0" y="${categoryPos}" width="${barLength}" height="${bandWidth}" rx="${barRadius}" fill="${fill}" />`
			} else {
				const barHeight = dims.innerHeight - valueScale(value)
				bars += `<rect x="${categoryPos}" y="${valueScale(value)}" width="${bandWidth}" height="${barHeight}" rx="${barRadius}" fill="${fill}" />`
			}
		}
	}

	// Render axes and grid
	const grid = showGrid && !isHorizontal ? renderGrid(valueScale, dims) : ""
	const yAxis = isHorizontal ? "" : renderYAxis(valueScale, dims, valueFormat)
	const xAxis = isHorizontal ? "" : renderCategoryXAxis(categoryScale, dims)

	// For horizontal, render category labels on the left
	const horizontalLabels = isHorizontal
		? categories
				.map((cat) => {
					const y = (categoryScale(cat) ?? 0) + bandWidth / 2
					return `<text x="-10" y="${y}" text-anchor="end" dominant-baseline="middle" fill="var(--color-chart-foreground-muted)" font-size="11">${cat}</text>`
				})
				.join("")
		: ""

	const content = [grid, yAxis, xAxis, horizontalLabels, bars].join("")

	return chartWrapper(dims, content, defs, className)
}

/** Waterfall chart helper */
export interface WaterfallDataPoint {
	readonly category: string
	readonly value: number
	readonly type: "positive" | "negative" | "total"
}

export const waterfallData = (
	data: readonly { category: string; value: number }[],
): WaterfallDataPoint[] => {
	let runningTotal = 0
	const result: WaterfallDataPoint[] = []

	for (const d of data) {
		runningTotal += d.value
		result.push({
			category: d.category,
			value: d.value,
			type: d.value >= 0 ? "positive" : "negative",
		})
	}

	result.push({
		category: "Total",
		value: runningTotal,
		type: "total",
	})

	return result
}

/** Comparison bar chart (two values per category) */
export interface ComparisonBarChartProps<T> {
	readonly data: readonly T[]
	readonly categoryAccessor: (d: T) => string
	readonly value1Accessor: (d: T) => number
	readonly value2Accessor: (d: T) => number
	readonly value1Label?: string
	readonly value2Label?: string
	readonly value1Color?: string
	readonly value2Color?: string
	readonly width?: number
	readonly height?: number
	readonly margin?: Partial<ChartMargin>
	readonly valueFormat?: "number" | "currency" | "compact" | "percent"
	readonly class?: string
}

export const ComparisonBarChart = <T>(props: ComparisonBarChartProps<T>): string => {
	const {
		data,
		categoryAccessor,
		value1Accessor,
		value2Accessor,
		value1Color = CHART_COLORS.primary,
		value2Color = CHART_COLORS.secondary,
		...rest
	} = props

	const series: BarSeries[] = [
		{ id: "value1", label: props.value1Label ?? "Value 1", color: value1Color },
		{ id: "value2", label: props.value2Label ?? "Value 2", color: value2Color },
	]

	return BarChart({
		data: data as unknown as BarDataPoint[],
		categoryAccessor: categoryAccessor as (d: BarDataPoint) => string,
		series,
		seriesValueAccessor: (d, id) => {
			const item = d as unknown as T
			return id === "value1" ? value1Accessor(item) : value2Accessor(item)
		},
		...rest,
	})
}
