import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Popover } from "effect/ui/kit/Popover"
import { cn } from "../cn"
import { withoutRequirements } from "../view-requirement"

export interface PopoverViewOptions<M> {
	readonly key: string
	readonly open: boolean
	readonly trigger: View.Content<M> | ReadonlyArray<View.Content<M> | string | null>
	readonly triggerClassName?: string
	readonly triggerLabel?: string
	readonly className?: string
	readonly align?: "start" | "center" | "end"
	readonly onOpenChange: (open: boolean) => M
	readonly content: View.Content<M> | ReadonlyArray<View.Content<M> | string | null>
}

export const PopoverView = <M>(h: Html.H<M>, options: PopoverViewOptions<M>) =>
	Popover(h, {
		key: options.key,
		props: {
			open: options.open,
			id: options.key,
			align: options.align ?? "end",
			side: "bottom",
			sideOffset: 4,
		},
		onEmit: (event) => {
			if (event._tag === "RequestedOpen") return options.onOpenChange(true)
			if (event._tag === "RequestedClose") return options.onOpenChange(false)
			return undefined
		},
		view: (popover): View.Content<M, never> => {
			const trigger = popover.trigger({
				element: h.button
					.attrs({
						type: "button",
						class: options.triggerClassName,
						"aria-label": options.triggerLabel,
					})
					.children(...(Array.isArray(options.trigger) ? options.trigger : [options.trigger])),
			})
			if (!options.open) return withoutRequirements<M>(trigger)
			const portal = popover.portal(h.div.class("isolate z-50"))
			if (!portal) return withoutRequirements<M>(trigger)
			return withoutRequirements<M>(h.span.class("contents").children(
				trigger,
				portal.children(
					popover
						.positioner(h.div.class("isolate z-50"))
						.children(
							popover
								.popup(
									h.div.class(
										cn(
											"z-50 flex w-72 origin-(--transform-origin) flex-col gap-2.5 rounded-lg bg-popover p-2.5 text-popover-foreground text-sm shadow-md outline-hidden ring-1 ring-foreground/10 duration-100 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
											options.className,
										),
									),
								)
								.children(...(Array.isArray(options.content) ? options.content : [options.content])),
						),
				),
			))
		},
	})
