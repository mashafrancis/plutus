import type { Html } from "effect/ui/html"
import { cn } from "./cn"
import { iconPaths, type IconName } from "./icon-paths"

export type { IconName }

export interface IconOptions {
	readonly name: IconName
	readonly weight?: "regular" | "bold" | "fill"
	readonly className?: string
	readonly label?: string
}

export const Icon = <M>(h: Html.H<M>, options: IconOptions) => {
	const weight = options.weight ?? "regular"
	const paths = iconPaths[options.name][weight]
	return h.span
		.attrs({
			class: "contents",
			"aria-hidden": options.label ? undefined : "true",
		})
		.children(
			h.svg
		.attrs({
			xmlns: "http://www.w3.org/2000/svg",
			viewBox: "0 0 256 256",
			fill: "currentColor",
			class: cn("size-4 shrink-0", options.className),
			"aria-hidden": options.label ? undefined : "true",
			"aria-label": options.label,
			role: options.label ? "img" : undefined,
		})
		.children(
			paths.map((path, index) =>
				h.path
					.key(String(index))
					.attrs({
						d: path.d,
						opacity: "opacity" in path ? String(path.opacity) : undefined,
					}),
			),
		),
		)
}
