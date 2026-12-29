import type { View } from "effect/ui"
import type { Html } from "effect/ui/html"
import { Checkbox } from "effect/ui/kit/Checkbox"
import { Tabs } from "effect/ui/kit/Tabs"
import { cn } from "../cn"
import { Icon } from "../Icon"
import { nativeSelectClass } from "./Input"

export interface SelectOption {
	readonly value: string
	readonly label: string
}

export interface NativeSelectOptions {
	readonly name: string
	readonly value: string
	readonly options: ReadonlyArray<SelectOption>
	readonly placeholder?: string
	readonly className?: string
	readonly disabled?: boolean
	readonly onChange: (value: string) => unknown
}

export const NativeSelect = <M>(h: Html.H<M>, options: NativeSelectOptions) =>
	h.div
		.class("relative w-full")
		.children(
			h.select
				.attrs({
					name: options.name,
					id: options.name,
					class: cn(nativeSelectClass, options.className),
					"data-slot": "select-trigger",
				})
				.value(options.value)
				.disabled(options.disabled ?? false)
				.on("change", ((payload: { readonly value: string }) => options.onChange(payload.value)) as never)
				.children(
					options.placeholder !== undefined
						? h.option.attrs({ value: "" }).children(options.placeholder)
						: null,
					...options.options.map((option) =>
						h.option.key(option.value).attrs({ value: option.value }).children(option.label),
					),
				),
			h.span
				.class("pointer-events-none absolute inset-y-0 right-2 flex items-center text-muted-foreground")
				.children(Icon(h, { name: "caret-down", className: "size-4" })),
		)

export interface TabsViewOptions<M> {
	readonly key: string
	readonly value: string
	readonly tabs: ReadonlyArray<{ readonly value: string; readonly label: string }>
	readonly onSelect: (value: string) => M
	readonly className?: string
}

export const TabsView = <M>(h: Html.H<M>, options: TabsViewOptions<M>) =>
	Tabs(h, {
		key: options.key,
		props: {
			value: options.value,
			tabs: options.tabs.map((tab) => ({ value: tab.value })),
		},
		onEmit: (event) => (event._tag === "Selected" ? options.onSelect(String(event.value)) : undefined),
		view: (tabs): View.Content<M, never> =>
			tabs
				.list(
					h.div.class(
						cn(
							"group/tabs-list inline-flex h-8 w-fit items-center justify-center rounded-lg bg-muted p-tab-inset text-muted-foreground",
							options.className,
						),
					),
				)
				.children(
					options.tabs.map((tab) =>
						tabs
							.tab({
								element: h.button
									.key(tab.value)
									.class(
										"relative inline-flex h-[calc(100%-1px)] flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-md border border-transparent px-2 py-0.5 font-medium text-foreground/60 text-sm transition-all hover:text-foreground focus-visible:border-ring focus-visible:outline-1 focus-visible:outline-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 data-active:bg-background data-active:text-foreground data-active:shadow-sm dark:text-muted-foreground dark:hover:text-foreground dark:data-active:border-border dark:data-active:bg-input/30 dark:data-active:text-foreground",
									),
								value: tab.value,
							})
							.children(tab.label),
					),
				),
	})

export interface CheckboxViewOptions<M> {
	readonly key: string
	readonly checked: boolean
	readonly label: string
	readonly description?: string
	readonly onToggle: (checked: boolean) => M
}

export const CheckboxView = <M>(h: Html.H<M>, options: CheckboxViewOptions<M>) =>
	h.div
		.class("flex flex-row items-start gap-3")
		.children(
			Checkbox(h, {
				key: options.key,
				props: { checked: options.checked, id: options.key },
				onEmit: (event) => (event._tag === "Toggled" ? options.onToggle(event.checked) : undefined),
				view: (checkbox): View.Content<M, never> =>
					checkbox
						.root(
							h.button.class(
								"peer relative flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-border outline-none transition-colors after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground dark:bg-input/30 dark:data-checked:bg-primary",
							),
						)
						.children(
							checkbox
								.indicator(h.span.class("grid place-content-center text-current"))
								.children(Icon(h, { name: "check", className: "size-3.5" })),
						),
			}),
			h.div
				.class("flex flex-col gap-1 leading-none")
				.children(
					h.label
						.attrs({ for: options.key, class: "font-medium text-sm leading-none" })
						.children(options.label),
					options.description
						? h.p.class(/[$€£¥%]|[+-]?\d+[.,]\d+/.test(options.description) ? "font-mono text-muted-foreground text-sm tabular-nums" : "text-muted-foreground text-sm").children(options.description)
						: null,
				),
		)

export const Avatar = <M>(
	h: Html.H<M>,
	options: { readonly initials: string; readonly src?: string | null; readonly className?: string },
) =>
	h.span
		.attrs({
			class: cn("relative flex size-8 shrink-0 select-none overflow-hidden rounded-full", options.className),
			"data-slot": "avatar",
		})
		.children(
			options.src
				? h.img.attrs({ src: options.src, alt: "", class: "aspect-square size-full object-cover" })
				: h.span
						.class(
							"flex size-full items-center justify-center rounded-full bg-muted text-muted-foreground text-sm",
						)
						.children(options.initials),
		)

export const ScrollArea = <M, const C extends View.Children<M>>(
	h: Html.H<M>,
	className: string,
	children: C,
) => h.div.class(cn("relative overflow-y-auto", className)).children(children)
