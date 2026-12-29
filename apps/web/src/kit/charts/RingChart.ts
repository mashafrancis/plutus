import type { Html } from "effect/ui/html"
import { ChartTooltip, chartFigureAttrs } from "./ChartTooltip"
import { paletteColor, round } from "./geometry"

export interface RingItem {
	readonly key: string
	readonly label: string
	readonly value: number
	readonly max: number
	readonly color?: string
}

export interface RingChartOptions {
	readonly rings: ReadonlyArray<RingItem>
	readonly size?: number
	readonly thickness?: number
	readonly gap?: number
	readonly formatValue?: (value: number) => string
	readonly centerValue?: string
	readonly centerLabel?: string
	readonly label?: string
	/** Portion of the circle the rings cover, from 0 to 1. Dime's category ring uses 0.7. */
	readonly arc?: number
}

const OPEN_ARC_START = 135
const OPEN_ARC_SWEEP = 270

const describeArc = (cx: number, cy: number, radius: number, from: number, to: number): string => {
	const point = (degrees: number) => {
		const radians = ((degrees - 90) * Math.PI) / 180
		return `${round(cx + radius * Math.cos(radians))} ${round(cy + radius * Math.sin(radians))}`
	}
	const large = to - from > 180 ? 1 : 0
	return `M ${point(from)} A ${round(radius)} ${round(radius)} 0 ${large} 1 ${point(to)}`
}

export const RingChart = <M>(h: Html.H<M>, options: RingChartOptions) => {
	const size = options.size ?? 200
	const thickness = options.thickness ?? 10
	const gap = options.gap ?? 4
	const format = options.formatValue ?? ((value: number) => `${value.toFixed(0)}%`)
	const cx = size / 2
	const cy = size / 2
	const outer = size / 2 - thickness / 2 - 2

	const arc = Math.max(0.1, Math.min(1, options.arc ?? 1))
	const open = arc < 1
	const rings = options.rings.map((ring, index) => {
		const radius = outer - index * (thickness + gap)
		const circumference = 2 * Math.PI * Math.max(radius, 0) * arc
		const ratio = ring.max > 0 ? Math.max(0, Math.min(1, ring.value / ring.max)) : 0
		return {
			ring,
			radius,
			circumference,
			offset: circumference * (1 - ratio),
			color: ring.color ?? paletteColor(index + 1),
			percent: ratio * 100,
		}
	})

	if (open) {
		const sweep = 360 * arc
		const start = OPEN_ARC_START + (OPEN_ARC_SWEEP - sweep) / 2
		return h.div
			.attrs({
				class: "group/point relative mx-auto outline-none",
				style: `width: ${size}px; height: ${size}px`,
				role: "img",
				"aria-label": options.label ?? "Ring chart",
				tabindex: "0",
			})
			.children(
				h.svg
					.attrs({ viewBox: `0 0 ${size} ${size}`, width: String(size), height: String(size) })
					.children(
						...rings.flatMap((item) =>
							item.radius <= 0
								? []
								: [
										h.path.key(`${item.ring.key}-track`).attrs({
											d: describeArc(cx, cy, item.radius, start, start + sweep),
											fill: "none",
											stroke: "var(--muted)",
											"stroke-width": String(thickness),
											"stroke-linecap": "round",
										}),
										item.percent > 0
											? h.path.key(`${item.ring.key}-value`).attrs({
													d: describeArc(cx, cy, item.radius, start, start + Math.max(0.5, (sweep * item.percent) / 100)),
													fill: "none",
													stroke: item.color,
													"stroke-width": String(thickness),
													"stroke-linecap": "round",
												})
											: null,
									],
						),
						options.centerValue
							? h.svgText
									.attrs({
										x: String(cx),
										y: String(cy + (options.centerLabel ? -2 : 6)),
										"text-anchor": "middle",
										fill: "var(--foreground)",
										"font-size": "20",
										...chartFigureAttrs,
										"font-weight": "600",
									})
									.children(options.centerValue)
							: null,
						options.centerLabel
							? h.svgText
									.attrs({
										x: String(cx),
										y: String(cy + 18),
										"text-anchor": "middle",
										fill: "var(--muted-foreground)",
										"font-size": "11",
										...chartFigureAttrs,
									})
									.children(options.centerLabel)
							: null,
					),
				ChartTooltip(h, {
					rows: rings.map((item) => ({
						label: item.ring.label,
						value: format(item.percent),
						color: item.color,
					})),
					style: "left: 50%; top: 20%",
				}),
			)
	}

	return h.div
		.attrs({
			class: "group/point relative mx-auto outline-none",
			style: `width: ${size}px; height: ${size}px`,
			role: "img",
			"aria-label": options.label ?? "Ring chart",
			tabindex: "0",
		})
		.children(
			h.svg
				.attrs({ viewBox: `0 0 ${size} ${size}`, width: String(size), height: String(size) })
				.children(
					...rings.flatMap((item) =>
						item.radius <= 0
							? []
							: [
									h.circle.key(`${item.ring.key}-track`).attrs({
										cx: String(cx),
										cy: String(cy),
										r: String(round(item.radius)),
										fill: "none",
										stroke: "var(--muted)",
										"stroke-width": String(thickness),
									}),
									h.circle
										.key(`${item.ring.key}-value`)
										.attrs({
											cx: String(cx),
											cy: String(cy),
											r: String(round(item.radius)),
											fill: "none",
											stroke: item.color,
											"stroke-width": String(thickness),
											"stroke-linecap": "round",
											"stroke-dasharray": `${round(item.circumference)} ${round(item.circumference)}`,
											"stroke-dashoffset": String(round(item.offset)),
											transform: `rotate(-90 ${cx} ${cy})`,
											class: "transition-[stroke-dashoffset] duration-500",
										}),
								],
					),
					options.centerValue
						? h.svgText
								.attrs({
									x: String(cx),
									y: String(cy + (options.centerLabel ? -2 : 6)),
									"text-anchor": "middle",
									fill: "var(--foreground)",
									"font-size": "20",
									...chartFigureAttrs,
									"font-weight": "600",
								})
								.children(options.centerValue)
						: null,
					options.centerLabel
						? h.svgText
								.attrs({
									x: String(cx),
									y: String(cy + 18),
									"text-anchor": "middle",
									fill: "var(--muted-foreground)",
									"font-size": "11",
									...chartFigureAttrs,
								})
								.children(options.centerLabel)
						: null,
				),
			ChartTooltip(h, {
				rows: rings.map((item) => ({
					label: item.ring.label,
					value: format(item.percent),
					color: item.color,
				})),
				style: "left: 50%; top: 20%",
			}),
		)
}
