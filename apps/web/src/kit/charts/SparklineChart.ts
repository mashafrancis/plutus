import type { Html } from "effect/ui/html"
import { ChartTooltip } from "./ChartTooltip"
import { extent, monotonePath, round, type Point } from "./geometry"

export interface SparklineOptions {
	readonly id: string
	readonly values: ReadonlyArray<number>
	readonly labels?: ReadonlyArray<string>
	readonly color?: string
	readonly width?: number
	readonly height?: number
	readonly variant?: "line" | "bar"
	readonly formatValue?: (value: number) => string
	readonly label?: string
}

export const SparklineChart = <M>(h: Html.H<M>, options: SparklineOptions) => {
	const width = options.width ?? 120
	const height = options.height ?? 36
	const color = options.color ?? "var(--chart-2)"
	const format = options.formatValue ?? ((value: number) => String(value))
	const values = options.values.map((value) => (Number.isFinite(value) ? value : 0))
	const padding = 3
	const range = extent(values)
	const min = options.variant === "bar" ? Math.min(0, range.min) : range.min
	const max = range.max
	const xAt = (index: number) =>
		values.length <= 1 ? width / 2 : padding + (index / (values.length - 1)) * (width - padding * 2)
	const yAt = (value: number) =>
		padding + (height - padding * 2) - ((value - min) / (max - min || 1)) * (height - padding * 2)
	const points: Point[] = values.map((value, index) => ({ x: xAt(index), y: yAt(value) }))
	const line = monotonePath(points)
	const first = points[0]
	const last = points[points.length - 1]
	const gradientId = `${options.id}-sparkline`
	const barWidth = values.length === 0 ? 0 : Math.max(1, (width - padding * 2) / values.length - 2)
	const baseline = yAt(Math.max(min, 0))

	return h.div
		.attrs({
			class: "relative inline-block",
			style: `width: ${width}px; height: ${height}px`,
			role: "img",
			"aria-label": options.label ?? "Sparkline",
		})
		.children(
			h.svg
				.attrs({
					viewBox: `0 0 ${width} ${height}`,
					width: String(width),
					height: String(height),
					class: "overflow-visible",
				})
				.children(
					h.defs.children(
						h.linearGradient
							.attrs({ id: gradientId, x1: "0", y1: "0", x2: "0", y2: "1" })
							.children(
								h.stop.attrs({ offset: "0%", "stop-color": color, "stop-opacity": "0.3" }),
								h.stop.attrs({ offset: "100%", "stop-color": color, "stop-opacity": "0" }),
							),
					),
					options.variant === "bar"
						? values.map((value, index) => {
								const top = Math.min(yAt(value), baseline)
								const barHeight = Math.max(1, Math.abs(baseline - yAt(value)))
								return h.rect.key(String(index)).attrs({
									x: String(round(padding + index * ((width - padding * 2) / Math.max(1, values.length)) + 1)),
									y: String(round(top)),
									width: String(round(barWidth)),
									height: String(round(barHeight)),
									rx: "1",
									fill: color,
									"fill-opacity": index === values.length - 1 ? "1" : "0.3",
								})
							})
						: [
								first && last && points.length > 1
									? h.path.attrs({
											d: `${line} L${round(last.x)},${height - padding} L${round(first.x)},${height - padding} Z`,
											fill: `url(#${gradientId})`,
										})
									: null,
								first && points.length === 1
									? h.circle.attrs({
											cx: String(round(first.x)),
											cy: String(round(first.y)),
											r: "2",
											fill: color,
										})
									: null,
								points.length > 1
									? h.path.attrs({
											d: line,
											fill: "none",
											stroke: color,
											"stroke-width": "1.5",
											"stroke-linecap": "round",
											"stroke-linejoin": "round",
										})
									: null,
							],
				),
			...values.map((value, index) =>
				h.div
					.key(`hover-${index}`)
					.attrs({
						class: "group/point absolute inset-y-0 outline-none",
						style: `left: ${round((index / Math.max(1, values.length)) * 100)}%; width: ${round(100 / Math.max(1, values.length))}%`,
						tabindex: "0",
					})
					.children(
						ChartTooltip(h, {
							title: options.labels?.[index],
							rows: [{ label: "Value", value: format(value), color }],
							style: "left: 50%; top: 0",
						}),
					),
			),
		)
}
