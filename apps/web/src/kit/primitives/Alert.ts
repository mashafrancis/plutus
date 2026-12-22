/**
 * Alert Primitive
 * 
 * Contextual feedback with semantic variants.
 */
import { cx, html, type HtmlAttr } from "./html"

export type AlertVariant = "default" | "success" | "warning" | "destructive" | "info"

export interface AlertProps {
	readonly variant?: AlertVariant
	readonly class?: string
	readonly id?: string
	readonly role?: "alert" | "status"
}

const variantClasses: Record<AlertVariant, string> = {
	default: "bg-background text-foreground border-border",
	success: "bg-success-light text-success-light-foreground border-success/30 [&>svg]:text-success",
	warning: "bg-warning-light text-warning-light-foreground border-warning/30 [&>svg]:text-warning",
	destructive: "bg-destructive-light text-destructive-light-foreground border-destructive/30 [&>svg]:text-destructive",
	info: "bg-info-light text-info-light-foreground border-info/30 [&>svg]:text-info",
}

const baseClasses = [
	"relative w-full rounded-lg border p-4",
	"[&>svg]:absolute [&>svg]:left-4 [&>svg]:top-4 [&>svg]:size-4",
	"[&>svg+div]:translate-y-[-3px]",
	"[&:has(svg)]:pl-11",
].join(" ")

export const Alert = (
	props: AlertProps,
	...children: (string | null | undefined)[]
): string => {
	const {
		variant = "default",
		class: className,
		role = "alert",
		...rest
	} = props

	return html(
		"div",
		{
			role,
			class: cx(baseClasses, variantClasses[variant], className),
			...rest,
		} as HtmlAttr,
		...children,
	)
}

/** Alert Title */
export const AlertTitle = (props: { class?: string } | null, content: string): string =>
	html(
		"h5",
		{
			class: cx(
				"mb-1 font-medium leading-none tracking-tight",
				props?.class,
			),
		},
		content,
	)

/** Alert Description */
export const AlertDescription = (props: { class?: string } | null, content: string): string =>
	html(
		"div",
		{
			class: cx(
				"text-sm [&_p]:leading-relaxed",
				props?.class,
			),
		},
		content,
	)

/** Alert Actions */
export const AlertActions = (
	props: { class?: string } | null,
	...children: (string | null | undefined)[]
): string =>
	html(
		"div",
		{
			class: cx(
				"mt-3 flex items-center gap-2",
				props?.class,
			),
		},
		...children,
	)

/** Common alert icons */
export const AlertIcons = {
	success: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/></svg>`,
	warning: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
	destructive: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>`,
	info: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
}
