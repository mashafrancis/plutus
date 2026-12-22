/**
 * SubscriptionCard & SubscriptionCatalog Composites
 * 
 * Quick-action cards with progress bars and tabbed catalog with health rating,
 * following ReUI Pro's solution-billing-3 pattern.
 */
import { cx, html, formatCurrency, formatNumber } from "../primitives/html"
import { Badge } from "../primitives/Badge"
import { Button } from "../primitives/Button"
import { Frame, FrameHeader, FrameTitle, FrameDescription, FramePanel, FrameFooter } from "../primitives/Frame"
import { Progress } from "../primitives/Progress"
import { Separator } from "../primitives/Separator"
import { Avatar } from "../primitives/Avatar"
import { Tabs, type Tab } from "../primitives/Tabs"

/** Quick Action Card Props */
export interface QuickActionCardProps {
	readonly title: string
	readonly meta: readonly string[]
	readonly value: number | string
	readonly label: string
	readonly facts?: readonly { label: string; value: string; avatar?: string }[]
	readonly progress?: { value: number; max: number; label: string }
	readonly action?: { label: string; onClick?: string }
	readonly class?: string
}

export const QuickActionCard = (props: QuickActionCardProps): string => {
	const {
		title,
		meta,
		value,
		label,
		facts,
		progress,
		action,
		class: className,
	} = props

	// Meta line with separator
	const metaLine = meta.length > 0
		? html(
				"div",
				{ class: "flex items-center gap-2 text-xs text-muted-foreground" },
				...meta.flatMap((m, i) => [
					html("span", null, m),
					i < meta.length - 1 ? html("span", { class: "h-3 w-px bg-border" }) : "",
				]),
			)
		: ""

	// Facts with optional avatar
	const factsHtml = facts
		? html(
				"div",
				{ class: "grid grid-cols-2 gap-2 mt-2" },
				...facts.map((fact) =>
					html(
						"div",
						{ class: "flex items-center gap-2" },
						fact.avatar ? Avatar({ src: fact.avatar, size: "xs" }) : "",
						html(
							"div",
							{ class: "text-xs" },
							html("span", { class: "text-muted-foreground" }, fact.label),
							html("span", { class: "ml-1 font-medium" }, fact.value),
						),
					),
				),
			)
		: ""

	// Progress with label
	const progressHtml = progress
		? html(
				"div",
				{ class: "space-y-1" },
				html(
					"div",
					{ class: "flex items-center justify-between text-xs" },
					html("span", { class: "text-muted-foreground" }, progress.label),
					html(
						"span",
						{ class: "font-medium tabular-nums" },
						`${((progress.value / progress.max) * 100).toFixed(0)}%`,
					),
				),
				Progress({ value: progress.value, max: progress.max, size: "sm" }),
			)
		: ""

	// Action button
	const actionHtml = action
		? Button(
				{ variant: "outline", size: "sm", class: "w-full", "data-action": action.onClick },
				action.label,
			)
		: ""

	return Frame(
		{ dense: true, class: className },
		FramePanel(
			{ class: "gap-4 p-4" },
			html(
				"div",
				{ class: "flex items-start justify-between gap-2" },
				html("span", { class: "text-sm font-medium" }, title),
				Button(
					{ variant: "ghost", size: "icon-xs", "aria-label": "Info" },
					`<svg class="size-3.5 text-muted-foreground" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
				),
			),
			metaLine,
			html(
				"div",
				{ class: "mt-2" },
				html(
					"span",
					{ class: "text-2xl font-semibold tabular-nums" },
					typeof value === "number" ? formatCurrency(value) : value,
				),
				html("span", { class: "block text-xs text-muted-foreground mt-0.5" }, label),
			),
			factsHtml,
		),
		progress || action
			? FrameFooter(
					{ class: "p-2! gap-3" },
					progressHtml,
					actionHtml,
				)
			: "",
	)
}

/** Quick Actions Row */
export interface QuickActionsRowProps {
	readonly cards: readonly QuickActionCardProps[]
	readonly class?: string
}

export const QuickActionsRow = (props: QuickActionsRowProps): string => {
	const { cards, class: className } = props

	return html(
		"div",
		{
			class: cx(
				"grid auto-rows-fr gap-3 md:grid-cols-3",
				className,
			),
		},
		...cards.map((card) => QuickActionCard(card)),
	)
}

/** Subscription row for catalog */
export interface SubscriptionRowProps {
	readonly name: string
	readonly plan: string
	readonly health: number
	readonly healthMax?: number
	readonly status: "active" | "trial" | "expiring" | "cancelled"
	readonly renewalDate?: string
	readonly amount?: number
	readonly billingCycle?: string
}

/** Health rating (star display) */
const HealthRating = (value: number, max: number = 5): string => {
	const fullStars = Math.floor(value)
	const hasHalf = value % 1 >= 0.5
	const emptyStars = max - fullStars - (hasHalf ? 1 : 0)

	const starFull = `<svg class="size-4 text-warning fill-warning" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`
	const starEmpty = `<svg class="size-4 text-muted-foreground" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`
	const starHalf = `<svg class="size-4 text-warning" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><defs><linearGradient id="half"><stop offset="50%" stop-color="currentColor"/><stop offset="50%" stop-color="transparent"/></linearGradient></defs><polygon fill="url(#half)" stroke="currentColor" stroke-width="2" points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>`

	return html(
		"div",
		{ class: "flex items-center gap-0.5" },
		starFull.repeat(fullStars),
		hasHalf ? starHalf : "",
		starEmpty.repeat(emptyStars),
		html("span", { class: "ml-1.5 text-sm tabular-nums" }, value.toFixed(1)),
	)
}

const statusBadgeVariant: Record<SubscriptionRowProps["status"], string> = {
	active: "success-light",
	trial: "info-light",
	expiring: "warning-light",
	cancelled: "destructive-light",
}

const statusLabel: Record<SubscriptionRowProps["status"], string> = {
	active: "Active",
	trial: "Trial",
	expiring: "Expiring",
	cancelled: "Cancelled",
}

/** Subscription Catalog */
export interface SubscriptionCatalogProps {
	readonly title?: string
	readonly tabs?: readonly { id: string; label: string; count?: number }[]
	readonly activeTab?: string
	readonly subscriptions: readonly SubscriptionRowProps[]
	readonly class?: string
}

export const SubscriptionCatalog = (props: SubscriptionCatalogProps): string => {
	const {
		title = "Subscriptions",
		tabs,
		activeTab,
		subscriptions,
		class: className,
	} = props

	// Tab counts
	const tabItems: Tab[] = tabs?.map((t) => ({
		id: t.id,
		label: t.label,
		count: t.count,
	})) ?? []

	// Header with tabs
	const tabsHtml = tabs && tabs.length > 0
		? html(
				"div",
				{ class: "border-b border-border" },
				Tabs({ tabs: tabItems, activeTab: activeTab ?? tabs[0].id, variant: "line" }),
			)
		: ""

	// Subscription rows as simple table
	const rows = subscriptions
		.map((sub) =>
			html(
				"tr",
				{ class: "border-b border-border hover:bg-muted/50" },
				html("td", { class: "py-3 px-4" }, html("span", { class: "font-medium" }, sub.name)),
				html("td", { class: "py-3 px-4 text-muted-foreground" }, sub.plan),
				html("td", { class: "py-3 px-4" }, HealthRating(sub.health, sub.healthMax)),
				html(
					"td",
					{ class: "py-3 px-4" },
					Badge({ variant: statusBadgeVariant[sub.status] as never }, statusLabel[sub.status]),
				),
				html(
					"td",
					{ class: "py-3 px-4 text-right" },
					sub.renewalDate
						? html(
								"div",
								{ class: "flex items-center justify-end gap-2" },
								html("span", { class: "text-sm text-muted-foreground" }, sub.renewalDate),
								sub.status === "expiring"
									? Badge({ variant: "warning-light", size: "sm" }, "Soon")
									: "",
							)
						: "—",
				),
				html(
					"td",
					{ class: "py-3 px-4 text-right tabular-nums" },
					sub.amount !== undefined
						? html(
								"div",
								null,
								html("span", { class: "font-medium" }, formatCurrency(sub.amount)),
								sub.billingCycle
									? html("span", { class: "text-xs text-muted-foreground" }, `/${sub.billingCycle}`)
									: "",
							)
						: "—",
				),
			),
		)
		.join("")

	const table = html(
		"table",
		{ class: "w-full" },
		html(
			"thead",
			null,
			html(
				"tr",
				{ class: "border-b border-border bg-muted/50" },
				html("th", { class: "py-2 px-4 text-left text-xs font-medium text-muted-foreground" }, "Name"),
				html("th", { class: "py-2 px-4 text-left text-xs font-medium text-muted-foreground" }, "Plan"),
				html("th", { class: "py-2 px-4 text-left text-xs font-medium text-muted-foreground" }, "Health"),
				html("th", { class: "py-2 px-4 text-left text-xs font-medium text-muted-foreground" }, "Status"),
				html("th", { class: "py-2 px-4 text-right text-xs font-medium text-muted-foreground" }, "Renewal"),
				html("th", { class: "py-2 px-4 text-right text-xs font-medium text-muted-foreground" }, "Amount"),
			),
		),
		html("tbody", null, rows),
	)

	return Frame(
		{ dense: true, class: className },
		FrameHeader(
			null,
			FrameTitle(null, title),
			FrameDescription(null, `${subscriptions.length} subscriptions`),
		),
		tabsHtml,
		FramePanel({ noPadding: true }, table),
	)
}
