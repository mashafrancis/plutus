import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Dialog } from "effect/ui/kit/Dialog"
import { cn } from "../cn"
import { dialogFooterClass } from "../composites/shared"
import { withoutRequirements } from "../view-requirement"
import { Icon } from "../Icon"
import { buttonClass } from "./Button"

export interface DialogViewOptions<M> {
	readonly key: string
	readonly open: boolean
	readonly title: string
	readonly description?: string
	readonly className?: string
	readonly onClose: M
	readonly content: View.Content<M> | ReadonlyArray<View.Content<M>> | null
	readonly footer?: View.Content<M> | ReadonlyArray<View.Content<M>>
}

export const DialogView = <M>(h: Html.H<M>, options: DialogViewOptions<M>) =>
	Dialog(h, {
		key: options.key,
		props: { open: options.open, modal: true, id: options.key },
		onEmit: (event) => (event._tag === "RequestedClose" ? options.onClose : undefined),
		view: (dialog): View.Content<M, never> => {
			if (!options.open) return h.span.class("hidden")
			const portal = dialog.portal(h.div.class("isolate z-50"))
			if (!portal) return h.span.class("hidden")
			return withoutRequirements<M>(portal.children(
				dialog.backdrop(
					h.div.class(
						"fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-closed:animate-out data-closed:fade-out-0 data-open:animate-in data-open:fade-in-0",
					),
				),
				dialog
					.viewport(
						h.div.class(
							"fixed inset-0 z-50 flex items-end justify-center overflow-y-auto p-0 md:items-center md:p-4",
						),
					)
					.children(
						dialog
							.popup(
								h.div.class(
									cn(
										"relative grid max-h-[90svh] w-full gap-4 overflow-y-auto rounded-t-xl border border-border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-sm outline-none duration-100 md:max-w-sm md:rounded-xl md:pb-4 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
										options.className,
									),
								),
							)
							.children(
								h.div
									.class("flex flex-col gap-1")
									.children(
										dialog
											.title(h.h2.class("text-title"))
											.children(options.title),
										options.description
											? dialog
													.description(h.p.class("text-muted-foreground text-body"))
													.children(options.description)
											: null,
									),
								...(options.content === null ? [] : Array.isArray(options.content) ? options.content : [options.content]),
								options.footer
									? h.div
											.class(dialogFooterClass)
											.children(...(Array.isArray(options.footer) ? options.footer : [options.footer]))
									: null,
								dialog
									.close(
										h.button
											.attrs({
												class: buttonClass({
													variant: "ghost",
													size: "icon-sm",
													className: "absolute top-2 right-2",
												}),
												"aria-label": "Close",
											})
											.children(Icon(h, { name: "x" })),
									),
							),
					),
			))
		},
	})

export const DialogHeader = <M, const C extends View.Children<M>>(h: Html.H<M>, children: C) =>
	h.div.class("flex flex-col gap-2").children(children)
