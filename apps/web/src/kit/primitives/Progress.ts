/**
 * Progress Primitive
 * 
 * Progress bars and indicators for loading states and goal tracking.
 */
import { cx, html } from "./html"

export type ProgressVariant = "default" | "success" | "warning" | "destructive" | "primary"

export interface ProgressProps {
	readonly value: number
	readonly max?: number
	readonly variant?: ProgressVariant
	readonly size?: "sm" | "default" | "lg"
	readonly showValue?: boolean
	readonly class?: string
	readonly "aria-label"?: string
}

const variantClasses: Record<ProgressVariant, string> = {
	default: "bg-primary",
	success: "bg-success",
	warning: "bg-warning",
	destructive: "bg-destructive",
	primary: "bg-primary",
}

const sizeClasses: Record<"sm" | "default" | "lg", string> = {
	sm: "h-1.5",
	default: "h-2",
	lg: "h-3",
}

export const Progress = (props: ProgressProps): string => {
	const {
		value,
		max = 100,
		variant = "default",
		size = "default",
		showValue = false,
		class: className,
		"aria-label": ariaLabel,
	} = props

	const percent = Math.min(100, Math.max(0, (value / max) * 100))

	const progressBar = html(
		"div",
		{
			role: "progressbar",
			class: cx(
				"relative w-full overflow-hidden rounded-full bg-muted",
				sizeClasses[size],
				className,
			),
			"aria-valuenow": Math.round(percent),
			"aria-valuemin": 0,
			"aria-valuemax": 100,
			"aria-label": ariaLabel,
		},
		html("div", {
			class: cx(
				"h-full transition-all duration-300",
				variantClasses[variant],
			),
			style: `width: ${percent}%`,
		}),
	)

	if (!showValue) return progressBar

	return html(
		"div",
		{ class: "flex items-center gap-2" },
		progressBar,
		html(
			"span",
			{ class: "text-sm text-muted-foreground tabular-nums" },
			`${Math.round(percent)}%`,
		),
	)
}

/** Hatched/patterned progress bar (for goals/budgets) */
export interface HatchedProgressProps extends ProgressProps {
	readonly hatchColor?: string
}

export const HatchedProgress = (props: HatchedProgressProps): string => {
	const {
		value,
		max = 100,
		variant = "default",
		size = "default",
		class: className,
		"aria-label": ariaLabel,
	} = props

	const percent = Math.min(100, Math.max(0, (value / max) * 100))

	return html(
		"div",
		{
			role: "progressbar",
			class: cx(
				"relative w-full overflow-hidden rounded-full",
				sizeClasses[size],
				className,
			),
			"aria-valuenow": Math.round(percent),
			"aria-valuemin": 0,
			"aria-valuemax": 100,
			"aria-label": ariaLabel,
		},
		// Hatched track
		html("div", {
			class: "absolute inset-0 bg-muted",
			style: `background-image: repeating-linear-gradient(
				135deg,
				transparent,
				transparent 2px,
				var(--color-border) 2px,
				var(--color-border) 4px
			)`,
		}),
		// Progress fill
		html("div", {
			class: cx(
				"relative h-full rounded-full transition-all duration-300",
				variantClasses[variant],
			),
			style: `width: ${percent}%`,
		}),
	)
}

/** Circular progress indicator */
export interface CircularProgressProps {
	readonly value: number
	readonly max?: number
	readonly size?: number
	readonly strokeWidth?: number
	readonly variant?: ProgressVariant
	readonly showValue?: boolean
	readonly class?: string
}

export const CircularProgress = (props: CircularProgressProps): string => {
	const {
		value,
		max = 100,
		size = 40,
		strokeWidth = 4,
		variant = "default",
		showValue = false,
		class: className,
	} = props

	const percent = Math.min(100, Math.max(0, (value / max) * 100))
	const radius = (size - strokeWidth) / 2
	const circumference = radius * 2 * Math.PI
	const strokeDashoffset = circumference - (percent / 100) * circumference

	const variantStroke: Record<ProgressVariant, string> = {
		default: "var(--color-primary)",
		success: "var(--color-success)",
		warning: "var(--color-warning)",
		destructive: "var(--color-destructive)",
		primary: "var(--color-primary)",
	}

	return html(
		"div",
		{
			class: cx("relative inline-flex items-center justify-center", className),
			role: "progressbar",
			"aria-valuenow": Math.round(percent),
			"aria-valuemin": 0,
			"aria-valuemax": 100,
		},
		html(
			"svg",
			{
				width: size,
				height: size,
				viewBox: `0 0 ${size} ${size}`,
				class: "-rotate-90",
			} as never,
			// Background circle
			`<circle
				cx="${size / 2}"
				cy="${size / 2}"
				r="${radius}"
				fill="none"
				stroke="var(--color-muted)"
				stroke-width="${strokeWidth}"
			/>`,
			// Progress circle
			`<circle
				cx="${size / 2}"
				cy="${size / 2}"
				r="${radius}"
				fill="none"
				stroke="${variantStroke[variant]}"
				stroke-width="${strokeWidth}"
				stroke-linecap="round"
				stroke-dasharray="${circumference}"
				stroke-dashoffset="${strokeDashoffset}"
				style="transition: stroke-dashoffset 0.3s ease"
			/>`,
		),
		showValue
			? html(
					"span",
					{
						class: "absolute text-xs font-medium tabular-nums",
					},
					`${Math.round(percent)}%`,
				)
			: "",
	)
}
