/**
 * Tooltip Primitive
 * 
 * Simple tooltip with positioning support.
 * Note: Interactive tooltips require JS event binding.
 */
import { cx, html, uid } from "./html"

export type TooltipSide = "top" | "right" | "bottom" | "left"

export interface TooltipProps {
	readonly content: string
	readonly side?: TooltipSide
	readonly class?: string
	readonly id?: string
}

const sideClasses: Record<TooltipSide, string> = {
	top: "bottom-full left-1/2 -translate-x-1/2 mb-2",
	bottom: "top-full left-1/2 -translate-x-1/2 mt-2",
	left: "right-full top-1/2 -translate-y-1/2 mr-2",
	right: "left-full top-1/2 -translate-y-1/2 ml-2",
}

const arrowClasses: Record<TooltipSide, string> = {
	top: "top-full left-1/2 -translate-x-1/2 border-t-popover border-l-transparent border-r-transparent border-b-transparent",
	bottom: "bottom-full left-1/2 -translate-x-1/2 border-b-popover border-l-transparent border-r-transparent border-t-transparent",
	left: "left-full top-1/2 -translate-y-1/2 border-l-popover border-t-transparent border-b-transparent border-r-transparent",
	right: "right-full top-1/2 -translate-y-1/2 border-r-popover border-t-transparent border-b-transparent border-l-transparent",
}

/** Tooltip content (the floating panel) */
export const TooltipContent = (props: TooltipProps): string => {
	const {
		content,
		side = "top",
		class: className,
		id,
	} = props

	return html(
		"div",
		{
			role: "tooltip",
			id,
			class: cx(
				"absolute z-tooltip",
				"px-3 py-1.5 text-xs text-popover-foreground",
				"bg-popover border border-border rounded-md shadow-md",
				"animate-in fade-in-0 zoom-in-95",
				sideClasses[side],
				className,
			),
		},
		content,
		// Arrow
		html("div", {
			class: cx(
				"absolute border-4",
				arrowClasses[side],
			),
		}),
	)
}

/** Tooltip wrapper (trigger + content) */
export const Tooltip = (
	trigger: string,
	content: string,
	props?: Omit<TooltipProps, "content">,
): string => {
	const tooltipId = props?.id ?? uid("tooltip")

	return html(
		"div",
		{
			class: "relative inline-flex group",
			"data-tooltip-trigger": tooltipId,
		},
		trigger,
		html(
			"div",
			{
				class: "hidden group-hover:block",
			},
			TooltipContent({ ...props, content, id: tooltipId }),
		),
	)
}

/** Tooltip with keyboard support (requires JS binding) */
export const TooltipAccessible = (
	trigger: string,
	content: string,
	props?: Omit<TooltipProps, "content">,
): string => {
	const tooltipId = props?.id ?? uid("tooltip")

	return html(
		"div",
		{
			class: "relative inline-flex",
			"data-tooltip": tooltipId,
		},
		html(
			"span",
			{
				tabindex: 0,
				"aria-describedby": tooltipId,
				class: "cursor-default",
			},
			trigger,
		),
		html(
			"div",
			{
				id: tooltipId,
				role: "tooltip",
				class: cx(
					"absolute z-tooltip hidden",
					"px-3 py-1.5 text-xs text-popover-foreground",
					"bg-popover border border-border rounded-md shadow-md",
					sideClasses[props?.side ?? "top"],
					props?.class,
				),
			},
			content,
		),
	)
}
