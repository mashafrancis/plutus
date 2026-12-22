/**
 * Button Primitive
 * 
 * Variants: default, outline, secondary, ghost, destructive
 * Sizes: sm, default, lg, icon, icon-sm, icon-xs
 */
import { cx, html, type HtmlAttr } from "./html"

export type ButtonVariant = "default" | "outline" | "secondary" | "ghost" | "destructive"
export type ButtonSize = "sm" | "default" | "lg" | "icon" | "icon-sm" | "icon-xs"

export interface ButtonProps {
	readonly variant?: ButtonVariant
	readonly size?: ButtonSize
	readonly disabled?: boolean
	readonly type?: "button" | "submit" | "reset"
	readonly class?: string
	readonly id?: string
	readonly "aria-label"?: string
	readonly "aria-pressed"?: boolean | "mixed"
	readonly "aria-expanded"?: boolean
	readonly "data-slot"?: string
	readonly [key: `data-${string}`]: string | number | boolean | undefined
}

const variantClasses: Record<ButtonVariant, string> = {
	default: "bg-primary text-primary-foreground hover:bg-primary/90 shadow-sm",
	outline: "border border-input bg-background hover:bg-accent hover:text-accent-foreground shadow-sm",
	secondary: "bg-secondary text-secondary-foreground hover:bg-secondary/80 shadow-sm",
	ghost: "hover:bg-accent hover:text-accent-foreground",
	destructive: "bg-destructive text-destructive-foreground hover:bg-destructive/90 shadow-sm",
}

const sizeClasses: Record<ButtonSize, string> = {
	sm: "h-8 px-3 text-sm rounded-md gap-1.5",
	default: "h-9 px-4 text-sm rounded-md gap-2",
	lg: "h-10 px-6 text-base rounded-lg gap-2",
	icon: "size-9 rounded-md",
	"icon-sm": "size-8 rounded-md",
	"icon-xs": "size-7 rounded-md",
}

const baseClasses = [
	"inline-flex items-center justify-center",
	"font-medium whitespace-nowrap",
	"transition-colors duration-150",
	"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
	"disabled:pointer-events-none disabled:opacity-50",
	"[&_svg]:shrink-0",
].join(" ")

export const Button = (props: ButtonProps, content: string): string => {
	const {
		variant = "default",
		size = "default",
		disabled = false,
		type = "button",
		class: className,
		...rest
	} = props

	const attrs: HtmlAttr & { type: string; disabled?: boolean } = {
		class: cx(
			baseClasses,
			variantClasses[variant],
			sizeClasses[size],
			className,
		),
		type,
		disabled: disabled || undefined,
		...rest,
	}

	return html("button", attrs, content)
}

/** Button with icon only */
export const IconButton = (
	props: Omit<ButtonProps, "size"> & { size?: "icon" | "icon-sm" | "icon-xs" },
	icon: string,
): string => Button({ ...props, size: props.size ?? "icon" }, icon)
