import type { Html } from "effect/ui/html"
import { cn } from "./cn"

export interface LogoOptions {
	readonly className?: string
	readonly bowlClassName?: string
	readonly label?: string
}

export const Logo = <M>(h: Html.H<M>, options: LogoOptions = {}) =>
	h.svg
		.attrs({
			xmlns: "http://www.w3.org/2000/svg",
			viewBox: "0 0 61 40",
			fill: "none",
			class: cn("h-6 w-auto shrink-0", options.className),
			"aria-hidden": options.label ? undefined : "true",
			"aria-label": options.label,
			role: options.label ? "img" : undefined,
		})
		.children(
			h.circle.attrs({ cx: "20", cy: "20", r: "20", fill: "#FFAC30" }),
			h.path.attrs({
				d: "M60.6453 20C60.6453 25.3043 58.5381 30.3914 54.7874 34.1421C51.0367 37.8929 45.9496 40 40.6453 40C35.3409 40 30.2539 37.8929 26.5031 34.1421C22.7524 30.3914 20.6453 25.3043 20.6453 20L40.6453 20H60.6453Z",
				fill: "currentColor",
				class: options.bowlClassName ?? "text-[#3A4276] dark:text-[#8F96D6]",
			}),
		)
