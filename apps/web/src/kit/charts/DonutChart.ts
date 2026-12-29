import type { Html } from "effect/ui/html"
import { ChartTooltip, chartFigureAttrs, chartContainerClass } from "./ChartTooltip"
import { arcPath, paletteColor, polar, round } from "./geometry"

export interface DonutSlice {
	readonly key: string
	readonly label: string
	readonly value: number
	readonly color?: string
}

export interface DonutChartOptions {
	readonly slices: ReadonlyArray<DonutSlice>
	readonly size?: number
	readonly innerRadius?: number
	readonly outerRadius?: number
	readonly paddingAngle?: number
	readonly formatValue?: (value: number) => string
	readonly centerLabel?: string
	readonly centerValue?: string
	readonly label?: string
}

export const DonutChart = <M>(h: Html.H<M>, options: DonutChartOptions) => {
	const size = options.size ?? 200
	const outer = options.outerRadius ?? 80
	const inner = options.innerRadius ?? 60
	const format = options.formatValue ?? ((value: number) => String(value))
	const slices = options.slices.filter((slice) => Number.isFinite(slice.value) && slice.value > 0)
	const total = slices.reduce((sum, slice) => sum + slice.value, 0)
	const cx = size / 2
	const cy = size / 2
	const padding = ((options.paddingAngle ?? 2) * Math.PI) / 180
	let angle = -Math.PI / 2

	const arcs = slices.map((slice, index) => {
		const sweep = total === 0 ? 0 : (slice.value / total) * Math.PI * 2
		const gap = slices.length > 1 ? Math.min(padding, sweep / 2) : 0
		const start = angle + gap / 2
		const end = angle + sweep - gap / 2
		const middle = angle + sweep / 2
		angle += sweep
		return {
			slice,
			index,
			color: slice.color ?? paletteColor(index),
			path: arcPath(cx, cy, outer, inner, start, Math.max(start, end)),
			anchor: polar(cx, cy, (outer + inner) / 2, middle),
			percent: total === 0 ? 0 : (slice.value / total) * 100,
		}
	})

	return h.div
		.attrs({
			class: `${chartContainerClass} mx-auto`,
			style: `width: ${size}px; height: ${size}px`,
			role: "img",
			"aria-label": options.label ?? "Donut chart",
		})
		.children(
			h.svg
				.attrs({ viewBox: `0 0 ${size} ${size}`, width: String(size), height: String(size) })
				.children(
					slices.length === 0
						? h.circle.attrs({
								cx: String(cx),
								cy: String(cy),
								r: String((outer + inner) / 2),
								fill: "none",
								stroke: "var(--muted)",
								"stroke-width": String(outer - inner),
							})
						: null,
					...arcs.map((arc) =>
						h.path.key(arc.slice.key).attrs({
							d: arc.path,
							fill: arc.color,
							class: "transition-opacity hover:opacity-80",
						}),
					),
					options.centerValue
						? h.svgText
								.attrs({
									x: String(cx),
									y: String(cy + (options.centerLabel ? -2 : 5)),
									"text-anchor": "middle",
									fill: "var(--foreground)",
									"font-size": "16",
									...chartFigureAttrs,
									"font-weight": "600",
								})
								.children(options.centerValue)
						: null,
					options.centerLabel
						? h.svgText
								.attrs({
									x: String(cx),
									y: String(cy + 16),
									"text-anchor": "middle",
									fill: "var(--muted-foreground)",
									"font-size": "11",
									...chartFigureAttrs,
								})
								.children(options.centerLabel)
						: null,
				),
			...arcs.map((arc) =>
				h.div
					.key(`hover-${arc.slice.key}`)
					.attrs({
						class: "group/point absolute size-6 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none",
						style: `left: ${round(arc.anchor.x)}px; top: ${round(arc.anchor.y)}px`,
						tabindex: "0",
						"aria-label": `${arc.slice.label}: ${format(arc.slice.value)}`,
					})
					.children(
						ChartTooltip(h, {
							title: arc.slice.label,
							rows: [
								{ label: "Amount", value: format(arc.slice.value), color: arc.color },
								{ label: "Share", value: `${arc.percent.toFixed(1)}%` },
							],
							style: "left: 50%; top: 0",
						}),
					),
			),
		)
}
