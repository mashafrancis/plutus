import type { Html } from "effect/ui/html"
import type { View } from "effect/ui"
import { cn } from "../cn"
import { figureContent } from "../figures"
import { Icon, type IconName } from "../Icon"
import { Drawing } from "../lazy-drawing"
import { Button, buttonClass } from "../primitives/Button"
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "../primitives/Card"

export type TransactionType = "expense" | "income" | "transfer"

export const transactionBgClass = (type: string): string =>
	type === "income"
		? "bg-green-500/10 text-green-500"
		: type === "transfer"
			? "bg-blue-500/10 text-blue-500"
			: "bg-red-500/10 text-red-500"

export const transactionTextClass = (type: string): string =>
	type === "income" ? "text-green-500" : type === "transfer" ? "text-blue-500" : "text-red-500"

export const transactionIconName = (type: string): IconName =>
	type === "income" ? "arrow-up-right" : type === "transfer" ? "arrows-clockwise" : "arrow-down-right"

export const TransactionIcon = <M>(h: Html.H<M>, type: string, className?: string) =>
	Icon(h, { name: transactionIconName(type), className: cn("size-4", className) })

export const accountTypeIcon = (type: string): IconName => {
	switch (type) {
		case "savings":
			return "piggy-bank"
		case "cash":
			return "wallet"
		case "investment":
			return "trend-up"
		case "credit":
			return "credit-card"
		default:
			return "bank"
	}
}

export interface StatCardOptions<M> {
	readonly title: string
	readonly icon?: View.Content<M>
	readonly value: string
	readonly valueClassName?: string
	readonly caption?: string
	readonly captionClassName?: string
	readonly extra?: View.Content<M>
}

export const StatCard = <M>(h: Html.H<M>, options: StatCardOptions<M>) =>
	Card(h, {}, [
		CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
			CardTitle(h, {}, [options.title]),
			options.icon ?? null,
		]),
		CardContent(h, {}, [
			h.div.class(cn("text-kpi", options.valueClassName)).children(options.value),
			options.extra ?? null,
			options.caption
				? h.p.class(cn("text-muted-foreground text-caption", options.captionClassName)).children(...figureContent(h, options.caption))
				: null,
		]),
	])

export { PageSkeleton } from "./page-skeleton"

export const ErrorState = <M>(
	h: Html.H<M>,
	options: { readonly message: string; readonly onRetry: M },
) =>
	h.div
		.class("flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center")
		.children(
			Drawing(h, { name: "fraud-alert", animated: true, className: "w-28", title: "Something went wrong" }),
			h.p.class("text-muted-foreground text-sm").children(options.message),
			Button(h, { variant: "outline" }, [
				Icon(h, { name: "arrow-counter-clockwise" }),
				"Try again",
			]).on("click", options.onRetry),
		)

export const SectionTitle = <M>(h: Html.H<M>, title: string) =>
	h.h2.class("mb-4 text-title").children(title)

export const CardHeading = <M>(
	h: Html.H<M>,
	options: { readonly title: string; readonly description?: string },
) =>
	CardHeader(h, {}, [
		CardTitle(h, {}, [options.title]),
		options.description ? CardDescription(h, {}, [options.description]) : null,
	])

export const menuTriggerClass = buttonClass({ variant: "ghost", size: "icon" })

export const currencies = [
	{ value: "KES", label: "KES - Kenyan Shilling" },
	{ value: "USD", label: "USD - US Dollar" },
	{ value: "EUR", label: "EUR - Euro" },
	{ value: "GBP", label: "GBP - British Pound" },
	{ value: "JPY", label: "JPY - Japanese Yen" },
	{ value: "CAD", label: "CAD - Canadian Dollar" },
	{ value: "AUD", label: "AUD - Australian Dollar" },
	{ value: "CHF", label: "CHF - Swiss Franc" },
	{ value: "BRL", label: "BRL - Brazilian Real" },
	{ value: "INR", label: "INR - Indian Rupee" },
	{ value: "CNY", label: "CNY - Chinese Yuan" },
]

export const DialogFooterButtons = <M>(
	h: Html.H<M>,
	options: {
		readonly onCancel: M
		readonly submitLabel: string
		readonly pendingLabel: string
		readonly pending: boolean
		readonly destructive?: boolean
	},
) => [
	Button(h, { variant: "outline", type: "button" }, ["Cancel"]).on("click", options.onCancel),
	Button(
		h,
		{ type: "submit", disabled: options.pending, variant: options.destructive ? "destructive" : "default" },
		[options.pending ? options.pendingLabel : options.submitLabel],
	),
]

export const dialogFooterClass =
	"sticky bottom-0 z-10 -mx-4 mt-4 flex shrink-0 flex-col-reverse gap-2 border-t bg-background px-4 pt-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:flex-row md:justify-end md:rounded-b-xl md:pb-4"
