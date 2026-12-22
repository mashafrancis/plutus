import type { Html } from "effect/ui/html"
import { cn } from "../cn"

export const Skeleton = <M>(h: Html.H<M>, className?: string) =>
	h.div.attrs({
		class: cn("animate-pulse rounded-md bg-muted", className),
		"data-slot": "skeleton",
		"aria-hidden": "true",
	})

export const Separator = <M>(
	h: Html.H<M>,
	options: { readonly orientation?: "horizontal" | "vertical"; readonly className?: string } = {},
) =>
	h.div.attrs({
		class: cn(
			"shrink-0 bg-border",
			(options.orientation ?? "horizontal") === "horizontal" ? "h-px w-full" : "h-full w-px",
			options.className,
		),
		"data-slot": "separator",
		"data-orientation": options.orientation ?? "horizontal",
		role: "separator",
	})

export const Progress = <M>(h: Html.H<M>, options: { readonly value: number; readonly className?: string }) => {
	const value = Math.max(0, Math.min(100, Number.isFinite(options.value) ? options.value : 0))
	return h.div
		.attrs({
			class: cn("relative flex h-1 w-full items-center overflow-x-hidden rounded-full bg-muted", options.className),
			role: "progressbar",
			"aria-valuemin": "0",
			"aria-valuemax": "100",
			"aria-valuenow": String(Math.round(value)),
			"data-slot": "progress-track",
		})
		.children(
			h.div.attrs({
				class: "h-full bg-primary transition-all",
				style: `width: ${value}%`,
				"data-slot": "progress-indicator",
			}),
		)
}
