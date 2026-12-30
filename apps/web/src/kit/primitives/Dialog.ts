import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Dialog } from "effect/ui/kit/Dialog"
import { cn } from "../cn"
import { dialogFooterClass } from "../composites/shared"
import { withoutRequirements } from "../view-requirement"
import { Icon } from "../Icon"
import { buttonClass } from "./Button"
import { DialogSheetMount } from "./dialog-sheet"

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

const popupClass =
	"relative flex max-h-[min(90dvh,calc(100dvh-var(--dialog-keyboard-inset,0px)))] w-full min-w-0 flex-col overflow-hidden rounded-t-xl border border-border bg-background text-sm outline-none duration-100 md:max-h-[min(85dvh,40rem)] md:max-w-md md:rounded-xl data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-4 data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-4 md:data-closed:slide-out-to-bottom-0 md:data-closed:zoom-out-95 md:data-open:slide-in-from-bottom-0 md:data-open:zoom-in-95"

export const DialogView = <M>(h: Html.H<M>, options: DialogViewOptions<M>) =>
	Dialog(h, {
		key: options.key,
		props: { open: options.open, modal: true, id: options.key },
		onEmit: (event) => (event._tag === "RequestedClose" ? options.onClose : undefined),
		view: (dialog): View.Content<M, never> => {
			if (!options.open) return h.span.class("hidden")
			const portal = dialog.portal(h.div.class("isolate z-50"))
			if (!portal) return h.span.class("hidden")
			const flush = options.className?.split(/\s+/).includes("p-0") === true
			return withoutRequirements<M>(portal.children(
				dialog.backdrop(
					h.div
						.attrs({
							class:
								"fixed inset-0 isolate z-50 bg-black/10 duration-100 supports-backdrop-filter:backdrop-blur-xs data-closed:animate-out data-closed:fade-out-0 data-open:animate-in data-open:fade-in-0",
							"data-slot": "dialog-backdrop",
						}),
				),
				dialog
					.viewport(
						h.div.class(
							"fixed inset-0 z-50 flex items-end justify-center overflow-hidden p-0 md:items-center md:p-4",
						),
					)
					.children(
						dialog
							.popup(
								h.div
									.attrs({
										class: cn(popupClass, options.className),
										"data-slot": "dialog-popup",
									})
									.onMount(DialogSheetMount({ id: options.key })),
							)
							.children(
								h.div
									.attrs({
										class: "flex h-11 shrink-0 touch-none items-center justify-center md:hidden",
										"data-slot": "dialog-handle",
									})
									.children(h.span.class("h-1 w-10 rounded-full bg-muted-foreground/40")),
								h.div
									.class(cn("flex shrink-0 flex-col gap-1 px-4 pt-3 pr-14", flush && "px-6 pt-4"))
									.children(
										dialog.title(h.h2.class("text-title")).children(options.title),
										options.description
											? dialog
													.description(h.p.class("text-muted-foreground text-body"))
													.children(options.description)
											: null,
									),
								h.div
									.attrs({
										class: cn(
											"flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain scroll-pb-36 [&_*]:min-w-0",
											flush ? "px-0" : "px-4 pt-4",
										),
										"data-slot": "dialog-body",
									})
									.children(
										...(options.content === null
											? []
											: Array.isArray(options.content)
												? options.content
												: [options.content]),
									),
								options.footer
									? h.div
											.attrs({
												class: cn(dialogFooterClass, "static mx-0"),
												"data-slot": "dialog-footer",
											})
											.children(...(Array.isArray(options.footer) ? options.footer : [options.footer]))
									: h.div.attrs({
											class: "h-[max(0.75rem,env(safe-area-inset-bottom))] shrink-0 md:hidden",
										}),
								dialog.close(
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
