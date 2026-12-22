/**
 * SettingsShell Composite
 * 
 * Sectioned settings layout with sidebar/tabs and danger zone.
 * Note: settings-1 in ReUI Pro is actually an import step card, not a settings shell.
 * This follows the pattern from other settings blocks (settings-2 to settings-16).
 */
import { cx, html } from "../primitives/html"
import { Button } from "../primitives/Button"
import { Frame, FrameHeader, FrameTitle, FrameDescription, FramePanel, FrameFooter } from "../primitives/Frame"
import { Separator } from "../primitives/Separator"
import { Alert, AlertTitle, AlertDescription, AlertActions, AlertIcons } from "../primitives/Alert"

/** Settings Navigation Item */
export interface SettingsNavItem {
	readonly id: string
	readonly label: string
	readonly icon?: string
	readonly badge?: string
}

/** Settings Section */
export interface SettingsSectionProps {
	readonly title: string
	readonly description?: string
	readonly class?: string
}

export const SettingsSection = (
	props: SettingsSectionProps,
	...children: (string | null | undefined)[]
): string => {
	const { title, description, class: className } = props

	return html(
		"div",
		{ class: cx("space-y-4", className) },
		html(
			"div",
			{ class: "space-y-1" },
			html("h3", { class: "text-base font-semibold" }, title),
			description ? html("p", { class: "text-sm text-muted-foreground" }, description) : "",
		),
		html("div", { class: "space-y-4" }, ...children),
	)
}

/** Settings Row (label + control) */
export interface SettingsRowProps {
	readonly label: string
	readonly description?: string
	readonly class?: string
}

export const SettingsRow = (
	props: SettingsRowProps,
	control: string,
): string => {
	const { label, description, class: className } = props

	return html(
		"div",
		{
			class: cx(
				"flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between",
				className,
			),
		},
		html(
			"div",
			{ class: "space-y-0.5" },
			html("span", { class: "text-sm font-medium" }, label),
			description ? html("p", { class: "text-xs text-muted-foreground" }, description) : "",
		),
		html("div", { class: "shrink-0" }, control),
	)
}

/** Danger Zone */
export interface DangerZoneProps {
	readonly title?: string
	readonly description?: string
	readonly actions?: readonly { label: string; description?: string; action: string }[]
	readonly class?: string
}

export const DangerZone = (props: DangerZoneProps): string => {
	const {
		title = "Danger Zone",
		description = "Irreversible and destructive actions",
		actions = [],
		class: className,
	} = props

	const actionsHtml = actions
		.map((action) =>
			html(
				"div",
				{ class: "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between py-3" },
				html(
					"div",
					{ class: "space-y-0.5" },
					html("span", { class: "text-sm font-medium" }, action.label),
					action.description
						? html("p", { class: "text-xs text-muted-foreground" }, action.description)
						: "",
				),
				Button(
					{ variant: "destructive", size: "sm", "data-action": action.action },
					action.label,
				),
			),
		)
		.join(Separator())

	return html(
		"div",
		{
			class: cx(
				"rounded-lg border border-destructive/30 bg-destructive-light p-4",
				className,
			),
		},
		html(
			"div",
			{ class: "flex items-center gap-2 mb-4" },
			`<svg class="size-5 text-destructive" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>`,
			html(
				"div",
				null,
				html("h3", { class: "font-semibold text-destructive-light-foreground" }, title),
				html("p", { class: "text-xs text-destructive-light-foreground/80" }, description),
			),
		),
		html("div", { class: "space-y-3" }, actionsHtml),
	)
}

/** Settings Shell */
export interface SettingsShellProps {
	readonly title?: string
	readonly description?: string
	readonly navItems?: readonly SettingsNavItem[]
	readonly activeNav?: string
	readonly variant?: "sidebar" | "tabs"
	readonly class?: string
}

export const SettingsShell = (
	props: SettingsShellProps,
	content: string,
): string => {
	const {
		title = "Settings",
		description = "Manage your account settings and preferences.",
		navItems = [],
		activeNav,
		variant = "sidebar",
		class: className,
	} = props

	// Navigation items
	const navItemsHtml = navItems
		.map((item) => {
			const isActive = item.id === activeNav
			return html(
				"a",
				{
					href: `#${item.id}`,
					class: cx(
						"flex items-center gap-3 px-3 py-2 rounded-md text-sm transition-colors",
						isActive
							? "bg-muted font-medium text-foreground"
							: "text-muted-foreground hover:text-foreground hover:bg-muted/50",
					),
					"aria-current": isActive ? "page" : undefined,
					"data-nav": item.id,
				},
				item.icon ? html("span", { class: "[&>svg]:size-4" }, item.icon) : "",
				item.label,
				item.badge
					? html(
							"span",
							{ class: "ml-auto text-xs bg-muted px-1.5 py-0.5 rounded" },
							item.badge,
						)
					: "",
			)
		})
		.join("")

	if (variant === "tabs") {
		// Tab navigation
		const tabs = html(
			"nav",
			{ class: "flex gap-4 border-b border-border mb-6" },
			...navItems.map((item) => {
				const isActive = item.id === activeNav
				return html(
					"a",
					{
						href: `#${item.id}`,
						class: cx(
							"flex items-center gap-2 px-1 pb-3 text-sm font-medium border-b-2 transition-colors",
							isActive
								? "border-primary text-foreground"
								: "border-transparent text-muted-foreground hover:text-foreground",
						),
						"data-nav": item.id,
					},
					item.label,
				)
			}),
		)

		return html(
			"div",
			{ class: cx("max-w-4xl mx-auto p-6", className) },
			html(
				"div",
				{ class: "mb-6" },
				html("h1", { class: "text-2xl font-semibold" }, title),
				html("p", { class: "text-muted-foreground" }, description),
			),
			tabs,
			content,
		)
	}

	// Sidebar navigation
	return html(
		"div",
		{ class: cx("flex gap-8 max-w-6xl mx-auto p-6", className) },
		// Sidebar
		html(
			"nav",
			{ class: "w-56 shrink-0 space-y-1" },
			html("h1", { class: "text-lg font-semibold mb-4" }, title),
			navItemsHtml,
		),
		// Content
		html(
			"div",
			{ class: "flex-1 min-w-0" },
			html(
				"div",
				{ class: "mb-6" },
				html("h2", { class: "text-xl font-semibold" }, activeNav ? navItems.find((n) => n.id === activeNav)?.label ?? title : title),
				description ? html("p", { class: "text-sm text-muted-foreground mt-1" }, description) : "",
			),
			content,
		),
	)
}

/** Settings Card (for grouped settings) */
export interface SettingsCardProps {
	readonly title: string
	readonly description?: string
	readonly class?: string
}

export const SettingsCard = (
	props: SettingsCardProps,
	...children: (string | null | undefined)[]
): string => {
	const { title, description, class: className } = props

	return Frame(
		{ class: className },
		FrameHeader(
			null,
			FrameTitle(null, title),
			description ? FrameDescription(null, description) : "",
		),
		FramePanel(
			{ class: "space-y-4" },
			...children,
		),
	)
}

/** Import Step Card (from settings-1) */
export interface ImportServiceProps {
	readonly id: string
	readonly name: string
	readonly logo: string
	readonly description?: string
	readonly status?: { label: string; variant: "info" | "warning" }
	readonly selected?: boolean
}

export interface ImportStepCardProps {
	readonly title?: string
	readonly services: readonly ImportServiceProps[]
	readonly maxSelections?: number
	readonly class?: string
}

export const ImportStepCard = (props: ImportStepCardProps): string => {
	const {
		title = "Import from other services",
		services,
		maxSelections = 2,
		class: className,
	} = props

	const servicesHtml = services
		.map((service) =>
			html(
				"button",
				{
					type: "button",
					class: cx(
						"relative flex flex-col items-start gap-3 p-4 rounded-lg border text-left transition-all",
						service.selected
							? "ring-2 ring-primary border-primary"
							: "border-border hover:border-primary/50",
					),
					"data-service": service.id,
					"aria-pressed": service.selected,
				},
				// Selection indicator
				html(
					"div",
					{
						class: cx(
							"absolute top-2.5 right-2.5 size-5 rounded-full border-2 flex items-center justify-center",
							service.selected
								? "bg-primary border-primary text-primary-foreground"
								: "border-muted-foreground/50",
						),
					},
					service.selected
						? `<svg class="size-3" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><polyline points="20 6 9 17 4 12"/></svg>`
						: "",
				),
				// Logo
				html(
					"div",
					{
						class: "size-11 rounded-lg bg-muted flex items-center justify-center [&>svg]:size-6 [&>img]:size-6",
					},
					service.logo,
				),
				// Name and status
				html(
					"div",
					{ class: "space-y-1" },
					html("span", { class: "font-medium" }, service.name),
					service.status
						? html(
								"span",
								{
									class: cx(
										"inline-flex items-center gap-1 text-xs",
										service.status.variant === "info"
											? "text-info"
											: "text-warning",
									),
								},
								service.status.label,
							)
						: "",
				),
				// Description
				service.description
					? html("p", { class: "text-xs text-muted-foreground" }, service.description)
					: "",
			),
		)
		.join("")

	return Frame(
		{ class: cx("max-w-4xl", className) },
		FrameHeader(null, FrameTitle(null, title)),
		FramePanel(
			null,
			html(
				"div",
				{ class: "grid gap-4 sm:grid-cols-2 md:grid-cols-3" },
				servicesHtml,
			),
		),
		FrameFooter(
			null,
			Button({ variant: "outline", "data-action": "back" }, "Back"),
			html("span", { class: "flex-1" }),
			Button(
				{ variant: "default", "data-action": "next" },
				`Next step (${services.filter((s) => s.selected).length})`,
			),
		),
	)
}
