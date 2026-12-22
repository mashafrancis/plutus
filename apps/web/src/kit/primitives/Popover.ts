/**
 * Popover Primitive
 * 
 * Floating panel for menus, dropdowns, and contextual content.
 */
import { cx, html, uid } from "./html"

export type PopoverSide = "top" | "right" | "bottom" | "left"
export type PopoverAlign = "start" | "center" | "end"

export interface PopoverProps {
	readonly open?: boolean
	readonly side?: PopoverSide
	readonly align?: PopoverAlign
	readonly class?: string
	readonly id?: string
}

const sideClasses: Record<PopoverSide, string> = {
	top: "bottom-full mb-2",
	bottom: "top-full mt-2",
	left: "right-full mr-2",
	right: "left-full ml-2",
}

const alignClasses: Record<PopoverAlign, Record<"horizontal" | "vertical", string>> = {
	start: { horizontal: "left-0", vertical: "top-0" },
	center: { horizontal: "left-1/2 -translate-x-1/2", vertical: "top-1/2 -translate-y-1/2" },
	end: { horizontal: "right-0", vertical: "bottom-0" },
}

/** Popover content */
export const PopoverContent = (
	props: PopoverProps,
	...children: (string | null | undefined)[]
): string => {
	const {
		open = false,
		side = "bottom",
		align = "center",
		class: className,
		id,
	} = props

	if (!open) return ""

	const isVertical = side === "top" || side === "bottom"
	const alignClass = isVertical
		? alignClasses[align].horizontal
		: alignClasses[align].vertical

	return html(
		"div",
		{
			class: cx(
				"absolute z-popover",
				"min-w-[8rem] rounded-md border border-border bg-popover p-4",
				"text-popover-foreground shadow-md",
				"animate-in fade-in-0 zoom-in-95",
				sideClasses[side],
				alignClass,
				className,
			),
			id,
			role: "dialog",
			"data-state": "open",
		},
		...children,
	)
}

/** Popover wrapper (trigger + content) */
export const Popover = (
	trigger: string,
	content: string,
	props?: Omit<PopoverProps, "open"> & { triggerId?: string },
): string => {
	const popoverId = props?.id ?? uid("popover")

	return html(
		"div",
		{
			class: "relative inline-flex",
			"data-popover": popoverId,
		},
		html(
			"span",
			{
				id: props?.triggerId,
				"aria-haspopup": "dialog",
				"aria-expanded": false,
				"data-popover-trigger": popoverId,
			},
			trigger,
		),
		html(
			"div",
			{
				class: "hidden",
				"data-popover-content": popoverId,
			},
			PopoverContent({ ...props, open: true, id: popoverId }, content),
		),
	)
}

/** Dropdown menu (specialized popover) */
export interface DropdownMenuProps {
	readonly items: readonly DropdownMenuItem[]
	readonly class?: string
	readonly id?: string
}

export interface DropdownMenuItem {
	readonly label: string
	readonly icon?: string
	readonly disabled?: boolean
	readonly destructive?: boolean
	readonly separator?: boolean
	readonly "data-action"?: string
}

export const DropdownMenu = (props: DropdownMenuProps): string => {
	const { items, class: className, id } = props

	const itemsHtml = items
		.map((item) => {
			if (item.separator) {
				return html("div", {
					class: "-mx-1 my-1 h-px bg-border",
					role: "separator",
				})
			}

			return html(
				"button",
				{
					type: "button",
					role: "menuitem",
					class: cx(
						"relative flex w-full cursor-default select-none items-center gap-2",
						"rounded-sm px-2 py-1.5 text-sm outline-none",
						"transition-colors",
						item.disabled
							? "opacity-50 pointer-events-none"
							: item.destructive
								? "text-destructive hover:bg-destructive/10 focus:bg-destructive/10"
								: "hover:bg-accent focus:bg-accent",
					),
					disabled: item.disabled || undefined,
					"data-action": item["data-action"],
				},
				item.icon ? html("span", { class: "[&>svg]:size-4" }, item.icon) : "",
				item.label,
			)
		})
		.join("")

	return html(
		"div",
		{
			class: cx(
				"z-dropdown min-w-[8rem] overflow-hidden rounded-md border border-border",
				"bg-popover p-1 text-popover-foreground shadow-md",
				className,
			),
			id,
			role: "menu",
		},
		itemsHtml,
	)
}
