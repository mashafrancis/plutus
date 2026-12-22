/**
 * Separator Primitive
 * 
 * Visual divider between content sections.
 */
import { cx, html } from "./html"

export interface SeparatorProps {
	readonly orientation?: "horizontal" | "vertical"
	readonly decorative?: boolean
	readonly class?: string
}

export const Separator = (props?: SeparatorProps): string => {
	const {
		orientation = "horizontal",
		decorative = true,
		class: className,
	} = props ?? {}

	const isHorizontal = orientation === "horizontal"

	return html("div", {
		role: decorative ? "none" : "separator",
		"aria-orientation": decorative ? undefined : orientation,
		class: cx(
			"shrink-0 bg-border",
			isHorizontal ? "h-px w-full" : "h-full w-px",
			className,
		),
	})
}

/** Dot separator (small circular divider) */
export const DotSeparator = (props?: { class?: string }): string =>
	html("span", {
		class: cx(
			"size-1 rounded-full bg-muted-foreground/40",
			props?.class,
		),
		"aria-hidden": true,
	})
