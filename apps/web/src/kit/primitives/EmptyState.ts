/**
 * EmptyState Primitive
 * 
 * Empty state placeholder with icon, title, description, and actions.
 */
import { cx, html } from "./html"

export interface EmptyStateProps {
	readonly class?: string
	readonly variant?: "default" | "compact"
}

export const EmptyState = (
	props: EmptyStateProps | null,
	...children: (string | null | undefined)[]
): string => {
	const { class: className, variant = "default" } = props ?? {}

	return html(
		"div",
		{
			class: cx(
				"flex flex-col items-center justify-center text-center",
				variant === "compact" ? "py-6 px-4" : "py-12 px-6",
				className,
			),
		},
		...children,
	)
}

/** Empty state header */
export const EmptyStateHeader = (
	props: { class?: string } | null,
	...children: (string | null | undefined)[]
): string =>
	html(
		"div",
		{
			class: cx("flex flex-col items-center gap-2", props?.class),
		},
		...children,
	)

/** Empty state media (icon or illustration) */
export interface EmptyStateMediaProps {
	readonly variant?: "icon" | "illustration"
	readonly class?: string
}

export const EmptyStateMedia = (
	props: EmptyStateMediaProps | null,
	content: string,
): string => {
	const { variant = "icon", class: className } = props ?? {}

	return html(
		"div",
		{
			class: cx(
				"flex items-center justify-center",
				variant === "icon"
					? "size-12 rounded-lg bg-muted text-muted-foreground [&>svg]:size-6"
					: "max-w-[200px]",
				className,
			),
		},
		content,
	)
}

/** Empty state title */
export const EmptyStateTitle = (props: { class?: string } | null, content: string): string =>
	html(
		"h3",
		{
			class: cx(
				"text-base font-semibold text-foreground",
				props?.class,
			),
		},
		content,
	)

/** Empty state description */
export const EmptyStateDescription = (props: { class?: string } | null, content: string): string =>
	html(
		"p",
		{
			class: cx(
				"text-sm text-muted-foreground max-w-sm",
				props?.class,
			),
		},
		content,
	)

/** Empty state content (for actions) */
export const EmptyStateContent = (
	props: { class?: string } | null,
	...children: (string | null | undefined)[]
): string =>
	html(
		"div",
		{
			class: cx("mt-4 flex items-center gap-2", props?.class),
		},
		...children,
	)

/** Common empty state icons */
export const EmptyStateIcons = {
	search: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
	inbox: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/></svg>`,
	fileX: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="m14.5 12.5-5 5"/><path d="m9.5 12.5 5 5"/></svg>`,
	users: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>`,
	chart: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>`,
	wallet: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/></svg>`,
}

/** Pre-built empty state for no search results */
export const EmptySearchResults = (props?: { query?: string; onReset?: string }): string =>
	EmptyState(
		{ variant: "compact" },
		EmptyStateHeader(
			null,
			EmptyStateMedia({ variant: "icon" }, EmptyStateIcons.search),
			EmptyStateTitle(null, "No Results Found"),
			EmptyStateDescription(
				null,
				props?.query
					? `No results match "${props.query}". Try a different search term.`
					: "No results match your search. Try adjusting your filters.",
			),
		),
	)

/** Pre-built empty state for no data */
export const EmptyData = (props?: { title?: string; description?: string }): string =>
	EmptyState(
		null,
		EmptyStateHeader(
			null,
			EmptyStateMedia({ variant: "icon" }, EmptyStateIcons.inbox),
			EmptyStateTitle(null, props?.title ?? "No Data Yet"),
			EmptyStateDescription(
				null,
				props?.description ?? "There's nothing here yet. Data will appear once available.",
			),
		),
	)
