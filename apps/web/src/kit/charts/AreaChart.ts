/**
 * AreaChart Component
 * 
 * Smooth gradient area chart with optional comparison/plan line.
 * Following bklit design language for Net Worth, Cash Flow, Revenue vs Plan.
 */
import * as d3Shape from "d3-shape"
import { uid } from "../primitives/html"
import {
	calcDimensions,
	createTimeScale,
	createLinearScale,
	getExtent,
	getTimeExtent,
	renderYAxis,
	renderTimeXAxis,
	renderGrid,
	createGradient,
	chartWrapper,
	CHART_COLORS,
	type ChartMargin,
	type TimeAccessor,
	type ValueAccessor,
} from "./core"

/** Area chart data point */
export interface AreaDataPoint {
	readonly date: Date
	readonly value: number
	readonly comparison?: number
}

/** Area chart props */
export interface AreaChartProps<T = AreaDataPoint> {
	readonly data: readonly T[]
	readonly xAccessor?: TimeAccessor<T>
	readonly yAccessor?: ValueAccessor<T>
	readonly comparisonAccessor?: ValueAccessor<T>
	readonly width?: number
	readonly height?: number
	readonly margin?: Partial<ChartMargin>
	readonly color?: string
	readonly comparisonColor?: string
	readonly showGrid?: boolean
	readonly showComparison?: boolean
	readonly showDashedComparison?: boolean
	readonly gradientOpacity?: readonly [number, number]
	readonly curve?: "natural" | "monotone" | "linear" | "step"
	readonly valueFormat?: "number" | "currency" | "compact" | "percent"
	readonly class?: string
	readonly id?: string
}

const curveTypes: Record<string, d3Shape.CurveFactory> = {
	natural: d3Shape.curveNatural,
	monotone: d3Shape.curveMonotoneX,
	linear: d3Shape.curveLinear,
	step: d3Shape.curveStep,
}

export const AreaChart = <T extends AreaDataPoint = AreaDataPoint>(
	props: AreaChartProps<T>,
): string => {
	const {
		data,
		xAccessor = (d: T) => d.date,
		yAccessor = (d: T) => d.value,
		comparisonAccessor = (d: T) => d.comparison ?? 0,
		width = 400,
		height = 200,
		margin,
		color = CHART_COLORS.primary,
		comparisonColor = CHART_COLORS.foregroundMuted,
		showGrid = true,
		showComparison = false,
		showDashedComparison = true,
		gradientOpacity = [0.4, 0.05],
		curve = "monotone",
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

	const chartId = providedId ?? uid("area-chart")
	const dims = calcDimensions(width, height, margin)
	const curveType = curveTypes[curve] ?? d3Shape.curveMonotoneX

	// Calculate scales
	const xExtent = getTimeExtent(data, xAccessor)
	const yValues = showComparison
		? [...data.map(yAccessor), ...data.map(comparisonAccessor)]
		: data.map(yAccessor)
	const _yExtent = getExtent({ map: () => yValues } as never, (v: number) => v, true)

	const xScale = createTimeScale(xExtent, [0, dims.innerWidth])
	const yScale = createLinearScale([Math.min(...yValues), Math.max(...yValues)], [dims.innerHeight, 0])

	// Create gradient
	const gradientId = `${chartId}-gradient`
	const gradient = createGradient(gradientId, [
		{ offset: 0, color, opacity: gradientOpacity[0] },
		{ offset: 100, color, opacity: gradientOpacity[1] },
	])

	// Create area generator
	const areaGenerator = d3Shape
		.area<T>()
		.x((d) => xScale(xAccessor(d)))
		.y0(dims.innerHeight)
		.y1((d) => yScale(yAccessor(d)))
		.curve(curveType)

	// Create line generator
	const lineGenerator = d3Shape
		.line<T>()
		.x((d) => xScale(xAccessor(d)))
		.y((d) => yScale(yAccessor(d)))
		.curve(curveType)

	// Create comparison line generator
	const comparisonLineGenerator = d3Shape
		.line<T>()
		.x((d) => xScale(xAccessor(d)))
		.y((d) => yScale(comparisonAccessor(d)))
		.curve(curveType)

	const areaPath = areaGenerator(data as T[]) ?? ""
	const linePath = lineGenerator(data as T[]) ?? ""
	const comparisonPath = showComparison ? (comparisonLineGenerator(data as T[]) ?? "") : ""

	// Render chart elements
	const grid = showGrid ? renderGrid(yScale, dims) : ""
	const yAxis = renderYAxis(yScale, dims, valueFormat)
	const xAxis = renderTimeXAxis(xScale, dims)

	const areaEl = `<path d="${areaPath}" fill="url(#${gradientId})" />`
	const lineEl = `<path d="${linePath}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />`
	
	const comparisonEl = showComparison
		? `<path d="${comparisonPath}" fill="none" stroke="${comparisonColor}" stroke-width="2" ${showDashedComparison ? 'stroke-dasharray="4 4"' : ""} stroke-linecap="round" stroke-linejoin="round" />`
		: ""

	// End marker
	const lastPoint = data[data.length - 1]
	const endMarker = lastPoint
		? `<circle cx="${xScale(xAccessor(lastPoint))}" cy="${yScale(yAccessor(lastPoint))}" r="4" fill="${color}" stroke="var(--color-background)" stroke-width="2" />`
		: ""

	const content = [
		grid,
		yAxis,
		xAxis,
		areaEl,
		lineEl,
		comparisonEl,
		endMarker,
	].join("")

	return chartWrapper(dims, content, gradient, className)
}

/** Multi-series area chart */
export interface MultiAreaSeries {
	readonly id: string
	readonly label: string
	readonly color: string
}

export interface MultiAreaChartProps<T> {
	readonly data: readonly T[]
	readonly series: readonly MultiAreaSeries[]
	readonly xAccessor: TimeAccessor<T>
	readonly yAccessor: (d: T, seriesId: string) => number
	readonly width?: number
	readonly height?: number
	readonly margin?: Partial<ChartMargin>
	readonly stacked?: boolean
	readonly showGrid?: boolean
	readonly valueFormat?: "number" | "currency" | "compact" | "percent"
	readonly class?: string
}

export const MultiAreaChart = <T>(props: MultiAreaChartProps<T>): string => {
	const {
		data,
		series,
		xAccessor,
		yAccessor,
		width = 400,
		height = 200,
		margin,
		stacked = false,
		showGrid = true,
		valueFormat = "compact",
		class: className,
	} = props

	if (data.length === 0 || series.length === 0) {
		return chartWrapper(
			calcDimensions(width, height, margin),
			`<text x="${width / 2}" y="${height / 2}" text-anchor="middle" fill="var(--color-muted-foreground)">No data</text>`,
		)
	}

	const chartId = uid("multi-area")
	const dims = calcDimensions(width, height, margin)

	// Calculate scales
	const xExtent = getTimeExtent(data, xAccessor)
	const xScale = createTimeScale(xExtent, [0, dims.innerWidth])

	// Get Y extent across all series
	let maxY = 0
	for (const d of data) {
		if (stacked) {
			maxY = Math.max(maxY, series.reduce((sum, s) => sum + yAccessor(d, s.id), 0))
		} else {
			for (const s of series) {
				maxY = Math.max(maxY, yAccessor(d, s.id))
			}
		}
	}
	const yScale = createLinearScale([0, maxY], [dims.innerHeight, 0])

	// Create gradients and areas
	const gradients = series
		.map(
			(s) =>
				createGradient(`${chartId}-grad-${s.id}`, [
					{ offset: 0, color: s.color, opacity: 0.4 },
					{ offset: 100, color: s.color, opacity: 0.05 },
				]),
		)
		.join("")

	const areas = series
		.map((s, index) => {
			const areaGenerator = d3Shape
				.area<T>()
				.x((d) => xScale(xAccessor(d)))
				.y0((d) => {
					if (!stacked || index === 0) return dims.innerHeight
					// Stack: start from previous series
					let baseline = 0
					for (let i = 0; i < index; i++) {
						baseline += yAccessor(d, series[i].id)
					}
					return yScale(baseline)
				})
				.y1((d) => {
					let value = yAccessor(d, s.id)
					if (stacked && index > 0) {
						for (let i = 0; i < index; i++) {
							value += yAccessor(d, series[i].id)
						}
					}
					return yScale(value)
				})
				.curve(d3Shape.curveMonotoneX)

			const lineGenerator = d3Shape
				.line<T>()
				.x((d) => xScale(xAccessor(d)))
				.y((d) => {
					let value = yAccessor(d, s.id)
					if (stacked && index > 0) {
						for (let i = 0; i < index; i++) {
							value += yAccessor(d, series[i].id)
						}
					}
					return yScale(value)
				})
				.curve(d3Shape.curveMonotoneX)

			const areaPath = areaGenerator(data as T[]) ?? ""
			const linePath = lineGenerator(data as T[]) ?? ""

			return `
				<path d="${areaPath}" fill="url(#${chartId}-grad-${s.id})" />
				<path d="${linePath}" fill="none" stroke="${s.color}" stroke-width="2" />
			`
		})
		.join("")

	const grid = showGrid ? renderGrid(yScale, dims) : ""
	const yAxis = renderYAxis(yScale, dims, valueFormat)
	const xAxis = renderTimeXAxis(xScale, dims)

	const content = [grid, yAxis, xAxis, areas].join("")

	return chartWrapper(dims, content, gradients, className)
}
