import type { Html } from "effect/ui/html"
import { Card, CardContent, CardHeader, CardTitle } from "../primitives/Card"
import { Page, PageHeader } from "../primitives/EmptyState"
import { Skeleton } from "../primitives/Skeleton"

export type SkeletonPage =
	| "dashboard"
	| "transactions"
	| "accounts"
	| "account"
	| "insights"
	| "budgets"
	| "categories"
	| "quick-add"
	| "subscriptions"
	| "investments"
	| "goals"
	| "settings"

const stat = <M>(h: Html.H<M>, title: string, caption = true) =>
	Card(h, {}, [
		CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
			CardTitle(h, {}, [title]),
			Skeleton(h, "size-4"),
		]),
		CardContent(h, {}, [Skeleton(h, "h-[1.5625rem] w-32"), caption ? Skeleton(h, "mt-2 h-3 w-24") : null]),
	])

const rows = <M>(h: Html.H<M>, count: number, height: string) =>
	h.div
		.class("flex flex-col gap-4")
		.children(
			Array.from({ length: count }, (_, index) =>
				h.div
					.key(String(index))
					.class(`flex ${height} items-center gap-4`)
					.children(Skeleton(h, "size-9 rounded-full"), Skeleton(h, "h-4 flex-1"), Skeleton(h, "h-4 w-16")),
			),
		)

const headerAction = <M>(h: Html.H<M>) => Skeleton(h, "h-11 w-32 lg:h-8")

export const PopoverSkeleton = <M>(h: Html.H<M>) =>
	h.div
		.attrs({ role: "status", "aria-label": "Loading" })
		.class("flex flex-col")
		.children(
			Array.from({ length: 4 }, (_, index) =>
				h.div
					.key(String(index))
					.class("flex gap-3 border-b px-4 py-3 last:border-0")
					.children(
						Skeleton(h, "size-8 shrink-0 rounded-full"),
						h.div.class("flex min-w-0 flex-1 flex-col gap-2").children(Skeleton(h, "h-4 w-40"), Skeleton(h, "h-3 w-24")),
					),
			),
		)

export const PageSkeleton = <M>(h: Html.H<M>, options: { readonly page?: SkeletonPage } = {}) => {
	const page = options.page ?? "dashboard"
	if (page === "dashboard") {
		return Page(h, [
			h.div
				.class("flex items-center justify-between")
				.children(h.h1.class("text-page").children("Dashboard"), Skeleton(h, "h-5 w-24")),
			h.div.class("flex min-h-11 flex-wrap items-center gap-2 lg:min-h-8").children(Skeleton(h, "h-11 w-28 lg:h-8"), Skeleton(h, "h-11 w-36 lg:h-8")),
			h.div.class("grid gap-4 md:grid-cols-2 lg:grid-cols-4").children(
				stat(h, "Total Balance"),
				stat(h, "Income"),
				stat(h, "Expenses"),
				stat(h, "Net Change", false),
			),
			h.div.class("grid gap-4 lg:grid-cols-7").children(
				Card(h, { className: "lg:col-span-3" }, [
					CardHeader(h, {}, [CardTitle(h, {}, ["Spending by Category"])]),
					CardContent(h, {}, [
						h.div.class("flex h-[200px] items-center justify-center").children(Skeleton(h, "size-[200px] rounded-full")),
						h.div.class("mt-4 flex flex-col gap-2").children(
							Skeleton(h, "h-4 w-24"),
							Skeleton(h, "h-5 w-full"),
						),
					]),
				]),
				Card(h, { className: "lg:col-span-4" }, [
					CardHeader(h, {}, [CardTitle(h, {}, ["Recent Transactions"])]),
					CardContent(h, {}, [h.div.class("h-[300px] overflow-hidden").children(rows(h, 5, "min-h-11"))]),
				]),
			),
			h.div.class("grid gap-4 md:grid-cols-2").children(
				Card(h, {}, [
					CardHeader(h, {}, [CardTitle(h, {}, ["Accounts"])]),
					CardContent(h, {}, [rows(h, 1, "min-h-11")]),
				]),
				Card(h, {}, [
					CardHeader(h, {}, [CardTitle(h, {}, ["Upcoming Renewals"])]),
					CardContent(h, {}, [rows(h, 1, "min-h-11")]),
				]),
			),
			Card(h, {}, [
				CardHeader(h, {}, [CardTitle(h, {}, ["Cash Flow"])]),
				CardContent(h, {}, [Skeleton(h, "h-[240px] w-full")]),
			]),
		])
	}
	if (page === "transactions") {
		return Page(h, [
			PageHeader(h, { title: "Transactions", action: headerAction(h) }),
			Card(h, {}, [
				CardHeader(h, {}, [
					h.div.class("flex flex-wrap items-center gap-3").children(Skeleton(h, "h-11 min-w-48 flex-1 lg:h-8"), Skeleton(h, "h-11 w-56 lg:h-8")),
					h.div.class("grid gap-3 pt-4 sm:grid-cols-2 lg:grid-cols-5").children(
						Skeleton(h, "h-11 w-full lg:h-8"),
						Skeleton(h, "h-11 w-full lg:h-8"),
						Skeleton(h, "h-11 w-full lg:h-8"),
						Skeleton(h, "h-11 w-full lg:h-8"),
						Skeleton(h, "h-11 w-full lg:h-8"),
					),
				]),
				CardContent(h, {}, [
					h.div.class("flex flex-col gap-4").children(
						h.div.class("flex items-center justify-between py-2").children(Skeleton(h, "h-5 w-28"), Skeleton(h, "h-4 w-16")),
						rows(h, 6, "min-h-11"),
					),
				]),
			]),
		])
	}
	if (page === "accounts") {
		return Page(h, [
			PageHeader(h, { title: "Accounts", action: headerAction(h) }),
			stat(h, "Total Balance", false),
			h.div.children(
				h.h2.class("mb-4 text-title").children("Active Accounts"),
				h.div.class("grid gap-4 md:grid-cols-2 lg:grid-cols-3").children(
					Card(h, {}, [CardHeader(h, {}, [Skeleton(h, "h-5 w-40")]), CardContent(h, {}, [Skeleton(h, "h-7 w-28")])]),
					Card(h, {}, [CardHeader(h, {}, [Skeleton(h, "h-5 w-32")]), CardContent(h, {}, [Skeleton(h, "h-7 w-28")])]),
				),
			),
		])
	}
	if (page === "account") {
		return Page(h, [
			Skeleton(h, "h-11 w-36"),
			h.div
				.class("flex items-center justify-between gap-4")
				.children(Skeleton(h, "h-[45px] w-56 lg:h-[23px]"), Skeleton(h, "size-10 rounded-full")),
			h.div.class("grid gap-4 md:grid-cols-3").children(
				stat(h, "Current Balance", false),
				stat(h, "Income", false),
				stat(h, "Expenses", false),
			),
			Card(h, {}, [
				CardHeader(h, {}, [CardTitle(h, {}, ["Balance History"])]),
				CardContent(h, {}, [Skeleton(h, "h-[220px] w-full")]),
			]),
			Card(h, {}, [
				CardHeader(h, {}, [CardTitle(h, {}, ["Transactions"])]),
				CardContent(h, {}, [rows(h, 2, "min-h-11")]),
			]),
		])
	}
	if (page === "insights") {
		return Page(h, [
			PageHeader(h, { title: "Insights" }),
			h.div.class("flex min-h-11 flex-wrap items-center gap-3 lg:min-h-8").children(
				Skeleton(h, "h-11 w-64 lg:h-8"),
				Skeleton(h, "h-11 w-44 lg:h-8"),
				Skeleton(h, "h-11 w-48 lg:h-8"),
			),
			h.div.class("grid gap-3 sm:grid-cols-3").children(
				Card(h, { className: "gap-1 px-4" }, [Skeleton(h, "h-4 w-20"), Skeleton(h, "h-7 w-28")]),
				Card(h, { className: "gap-1 px-4" }, [Skeleton(h, "h-4 w-16"), Skeleton(h, "h-7 w-28")]),
				Card(h, { className: "gap-1 px-4" }, [Skeleton(h, "h-4 w-20"), Skeleton(h, "h-7 w-28")]),
			),
			Card(h, {}, [
				CardHeader(h, {}, [CardTitle(h, {}, ["Net worth"]), Skeleton(h, "h-5 w-48")]),
				CardContent(h, {}, [Skeleton(h, "h-[200px] w-full")]),
			]),
			Card(h, {}, [
				CardHeader(h, {}, [CardTitle(h, {}, ["Spending"])]),
				CardContent(h, {}, [Skeleton(h, "h-[220px] w-full")]),
			]),
		])
	}
	if (page === "budgets") {
		return Page(h, [
			PageHeader(h, { title: "Budgets", action: headerAction(h) }),
			Card(h, {}, [
				CardHeader(h, {}, [CardTitle(h, {}, ["Overall budget"]), Skeleton(h, "mt-1 h-4 w-40")]),
				CardContent(h, {}, [
					h.div.class("grid gap-6 md:grid-cols-[200px_1fr] md:items-center").children(
						h.div.class("flex justify-center").children(Skeleton(h, "size-[160px] rounded-full")),
						h.div.class("flex flex-col gap-3").children(Skeleton(h, "h-4 w-full"), Skeleton(h, "h-7 w-40")),
					),
				]),
			]),
			Card(h, {}, [
				CardHeader(h, {}, [Skeleton(h, "h-5 w-32")]),
				CardContent(h, {}, [Skeleton(h, "h-2 w-full"), Skeleton(h, "mt-3 h-4 w-40")]),
			]),
		])
	}
	if (page === "categories") {
		return Page(h, [
			PageHeader(h, { title: "Categories", action: headerAction(h) }),
			Skeleton(h, "h-8 w-48"),
			Card(h, {}, [
				CardContent(h, { className: "pt-4" }, [
					h.div.class("flex flex-col").children(
						Array.from({ length: 6 }, (_, index) =>
							h.div
								.key(String(index))
								.class("flex items-center gap-3 py-2")
								.children(Skeleton(h, "size-10 rounded-full"), Skeleton(h, "h-11 flex-1")),
						),
					),
				]),
			]),
		])
	}
	if (page === "quick-add") {
		return Page(h, [
			PageHeader(h, {
				title: "Quick Add",
				description: "Save up to 4 templates and log them with one tap from the Dashboard",
				action: headerAction(h),
			}),
			h.div.class("grid gap-4 sm:grid-cols-2").children(
				Card(h, {}, [CardHeader(h, {}, [Skeleton(h, "h-5 w-32"), Skeleton(h, "h-4 w-48")]), CardContent(h, {}, [Skeleton(h, "h-7 w-24")])]),
				Card(h, {}, [CardHeader(h, {}, [Skeleton(h, "h-5 w-28"), Skeleton(h, "h-4 w-40")]), CardContent(h, {}, [Skeleton(h, "h-7 w-24")])]),
			),
		])
	}
	if (page === "subscriptions") {
		return Page(h, [
			PageHeader(h, { title: "Subscriptions", action: headerAction(h) }),
			h.div.class("grid gap-4 md:grid-cols-3").children(
				stat(h, "Monthly Cost", false),
				stat(h, "Active", false),
				stat(h, "Paused", false),
			),
			Card(h, {}, [
				CardHeader(h, {}, [CardTitle(h, {}, ["All Subscriptions"])]),
				CardContent(h, {}, [rows(h, 4, "py-3")]),
			]),
		])
	}
	if (page === "investments") {
		return Page(h, [
			PageHeader(h, { title: "Investments", action: headerAction(h) }),
			h.div.class("grid gap-4 md:grid-cols-3").children(
				stat(h, "Total Value"),
				stat(h, "Total Gain/Loss"),
				stat(h, "Holdings", false),
			),
			h.div.class("grid gap-4 lg:grid-cols-7").children(
				Card(h, { className: "lg:col-span-4" }, [
					CardHeader(h, {}, [CardTitle(h, {}, ["Portfolio Value"]), h.p.class("text-muted-foreground text-sm").children("Value over the last 30 days")]),
					CardContent(h, {}, [Skeleton(h, "h-[220px] w-full")]),
				]),
				Card(h, { className: "lg:col-span-3" }, [
					CardHeader(h, {}, [CardTitle(h, {}, ["Allocation"]), h.p.class("text-muted-foreground text-sm").children("Value by investment type")]),
					CardContent(h, { className: "flex justify-center" }, [Skeleton(h, "size-[200px] rounded-full")]),
				]),
			),
		])
	}
	if (page === "goals") {
		return Page(h, [
			PageHeader(h, { title: "Goals", action: headerAction(h) }),
			Card(h, {}, [
				CardHeader(h, { className: "flex flex-row items-center justify-between pb-2" }, [
					CardTitle(h, {}, ["Overall Progress"]),
					Skeleton(h, "size-4"),
				]),
				CardContent(h, { className: "flex flex-col gap-4 sm:flex-row sm:items-center" }, [
					h.div.class("flex-1").children(Skeleton(h, "h-7 w-48"), Skeleton(h, "mt-2 h-1 w-full"), Skeleton(h, "mt-1 h-3 w-40")),
					Skeleton(h, "size-[120px] rounded-full"),
				]),
			]),
			Card(h, {}, [CardHeader(h, {}, [Skeleton(h, "h-5 w-36")]), CardContent(h, {}, [Skeleton(h, "h-2 w-full"), Skeleton(h, "mt-3 h-4 w-32")])]),
		])
	}
	return Page(h, [
		PageHeader(h, { title: "Settings" }),
		...Array.from({ length: 4 }, (_, index) =>
			Card(h, {}, [
				CardHeader(h, {}, [Skeleton(h, "h-5 w-32"), Skeleton(h, "h-4 w-64")]),
				CardContent(h, {}, [
					h.div.class("flex items-center justify-between").children(Skeleton(h, "h-4 w-32"), Skeleton(h, "h-8 w-[200px]")),
				]),
			]).key(String(index)),
		),
	])
}
