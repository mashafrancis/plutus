import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { cn } from "../cn"

export interface SuggestionOption {
	readonly id: string
	readonly label: string
	readonly detail?: string
}

export interface SuggestionListOptions<M> {
	readonly id: string
	readonly query: string
	readonly options: ReadonlyArray<SuggestionOption>
	readonly activeIndex: number
	readonly footer?: string
	readonly onPick: (index: number) => M
}

const highlight = <M>(h: Html.H<M>, label: string, query: string): View.Content<M>[] => {
	const needle = query.trim().toLowerCase()
	const index = needle ? label.toLowerCase().indexOf(needle) : -1
	if (index < 0) return [h.span.children(label)]
	return [
		h.span.children(label.slice(0, index)),
		h.span.class("font-semibold text-primary").children(label.slice(index, index + needle.length)),
		h.span.children(label.slice(index + needle.length)),
	]
}

/** A listbox of suggestions drawn under a text input. */
export const SuggestionList = <M>(h: Html.H<M>, options: SuggestionListOptions<M>) =>
	h.div
		.attrs({
			id: options.id,
			role: "listbox",
			class:
				"mt-1 max-h-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 text-popover-foreground text-sm shadow-md",
		})
		.children(
			...options.options.map((option, index) =>
				h.div
					.key(option.id)
					.attrs({
						id: option.id,
						role: "option",
						"aria-selected": index === options.activeIndex ? "true" : "false",
						class: cn(
							"flex cursor-default items-center justify-between gap-3 rounded-md px-2 py-1 select-none",
							index === options.activeIndex
								? "bg-accent text-accent-foreground"
								: "hover:bg-accent/60",
						),
					})
					.on("mousedown", () => options.onPick(index), { preventDefault: true })
					.on("click", () => options.onPick(index))
					.children(
						h.span.class("truncate").children(...highlight(h, option.label, options.query)),
						option.detail
							? h.span.class(/[$€£¥%]|[+-]?\d+[.,]\d+/.test(option.detail) ? "shrink-0 font-mono text-muted-foreground text-xs tabular-nums" : "shrink-0 text-muted-foreground text-xs").children(option.detail)
							: null,
					),
			),
			options.footer
				? h.div
						.attrs({ role: "presentation" })
						.class("border-t px-2 py-1 text-muted-foreground text-xs")
						.children(options.footer)
				: null,
		)
