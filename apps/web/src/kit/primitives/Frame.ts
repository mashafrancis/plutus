/**
 * Frame Primitive
 * 
 * Card container following ReUI Pro's Frame pattern:
 * Frame > FrameHeader (FrameTitle + FrameDescription) > FramePanel > FrameFooter
 * 
 * Dense variant for compact layouts, default variant for standard spacing.
 */
import { cx, html, type HtmlAttr } from "./html"

export type FrameVariant = "default" | "elevated" | "outline"
export type FrameSpacing = "default" | "sm" | "lg" | "none"

export interface FrameProps {
	readonly variant?: FrameVariant
	readonly spacing?: FrameSpacing
	readonly dense?: boolean
	readonly class?: string
	readonly id?: string
	readonly role?: string
	readonly "aria-label"?: string
	readonly "aria-labelledby"?: string
}

const variantClasses: Record<FrameVariant, string> = {
	default: "bg-card border border-border shadow-frame",
	elevated: "bg-card border border-border shadow-md",
	outline: "bg-card border border-border",
}

const baseClasses = [
	"rounded-lg overflow-hidden",
	"flex flex-col",
].join(" ")

export const Frame = (props: FrameProps, ...children: (string | null | undefined)[]): string => {
	const {
		variant = "default",
		dense = false,
		class: className,
		...rest
	} = props

	const attrs: HtmlAttr = {
		class: cx(
			baseClasses,
			variantClasses[variant],
			dense && "dense",
			className,
		),
		...rest,
	}

	return html("div", attrs, ...children)
}

/** Frame Header - contains title, description, and actions */
export interface FrameHeaderProps {
	readonly class?: string
	readonly border?: boolean
}

export const FrameHeader = (
	props: FrameHeaderProps | null,
	...children: (string | null | undefined)[]
): string => {
	const { class: className, border = false } = props ?? {}
	
	return html(
		"div",
		{
			class: cx(
				"px-(--frame-panel-header-px) py-(--frame-panel-header-py)",
				"flex flex-col gap-px",
				border && "border-b border-border",
				className,
			),
			"data-slot": "header",
		},
		...children,
	)
}

/** Frame Title */
export interface FrameTitleProps {
	readonly class?: string
	readonly as?: "h1" | "h2" | "h3" | "h4" | "h5" | "h6" | "div"
}

export const FrameTitle = (props: FrameTitleProps | null, content: string): string => {
	const { class: className, as: Tag = "h3" } = props ?? {}
	
	return html(
		Tag,
		{
			class: cx(
				"text-sm font-semibold tracking-tight text-foreground",
				className,
			),
			"data-slot": "title",
		},
		content,
	)
}

/** Frame Description */
export interface FrameDescriptionProps {
	readonly class?: string
}

export const FrameDescription = (props: FrameDescriptionProps | null, content: string): string => {
	const { class: className } = props ?? {}
	
	return html(
		"p",
		{
			class: cx(
				"text-xs text-muted-foreground",
				className,
			),
			"data-slot": "description",
		},
		content,
	)
}

/** Frame Panel - main content area */
export interface FramePanelProps {
	readonly class?: string
	readonly noPadding?: boolean
}

export const FramePanel = (
	props: FramePanelProps | null,
	...children: (string | null | undefined)[]
): string => {
	const { class: className, noPadding = false } = props ?? {}
	
	return html(
		"div",
		{
			class: cx(
				!noPadding && "px-(--frame-panel-px) py-(--frame-panel-py)",
				"flex flex-col",
				className,
			),
			"data-slot": "panel",
		},
		...children,
	)
}

/** Frame Footer - actions or pagination */
export interface FrameFooterProps {
	readonly class?: string
	readonly border?: boolean
}

export const FrameFooter = (
	props: FrameFooterProps | null,
	...children: (string | null | undefined)[]
): string => {
	const { class: className, border = true } = props ?? {}
	
	return html(
		"div",
		{
			class: cx(
				"px-(--frame-panel-header-px) py-2.5",
				"flex items-center justify-between gap-3",
				border && "border-t border-border",
				className,
			),
			"data-slot": "footer",
		},
		...children,
	)
}

/** Convenience: Card (simpler Frame alias) */
export const Card = Frame

export const CardHeader = FrameHeader
export const CardTitle = FrameTitle
export const CardDescription = FrameDescription
export const CardContent = FramePanel
export const CardFooter = FrameFooter
