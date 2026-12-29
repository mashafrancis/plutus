import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { cn } from "../cn"

interface SlotOptions {
	readonly className?: string
}

export const Table = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.div
		.attrs({ class: "relative w-full overflow-x-auto", "data-slot": "table-container" })
		.children(
			h.table
				.attrs({ class: cn("w-full caption-bottom text-sm", options.className), "data-slot": "table" })
				.children(children),
		)

export const TableHeader = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.thead.attrs({ class: cn("[&_tr]:border-b [&_tr]:border-border", options.className), "data-slot": "table-header" }).children(children)

export const TableBody = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.tbody
		.attrs({ class: cn("[&_tr:last-child]:border-0", options.className), "data-slot": "table-body" })
		.children(children)

export const TableRow = <M, const C extends View.Children<M>>(
	h: Html.H<M>,
	options: SlotOptions & { readonly key?: string },
	children: C,
) => {
	const row = h.tr
		.attrs({
			class: cn("border-b border-border transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted", options.className),
			"data-slot": "table-row",
		})
		.children(children)
	return options.key === undefined ? row : row.key(options.key)
}

export const TableHead = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.th
		.attrs({
			class: cn(
				"h-10 whitespace-nowrap px-2 text-left align-middle font-medium text-foreground",
				options.className,
			),
			"data-slot": "table-head",
			scope: "col",
		})
		.children(children)

export const TableCell = <M, const C extends View.Children<M>>(h: Html.H<M>, options: SlotOptions, children: C) =>
	h.td
		.attrs({
			class: cn("whitespace-nowrap p-2 align-middle", options.className),
			"data-slot": "table-cell",
		})
		.children(children)
