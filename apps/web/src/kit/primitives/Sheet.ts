/**
 * Sheet Primitive
 * 
 * Slide-over panel (drawer) for detail views.
 * Following ReUI Pro pattern for detail sheets.
 */
import { cx, html, uid } from "./html"

export type SheetSide = "top" | "right" | "bottom" | "left"

export interface SheetProps {
	readonly open?: boolean
	readonly side?: SheetSide
	readonly class?: string
	readonly id?: string
	readonly "aria-label"?: string
	readonly "aria-labelledby"?: string
}

const sideClasses: Record<SheetSide, string> = {
	top: "inset-x-0 top-0 border-b animate-in slide-in-from-top",
	right: "inset-y-0 right-0 h-full w-3/4 max-w-md border-l animate-in slide-in-from-right",
	bottom: "inset-x-0 bottom-0 border-t animate-in slide-in-from-bottom",
	left: "inset-y-0 left-0 h-full w-3/4 max-w-md border-r animate-in slide-in-from-left",
}

/** Sheet backdrop */
export const SheetBackdrop = (): string =>
	html("div", {
		class: cx(
			"fixed inset-0 z-modal-backdrop bg-black/50",
			"animate-in fade-in-0",
		),
		"data-slot": "backdrop",
	})

/** Sheet container */
export const Sheet = (
	props: SheetProps,
	...children: (string | null | undefined)[]
): string => {
	const {
		open = false,
		side = "right",
		class: className,
		id,
		"aria-label": ariaLabel,
		"aria-labelledby": ariaLabelledby,
	} = props

	const sheetId = id ?? uid("sheet")

	if (!open) return ""

	return html(
		"div",
		{
			class: "fixed inset-0 z-modal",
			"data-state": "open",
		},
		SheetBackdrop(),
		html(
			"div",
			{
				role: "dialog",
				class: cx(
					"fixed z-modal",
					"bg-background shadow-xl",
					sideClasses[side],
					className,
				),
				id: sheetId,
				"aria-modal": true,
				"aria-label": ariaLabel,
				"aria-labelledby": ariaLabelledby,
				"data-slot": "content",
			},
			...children,
		),
	)
}

/** Sheet header */
export const SheetHeader = (
	props: { class?: string } | null,
	...children: (string | null | undefined)[]
): string =>
	html(
		"div",
		{
			class: cx(
				"flex flex-col gap-1.5 p-6 border-b border-border",
				props?.class,
			),
			"data-slot": "header",
		},
		...children,
	)

/** Sheet title */
export const SheetTitle = (props: { class?: string; id?: string } | null, content: string): string =>
	html(
		"h2",
		{
			class: cx(
				"text-lg font-semibold leading-none tracking-tight",
				props?.class,
			),
			id: props?.id,
		},
		content,
	)

/** Sheet description */
export const SheetDescription = (props: { class?: string } | null, content: string): string =>
	html(
		"p",
		{
			class: cx(
				"text-sm text-muted-foreground",
				props?.class,
			),
		},
		content,
	)

/** Sheet content/body */
export const SheetContent = (
	props: { class?: string } | null,
	...children: (string | null | undefined)[]
): string =>
	html(
		"div",
		{
			class: cx(
				"flex-1 overflow-y-auto p-6",
				props?.class,
			),
			"data-slot": "body",
		},
		...children,
	)

/** Sheet footer */
export const SheetFooter = (
	props: { class?: string } | null,
	...children: (string | null | undefined)[]
): string =>
	html(
		"div",
		{
			class: cx(
				"flex items-center justify-end gap-2 p-6 border-t border-border",
				props?.class,
			),
			"data-slot": "footer",
		},
		...children,
	)

/** Sheet close button */
export const SheetClose = (props?: { class?: string }): string =>
	html(
		"button",
		{
			type: "button",
			class: cx(
				"absolute right-4 top-4",
				"rounded-sm opacity-70 ring-offset-background",
				"transition-opacity hover:opacity-100",
				"focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2",
				props?.class,
			),
			"aria-label": "Close",
			"data-action": "close",
		},
		`<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
	)

/** Detail sheet with tabs */
export interface DetailSheetProps extends SheetProps {
	readonly title: string
	readonly description?: string
	readonly tabs?: readonly { id: string; label: string }[]
	readonly activeTab?: string
}

export const DetailSheet = (
	props: DetailSheetProps,
	content: string,
): string => {
	const {
		title,
		description,
		tabs,
		activeTab,
		...sheetProps
	} = props

	const titleId = `${props.id ?? uid("sheet")}-title`

	const tabsHtml = tabs && tabs.length > 0
		? html(
				"div",
				{
					class: "flex gap-4 border-b border-border px-6",
					role: "tablist",
				},
				...tabs.map((tab) =>
					html(
						"button",
						{
							type: "button",
							role: "tab",
							class: cx(
								"px-1 py-3 text-sm font-medium border-b-2 transition-colors",
								tab.id === activeTab
									? "border-primary text-foreground"
									: "border-transparent text-muted-foreground hover:text-foreground",
							),
							"aria-selected": tab.id === activeTab,
							"data-tab": tab.id,
						},
						tab.label,
					),
				),
			)
		: ""

	return Sheet(
		{ ...sheetProps, "aria-labelledby": titleId },
		SheetClose(),
		SheetHeader(
			null,
			SheetTitle({ id: titleId }, title),
			description ? SheetDescription(null, description) : "",
		),
		tabsHtml,
		SheetContent(null, content),
	)
}
