import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { cn } from "../cn"

export type BadgeVariant = "default" | "secondary" | "destructive" | "outline" | "ghost" | "link"

const variants: Record<BadgeVariant, string> = {
	default: "bg-primary text-primary-foreground",
	secondary: "bg-secondary text-secondary-foreground",
	destructive: "bg-destructive/10 text-destructive dark:bg-destructive/20",
	outline: "border-border text-foreground",
	ghost: "hover:bg-muted hover:text-muted-foreground dark:hover:bg-muted/50",
	link: "text-primary underline-offset-4 hover:underline",
}

export const Badge = <M, const C extends View.Children<M>>(
	h: Html.H<M>,
	options: { readonly variant?: BadgeVariant; readonly className?: string },
	children: C,
) =>
	h.span
		.attrs({
			class: cn(
				"group/badge inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden whitespace-nowrap rounded-full border border-transparent px-2 py-0.5 font-medium text-xs",
				variants[options.variant ?? "default"],
				options.className,
			),
			"data-slot": "badge",
		})
		.children(children)
