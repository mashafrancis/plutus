import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Menu } from "effect/ui/kit/Menu"
import { cn } from "../cn"
import { withoutRequirements } from "../view-requirement"
import { Icon, type IconName } from "../Icon"

export interface MenuItemOption {
	readonly value: string
	readonly label: string
	readonly icon?: IconName
	readonly destructive?: boolean
	readonly disabled?: boolean
}

export interface MenuViewOptions<M> {
	readonly key: string
	readonly open: boolean
	readonly items: ReadonlyArray<MenuItemOption>
	readonly trigger: View.Content<M> | ReadonlyArray<View.Content<M> | string | null>
	readonly triggerClassName?: string
	readonly triggerLabel?: string
	readonly label?: string
	readonly align?: "start" | "center" | "end"
	readonly side?: "top" | "bottom"
	readonly className?: string
	readonly onOpenChange: (open: boolean) => M
	readonly onPick: (value: string) => M
}

export const MenuView = <M>(h: Html.H<M>, options: MenuViewOptions<M>) =>
	Menu(h, {
		key: options.key,
		props: {
			open: options.open,
			id: options.key,
			align: options.align ?? "end",
			side: options.side ?? "bottom",
			sideOffset: 4,
			items: options.items.map((item) => ({
				value: item.value,
				label: item.label,
				disabled: item.disabled,
			})),
		},
		onEmit: (event) => {
			if (event._tag === "Picked") return options.onPick(event.value)
			if (event._tag === "RequestedOpen") return options.onOpenChange(true)
			if (event._tag === "RequestedClose") return options.onOpenChange(false)
			return undefined
		},
		view: (menu): View.Content<M, never> =>
			withoutRequirements<M>(h.span.class("contents").children(
			menu.trigger({
				element: h.button
					.attrs({
						type: "button",
						class: options.triggerClassName,
						"aria-label": options.triggerLabel,
					})
					.children(...(Array.isArray(options.trigger) ? options.trigger : [options.trigger])),
			}),
			options.open
				? menu
						.positioner(h.div.class("isolate z-50 outline-none"))
						.children(
							menu
								.popup(
									h.div.class(
										cn(
											"relative z-50 max-h-(--available-height) min-w-32 origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover/70 p-1 text-popover-foreground shadow-md outline-none ring-1 ring-foreground/10 duration-100 before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:backdrop-blur-2xl before:backdrop-saturate-150 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95",
											options.className,
										),
									),
								)
								.children(
									options.label
										? menu
												.groupLabel({
													element: h.div.class("px-1.5 py-1 font-medium text-muted-foreground text-xs"),
													group: "label",
												})
												.children(options.label)
										: null,
									options.label ? menu.separator(h.div.class("-mx-1 my-1 h-px bg-border")) : null,
									...options.items.map((item) =>
										menu
											.item({
												element: h.div
													.key(item.value)
													.attrs({
														class: cn(
															"group/dropdown-menu-item relative flex cursor-default select-none items-center gap-1.5 rounded-md px-1.5 py-1 text-sm outline-hidden data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg:not([class*='size-'])]:size-4 [&_svg]:pointer-events-none [&_svg]:shrink-0",
															item.destructive &&
																"text-destructive data-highlighted:bg-destructive/10 data-highlighted:text-destructive",
														),
														"data-variant": item.destructive ? "destructive" : "default",
													}),
												value: item.value,
											})
											.children(
												item.icon ? Icon(h, { name: item.icon }) : null,
												item.label,
											),
									),
								),
						)
				: null,
		)),
	})
