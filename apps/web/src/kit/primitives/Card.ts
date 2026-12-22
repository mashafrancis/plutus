import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { cn } from "../cn"

export interface SlotOptions {
	readonly className?: string
}

export const Card = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.div
		.attrs({
			class: cn(
				"group/card flex flex-col gap-4 overflow-hidden rounded-xl bg-card py-4 text-card-foreground text-sm ring-1 ring-foreground/10",
				options.className,
			),
			"data-slot": "card",
		})
		.children(children)

export const CardHeader = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.div
		.attrs({
			class: cn(
				"group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-4 has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto]",
				options.className,
			),
			"data-slot": "card-header",
		})
		.children(children)

export const CardTitle = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.div
		.attrs({
			class: cn("font-medium text-base leading-snug", options.className),
			"data-slot": "card-title",
		})
		.children(children)

export const CardDescription = <M, const C extends View.Children<M>>(
	h: Html.H<M>,
	options: SlotOptions,
	children: C,
) =>
	h.div
		.attrs({
			class: cn("text-muted-foreground text-sm", options.className),
			"data-slot": "card-description",
		})
		.children(children)

export const CardContent = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.div
		.attrs({ class: cn("px-4", options.className), "data-slot": "card-content" })
		.children(children)

export const CardFooter = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.div
		.attrs({
			class: cn("flex items-center rounded-b-xl border-t bg-muted/50 p-4", options.className),
			"data-slot": "card-footer",
		})
		.children(children)

export const CardAction = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.div
		.attrs({
			class: cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", options.className),
			"data-slot": "card-action",
		})
		.children(children)
