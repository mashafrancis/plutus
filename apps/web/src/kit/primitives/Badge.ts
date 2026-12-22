/**
 * Badge Primitive
 * 
 * Light-tone semantic variants following ReUI Pro pattern.
 * Variants: default, success, warning, destructive, info, primary, outline
 */
import { cx, html, type HtmlAttr } from "./html"

export type BadgeVariant = 
	| "default"
	| "success" | "success-light"
	| "warning" | "warning-light"
	| "destructive" | "destructive-light"
	| "info" | "info-light"
	| "primary" | "primary-light"
	| "outline"

export interface BadgeProps {
	readonly variant?: BadgeVariant
	readonly size?: "sm" | "default"
	readonly dot?: boolean
	readonly class?: string
	readonly id?: string
}

const variantClasses: Record<BadgeVariant, string> = {
	// Solid variants
	default: "bg-muted text-muted-foreground",
	success: "bg-success text-success-foreground",
	warning: "bg-warning text-warning-foreground",
	destructive: "bg-destructive text-destructive-foreground",
	info: "bg-info text-info-foreground",
	primary: "bg-primary text-primary-foreground",
	outline: "border border-border bg-background text-foreground",
	
	// Light variants (subtle backgrounds)
	"success-light": "bg-success-light text-success-light-foreground",
	"warning-light": "bg-warning-light text-warning-light-foreground",
	"destructive-light": "bg-destructive-light text-destructive-light-foreground",
	"info-light": "bg-info-light text-info-light-foreground",
	"primary-light": "bg-primary/10 text-primary",
}

const sizeClasses: Record<"sm" | "default", string> = {
	sm: "h-5 px-1.5 text-[10px]",
	default: "h-6 px-2 text-xs",
}

const baseClasses = [
	"inline-flex items-center justify-center gap-1",
	"rounded-md font-medium whitespace-nowrap",
	"transition-colors",
].join(" ")

export const Badge = (props: BadgeProps, content: string): string => {
	const {
		variant = "default",
		size = "default",
		dot = false,
		class: className,
		...rest
	} = props

	const dotHtml = dot
		? `<span class="size-1.5 rounded-full ${getDotColor(variant)}"></span>`
		: ""

	const attrs: HtmlAttr = {
		class: cx(
			baseClasses,
			variantClasses[variant],
			sizeClasses[size],
			className,
		),
		...rest,
	}

	return html("span", attrs, dotHtml, content)
}

/** Get dot color class based on variant */
const getDotColor = (variant: BadgeVariant): string => {
	switch (variant) {
		case "success":
		case "success-light":
			return "bg-success"
		case "warning":
		case "warning-light":
			return "bg-warning"
		case "destructive":
		case "destructive-light":
			return "bg-destructive"
		case "info":
		case "info-light":
			return "bg-info"
		case "primary":
		case "primary-light":
			return "bg-primary"
		default:
			return "bg-muted-foreground"
	}
}

/** Status badge with dot indicator */
export const StatusBadge = (
	variant: BadgeVariant,
	label: string,
	props?: Omit<BadgeProps, "variant" | "dot">,
): string => Badge({ ...props, variant, dot: true }, label)

/** Count badge (small, for tabs, etc.) */
export const CountBadge = (count: number, props?: Omit<BadgeProps, "size">): string =>
	Badge(
		{
			...props,
			size: "sm",
			class: cx("min-w-5 bg-muted text-muted-foreground rounded-md px-1.5", props?.class),
		},
		String(count),
	)

/** Delta badge with up/down arrow */
export const DeltaBadge = (
	value: number,
	options?: { format?: "percent" | "number"; class?: string },
): string => {
	const isPositive = value >= 0
	const variant = isPositive ? "success-light" : "destructive-light"
	const arrow = isPositive ? "↑" : "↓"
	const formatted = options?.format === "percent"
		? `${Math.abs(value).toFixed(1)}%`
		: Math.abs(value).toLocaleString()

	return Badge(
		{
			variant,
			size: "sm",
			class: cx("gap-0.5 tabular-nums", options?.class),
		},
		`<span class="text-[10px]">${arrow}</span>${formatted}`,
	)
}
