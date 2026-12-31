import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { cn } from "../cn"
import { Icon, type IconName } from "../Icon"
import { Drawing } from "../lazy-drawing"
import type { DrawingName } from "../isometric"
import type { Animated } from "../isometric/iso-figure"

export interface EmptyStateOptions<M> {
	readonly icon?: IconName
	readonly drawing?: DrawingName
	readonly animated?: Animated
	readonly title: string
	readonly description?: string
	readonly action?: View.Content<M>
	readonly className?: string
}

export const EmptyState = <M>(h: Html.H<M>, options: EmptyStateOptions<M>) =>
	h.div
		.attrs({
			class: cn("flex flex-col items-center justify-center py-8 text-center", options.className),
			"data-slot": "empty",
		})
		.children(
			options.drawing
				? Drawing(h, { name: options.drawing, animated: options.animated ?? true, className: "w-28" })
				: Icon(h, { name: options.icon ?? "info", className: "size-8 text-muted-foreground" }),
			h.p.class("mt-4 text-muted-foreground text-title").children(options.title),
			options.description
				? h.p.class("mt-1 text-muted-foreground text-body").children(options.description)
				: null,
			options.action ?? null,
		)

export const Page = <M, const C extends View.Children<M>>(h: Html.H<M>, children: C) =>
	h.div.class("flex flex-1 flex-col gap-6 p-4 lg:p-6").children(children)

export interface PageHeaderOptions<M> {
	readonly title: string
	readonly description?: string
	readonly action?: View.Content<M>
	readonly meta?: string
}

export const PageHeader = <M>(h: Html.H<M>, options: PageHeaderOptions<M>) =>
	h.div
		.class("flex items-center justify-between gap-4")
		.children(
			h.div.class("flex flex-col gap-1").children(
				h.h1.class("text-page").children(options.title),
				options.description
					? h.p.class("text-muted-foreground text-body").children(options.description)
					: null,
			),
			options.meta ? h.p.class("text-muted-foreground text-body").children(options.meta) : null,
			options.action ?? null,
		)

export const Alert = <M>(
	h: Html.H<M>,
	options: { readonly tone?: "error" | "info" | "success"; readonly message: string },
) =>
	h.div
		.attrs({
			role: options.tone === "error" ? "alert" : "status",
			class: cn(
				"rounded-lg border px-3 py-2 text-sm",
				options.tone === "error" && "border-destructive/30 bg-destructive/10 text-destructive",
				options.tone === "success" && "border-success/30 bg-success/10 text-success",
				(options.tone === undefined || options.tone === "info") && "bg-muted text-muted-foreground",
			),
		})
		.children(options.message)
