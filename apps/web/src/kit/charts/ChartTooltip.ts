import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { cn } from "../cn"

export interface TooltipRow {
	readonly label: string
	readonly value: string
	readonly color?: string
}

export interface ChartTooltipOptions {
	readonly title?: string
	readonly rows: ReadonlyArray<TooltipRow>
	readonly className?: string
	readonly style?: string
}

/** Bklit tooltip shell. Hidden until the hovered chart group reveals it. */
export const ChartTooltip = <M>(h: Html.H<M>, options: ChartTooltipOptions) =>
	h.div
		.attrs({
			class: cn(
				"pointer-events-none absolute z-10 hidden min-w-36 -translate-x-1/2 -translate-y-full overflow-hidden rounded-lg bg-chart-tooltip-background text-chart-tooltip-foreground text-sm shadow-md ring-1 ring-foreground/10 group-hover/point:block group-focus-within/point:block",
				options.className,
			),
			style: options.style,
			role: "tooltip",
		})
		.children(
			options.title
				? h.div
						.class(
							"border-b px-3.5 py-2.5 text-left font-medium text-chart-tooltip-foreground text-sm",
						)
						.children(options.title)
				: null,
			h.div
				.class("flex flex-col gap-1.5 px-3.5 py-3")
				.children(
					options.rows.map((row, index) =>
						h.div
							.key(String(index))
							.class("flex items-center justify-between gap-6")
							.children(
								h.div
									.class("flex items-center gap-2 text-chart-tooltip-muted")
									.children(
										row.color
											? h.span.attrs({
													class: "size-2 shrink-0 rounded-full",
													style: `background-color: ${row.color}`,
												})
											: null,
										row.label,
									),
								h.span.class("font-medium tabular-nums").children(row.value),
							),
					),
				),
		)

export const chartContainerClass = "relative w-full"

export type ChartContent<M> = View.Content<M>
