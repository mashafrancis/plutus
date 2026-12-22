/**
 * Chart Core Utilities
 * 
 * Shared utilities for bklit-style SVG charts using d3-scale, d3-shape, d3-array.
 * Following bklit design language for aesthetics, typography, and accessibility.
 */
import * as d3Scale from "d3-scale"
import * as d3Array from "d3-array"
import { html, svg, uid, formatNumber, formatCurrency, formatCompact } from "../primitives/html"

/** Chart margin type */
export interface ChartMargin {
	readonly top: number
	readonly right: number
	readonly bottom: number
	readonly left: number
}

/** Default chart margins */
export const DEFAULT_MARGIN: ChartMargin = {
	top: 20,
	right: 20,
	bottom: 30,
	left: 50,
}

/** Chart dimensions */
export interface ChartDimensions {
	readonly width: number
	readonly height: number
	readonly margin: ChartMargin
	readonly innerWidth: number
	readonly innerHeight: number
}

/** Calculate inner dimensions */
export const calcDimensions = (
	width: number,
	height: number,
	margin: Partial<ChartMargin> = {},
): ChartDimensions => {
	const m = { ...DEFAULT_MARGIN, ...margin }
	return {
		width,
		height,
		margin: m,
		innerWidth: width - m.left - m.right,
		innerHeight: height - m.top - m.bottom,
	}
}

/** Time accessor type */
export type TimeAccessor<T> = (d: T) => Date

/** Value accessor type */
export type ValueAccessor<T> = (d: T) => number

/** Category accessor type */
export type CategoryAccessor<T> = (d: T) => string

/** Create a linear scale */
export const createLinearScale = (
	domain: readonly [number, number],
	range: readonly [number, number],
	nice = true,
): d3Scale.ScaleLinear<number, number> => {
	const scale = d3Scale.scaleLinear().domain([...domain]).range([...range])
	if (nice) scale.nice()
	return scale
}

/** Create a time scale */
export const createTimeScale = (
	domain: readonly [Date, Date],
	range: readonly [number, number],
): d3Scale.ScaleTime<number, number> => {
	return d3Scale.scaleTime().domain([...domain]).range([...range])
}

/** Create a band scale */
export const createBandScale = (
	domain: readonly string[],
	range: readonly [number, number],
	padding = 0.2,
): d3Scale.ScaleBand<string> => {
	return d3Scale.scaleBand<string>()
		.domain([...domain])
		.range([...range])
		.padding(padding)
}

/** Get domain extent from data */
export const getExtent = <T>(
	data: readonly T[],
	accessor: ValueAccessor<T>,
	includeZero = true,
): [number, number] => {
	const extent = d3Array.extent(data, accessor) as [number, number]
	if (includeZero) {
		return [Math.min(0, extent[0]), Math.max(0, extent[1])]
	}
	return extent
}

/** Get time extent from data */
export const getTimeExtent = <T>(
	data: readonly T[],
	accessor: TimeAccessor<T>,
): [Date, Date] => {
	return d3Array.extent(data, accessor) as [Date, Date]
}

/** Format axis tick value */
export const formatAxisValue = (
	value: number,
	format?: "number" | "currency" | "compact" | "percent",
): string => {
	switch (format) {
		case "currency":
			return formatCurrency(value)
		case "compact":
			return formatCompact(value)
		case "percent":
			return `${(value * 100).toFixed(0)}%`
		default:
			return formatNumber(value)
	}
}

/** Generate Y axis ticks */
export const generateYTicks = (
	scale: d3Scale.ScaleLinear<number, number>,
	count = 5,
): number[] => {
	return scale.ticks(count)
}

/** Generate X axis ticks for time */
export const generateTimeTicks = (
	scale: d3Scale.ScaleTime<number, number>,
	count = 6,
): Date[] => {
	return scale.ticks(count)
}

/** Format date for axis */
export const formatAxisDate = (date: Date): string => {
	const month = date.toLocaleDateString("en-US", { month: "short" })
	const day = date.getDate()
	return `${month} ${day}`
}

/** Chart colors from CSS variables */
export const CHART_COLORS = {
	primary: "var(--color-chart-1)",
	secondary: "var(--color-chart-2)",
	tertiary: "var(--color-chart-3)",
	quaternary: "var(--color-chart-4)",
	quinary: "var(--color-chart-5)",
	positive: "var(--color-chart-positive)",
	negative: "var(--color-chart-negative)",
	grid: "var(--color-chart-grid)",
	foreground: "var(--color-chart-foreground)",
	foregroundMuted: "var(--color-chart-foreground-muted)",
	line: "var(--color-chart-line-primary)",
}

/** Create SVG gradient definition */
/** Gradient stop definition */
export interface GradientStop {
	readonly offset: number
	readonly color: string
	readonly opacity?: number
}

export const createGradient = (
	id: string,
	colors: readonly GradientStop[],
	direction: "vertical" | "horizontal" = "vertical",
): string => {
	const x2 = direction === "horizontal" ? "100%" : "0%"
	const y2 = direction === "vertical" ? "100%" : "0%"

	const stops = colors
		.map(
			(c) =>
				`<stop offset="${c.offset}%" stop-color="${c.color}" stop-opacity="${c.opacity ?? 1}" />`,
		)
		.join("")

	return `<linearGradient id="${id}" x1="0%" y1="0%" x2="${x2}" y2="${y2}">${stops}</linearGradient>`
}

/** Create SVG pattern definition */
export const createPattern = (
	id: string,
	type: "diagonal" | "horizontal" | "vertical" | "dots" | "grid",
	color: string,
	scale = 1,
): string => {
	const size = 6 * scale

	const patterns: Record<string, string> = {
		diagonal: `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">
			<path d="M ${size} 0 L 0 ${size}" stroke="${color}" stroke-width="1" fill="none"/>
		</pattern>`,
		horizontal: `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">
			<path d="M 0 ${size / 2} L ${size} ${size / 2}" stroke="${color}" stroke-width="1" fill="none"/>
		</pattern>`,
		vertical: `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">
			<path d="M ${size / 2} 0 L ${size / 2} ${size}" stroke="${color}" stroke-width="1" fill="none"/>
		</pattern>`,
		dots: `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">
			<circle cx="${size / 2}" cy="${size / 2}" r="1" fill="${color}"/>
		</pattern>`,
		grid: `<pattern id="${id}" width="${size}" height="${size}" patternUnits="userSpaceOnUse">
			<path d="M ${size} 0 L 0 0 0 ${size}" stroke="${color}" stroke-width="0.5" fill="none"/>
		</pattern>`,
	}

	return patterns[type] ?? patterns.diagonal
}

/** Render Y axis */
export const renderYAxis = (
	scale: d3Scale.ScaleLinear<number, number>,
	dims: ChartDimensions,
	format?: "number" | "currency" | "compact" | "percent",
	tickCount = 5,
): string => {
	const ticks = generateYTicks(scale, tickCount)

	const ticksHtml = ticks
		.map((tick) => {
			const y = scale(tick)
			return `<g transform="translate(0, ${y})">
				<line x1="${-6}" x2="${dims.innerWidth}" stroke="var(--color-chart-grid)" stroke-dasharray="4,4" />
				<text x="${-10}" dy="0.32em" text-anchor="end" fill="var(--color-chart-foreground-muted)" font-size="11" class="tabular-nums">${formatAxisValue(tick, format)}</text>
			</g>`
		})
		.join("")

	return `<g class="y-axis">${ticksHtml}</g>`
}

/** Render X axis for time */
export const renderTimeXAxis = (
	scale: d3Scale.ScaleTime<number, number>,
	dims: ChartDimensions,
	tickCount = 6,
): string => {
	const ticks = generateTimeTicks(scale, tickCount)

	const ticksHtml = ticks
		.map((tick) => {
			const x = scale(tick)
			return `<g transform="translate(${x}, ${dims.innerHeight})">
				<text y="20" text-anchor="middle" fill="var(--color-chart-foreground-muted)" font-size="11">${formatAxisDate(tick)}</text>
			</g>`
		})
		.join("")

	return `<g class="x-axis">${ticksHtml}</g>`
}

/** Render X axis for categories */
export const renderCategoryXAxis = (
	scale: d3Scale.ScaleBand<string>,
	dims: ChartDimensions,
): string => {
	const domain = scale.domain()

	const ticksHtml = domain
		.map((category) => {
			const x = (scale(category) ?? 0) + scale.bandwidth() / 2
			return `<g transform="translate(${x}, ${dims.innerHeight})">
				<text y="20" text-anchor="middle" fill="var(--color-chart-foreground-muted)" font-size="11">${category}</text>
			</g>`
		})
		.join("")

	return `<g class="x-axis">${ticksHtml}</g>`
}

/** Render chart grid */
export const renderGrid = (
	scale: d3Scale.ScaleLinear<number, number>,
	dims: ChartDimensions,
	tickCount = 5,
	fadeEdges = true,
): string => {
	const ticks = generateYTicks(scale, tickCount)
	const gridId = uid("grid-fade")

	const fadeGradient = fadeEdges
		? `<defs>
			<linearGradient id="${gridId}" x1="0%" y1="0%" x2="100%" y2="0%">
				<stop offset="0%" stop-color="var(--color-chart-grid)" stop-opacity="0"/>
				<stop offset="10%" stop-color="var(--color-chart-grid)" stop-opacity="1"/>
				<stop offset="90%" stop-color="var(--color-chart-grid)" stop-opacity="1"/>
				<stop offset="100%" stop-color="var(--color-chart-grid)" stop-opacity="0"/>
			</linearGradient>
		</defs>`
		: ""

	const linesHtml = ticks
		.map((tick) => {
			const y = scale(tick)
			return `<line x1="0" y1="${y}" x2="${dims.innerWidth}" y2="${y}" stroke="${fadeEdges ? `url(#${gridId})` : "var(--color-chart-grid)"}" stroke-dasharray="4,4" />`
		})
		.join("")

	return `<g class="grid">${fadeGradient}${linesHtml}</g>`
}

/** Create tooltip content */
export interface TooltipData {
	readonly label: string
	readonly value: string | number
	readonly color?: string
}

export const createTooltipContent = (
	title: string,
	items: readonly TooltipData[],
): string => {
	const itemsHtml = items
		.map(
			(item) => `
			<div class="flex items-center justify-between gap-4">
				<div class="flex items-center gap-2">
					${item.color ? `<span class="size-2 rounded-full" style="background-color: ${item.color}"></span>` : ""}
					<span class="text-muted-foreground">${item.label}</span>
				</div>
				<span class="font-medium tabular-nums">${typeof item.value === "number" ? formatNumber(item.value) : item.value}</span>
			</div>
		`,
		)
		.join("")

	return `
		<div class="bg-popover border border-border rounded-lg p-3 shadow-md text-sm">
			<div class="font-medium mb-2">${title}</div>
			<div class="space-y-1">${itemsHtml}</div>
		</div>
	`
}

/** Chart wrapper */
export const chartWrapper = (
	dims: ChartDimensions,
	content: string,
	defs?: string,
	className?: string,
): string => {
	return svg(
		{
			viewBox: `0 0 ${dims.width} ${dims.height}`,
			class: className ?? "w-full h-auto",
			role: "img",
			"aria-label": "Chart",
		},
		defs ? `<defs>${defs}</defs>` : "",
		`<g transform="translate(${dims.margin.left}, ${dims.margin.top})">${content}</g>`,
	)
}
