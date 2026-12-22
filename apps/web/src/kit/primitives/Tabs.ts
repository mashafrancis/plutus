/**
 * Tabs Primitive
 * 
 * Line variant tabs with optional count pills.
 * Following ReUI Pro pattern for tab navigation.
 */
import { cx, html, type HtmlAttr, uid } from "./html"
import { CountBadge } from "./Badge"

export interface Tab {
	readonly id: string
	readonly label: string
	readonly count?: number
	readonly disabled?: boolean
}

export interface TabsProps {
	readonly tabs: readonly Tab[]
	readonly activeTab: string
	readonly variant?: "line" | "pill"
	readonly class?: string
	readonly id?: string
	readonly "aria-label"?: string
}

export const Tabs = (props: TabsProps): string => {
	const {
		tabs,
		activeTab,
		variant = "line",
		class: className,
		id: providedId,
		"aria-label": ariaLabel,
	} = props

	const id = providedId ?? uid("tabs")

	const tabItems = tabs
		.map((tab) => {
			const isActive = tab.id === activeTab
			const countBadge = tab.count !== undefined ? CountBadge(tab.count) : ""

			return html(
				"button",
				{
					type: "button",
					role: "tab",
					class: cx(
						"inline-flex items-center justify-center gap-2",
						"whitespace-nowrap text-sm font-medium",
						"transition-colors",
						"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
						"disabled:pointer-events-none disabled:opacity-50",
						variant === "line"
							? cx(
									"px-1 pb-3 pt-1",
									"border-b-2",
									isActive
										? "border-primary text-foreground"
										: "border-transparent text-muted-foreground hover:text-foreground hover:border-border",
								)
							: cx(
									"px-3 py-1.5 rounded-md",
									isActive
										? "bg-background text-foreground shadow-sm"
										: "text-muted-foreground hover:text-foreground hover:bg-muted/50",
								),
					),
					id: `${id}-tab-${tab.id}`,
					"aria-selected": isActive,
					"aria-controls": `${id}-panel-${tab.id}`,
					"data-state": isActive ? "active" : "inactive",
					"data-value": tab.id,
					tabindex: isActive ? 0 : -1,
					disabled: tab.disabled || undefined,
				} as HtmlAttr,
				tab.label,
				countBadge,
			)
		})
		.join("")

	return html(
		"div",
		{
			role: "tablist",
			class: cx(
				"inline-flex items-center",
				variant === "line"
					? "gap-4 border-b border-border"
					: "gap-1 p-1 bg-muted rounded-lg",
				className,
			),
			id,
			"aria-label": ariaLabel,
		},
		tabItems,
	)
}

/** Tab Panel */
export interface TabPanelProps {
	readonly tabId: string
	readonly tabsId: string
	readonly active: boolean
	readonly class?: string
}

export const TabPanel = (
	props: TabPanelProps,
	...children: (string | null | undefined)[]
): string => {
	const { tabId, tabsId, active, class: className } = props

	return html(
		"div",
		{
			role: "tabpanel",
			class: cx(
				"mt-3 ring-offset-background",
				"focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
				!active && "hidden",
				className,
			),
			id: `${tabsId}-panel-${tabId}`,
			"aria-labelledby": `${tabsId}-tab-${tabId}`,
			tabindex: 0,
			hidden: !active || undefined,
		},
		...children,
	)
}

/** Create a managed tabs structure */
export const TabsContainer = (
	tabs: readonly Tab[],
	activeTab: string,
	panels: Record<string, string>,
	props?: Omit<TabsProps, "tabs" | "activeTab">,
): string => {
	const id = props?.id ?? uid("tabs")

	const tabList = Tabs({ ...props, tabs, activeTab, id })
	
	const tabPanels = tabs
		.map((tab) =>
			TabPanel(
				{
					tabId: tab.id,
					tabsId: id,
					active: tab.id === activeTab,
				},
				panels[tab.id] ?? "",
			),
		)
		.join("")

	return html("div", { class: props?.class }, tabList, tabPanels)
}
