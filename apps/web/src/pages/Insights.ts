import { Effect, Schema, Stream } from "effect"
import type { View } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	accounts,
	insights,
	transactions,
	type Account,
	type Insights,
	type PeriodKind,
	type Transaction,
} from "../data/client"
import { cn } from "../kit/cn"
import { figureContent } from "../kit/figures"
import { formatCurrency, formatDate } from "../kit/format"
import { Icon } from "../kit/Icon"
import { CategoryGlyph } from "../kit/category-icon"
import { Drawing, drawingReadySubscription } from "../kit/lazy-drawing"
import { AreaChart, Area, Line } from "../kit/charts/AreaChart"
import { BarChart, Bar } from "../kit/charts/BarChart"
import { ChartTooltip } from "../kit/charts/ChartTooltip"
import { Grid } from "../kit/charts/Grid"
import { RingChart, Ring, RingCenter } from "../kit/charts/RingChart"
import { BarXAxis, XAxis, YAxis } from "../kit/charts/axes"
import { ShareBar } from "../kit/charts/ShareBar"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { NativeSelect, TabsView } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Input } from "../kit/primitives/Input"
import { Skeleton } from "../kit/primitives/Skeleton"
import { ErrorState, PageSkeleton } from "../kit/composites/shared"
import { addDays, isDateOnly, shiftPeriod } from "@plutus/db/period"
import { attempt, loading, loadStream, valueOf, type Loaded } from "./data"

interface InsightsData {
	readonly insights: Insights
	readonly accounts: ReadonlyArray<Account>
	readonly cashflow: ReadonlyArray<{ label: string; income: number; spent: number }>
	readonly accountId: string
}

type View = "expense" | "income" | "transfer"
type Sheet = "none" | "categories" | "accounts" | "largest" | "recurring" | "transfers" | "cashflow" | "pace" | "category" | "bucket"

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	kind: Schema.Literals(["week", "month", "quarter", "year", "custom"]),
	anchor: Schema.String,
	customStart: Schema.String,
	customEnd: Schema.String,
	accountId: Schema.String,
	view: Schema.Literals(["expense", "income", "transfer"]),
	sheet: Schema.String,
	sheetId: Schema.NullOr(Schema.String),
	bucketTransactions: Schema.NullOr(Schema.Unknown),
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Loaded: { result: Schema.Unknown, key: Schema.String },
	Retry: {},
	KindChanged: { kind: Schema.String },
	Step: { direction: Schema.Number },
	AccountChanged: { value: Schema.String },
	ViewChanged: { view: Schema.String },
	CustomChanged: { name: Schema.String, value: Schema.String },
	OpenSheet: { sheet: Schema.String, id: Schema.NullOr(Schema.String) },
	CloseSheet: {},
	OpenBucket: { index: Schema.Number },
	BucketLoaded: { transactions: Schema.Unknown },
	DrawingReady: {},
})
type Message = typeof Message.Type

const localToday = (): string => {
	const now = new Date()
	return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export const readInsightsSearch = (search: string, today: string) => {
	const params = new URLSearchParams(search)
	const kindParam = params.get("kind")
	const kind: Model["kind"] =
		kindParam === "week" || kindParam === "quarter" || kindParam === "year" || kindParam === "custom"
			? kindParam
			: "month"
	const viewParam = params.get("view")
	const view: View = viewParam === "income" || viewParam === "transfer" ? viewParam : "expense"
	const anchor = params.get("anchor")
	const start = params.get("start")
	const end = params.get("end")
	return {
		kind,
		anchor: anchor && isDateOnly(anchor) ? anchor : today,
		customStart: start && isDateOnly(start) ? start : addDays(today, -13),
		customEnd: end && isDateOnly(end) ? end : today,
		accountId: params.get("account") ?? "",
		view,
	}
}

export const insightsSearchQuery = (
	model: {
		readonly kind: string
		readonly anchor: string
		readonly customStart: string
		readonly customEnd: string
		readonly accountId: string
		readonly view: string
	},
	today: string,
) => {
	const params = new URLSearchParams()
	if (model.kind !== "month") params.set("kind", model.kind)
	if (model.kind !== "custom" && model.anchor !== today) params.set("anchor", model.anchor)
	if (model.kind === "custom") {
		params.set("start", model.customStart)
		params.set("end", model.customEnd)
	}
	if (model.accountId) params.set("account", model.accountId)
	if (model.view !== "expense") params.set("view", model.view)
	return params.toString()
}

const insightsFromSearch = () => {
	if (typeof window === "undefined") return readInsightsSearch("", localToday())
	return readInsightsSearch(window.location.search, localToday())
}

const writeInsightsSearch = (model: {
	readonly kind: string
	readonly anchor: string
	readonly customStart: string
	readonly customEnd: string
	readonly accountId: string
	readonly view: string
}) => {
	if (typeof window === "undefined") return
	const query = insightsSearchQuery(model, localToday())
	const next = query ? `/insights?${query}` : "/insights"
	if (`${window.location.pathname}${window.location.search}` !== next) {
		window.history.replaceState(window.history.state, "", next)
	}
}

const loadInsightsData = async (args: {
	readonly kind: string
	readonly anchor: string
	readonly customStart: string
	readonly customEnd: string
	readonly accountId: string
	readonly view: string
}): Promise<InsightsData> => {
	const kind = args.kind as PeriodKind
	const custom = kind === "custom"
	const requestedAccountId = args.accountId || undefined
	const [accountResult, resultGuess, cashflowGuess] = await Promise.all([
		accounts.list(),
		insights.get({
			kind,
			anchor: custom ? args.customStart : args.anchor || undefined,
			end: custom ? args.customEnd : undefined,
			accountId: requestedAccountId,
			view: args.view as View,
		}),
		insights.cashflow({
			kind: custom || kind === "day" ? "month" : kind,
			anchor: custom ? args.customEnd : args.anchor || undefined,
			accountId: requestedAccountId,
			periods: 12,
		}),
	])
	const accountId = accountResult.accounts.some((account) => account.id === args.accountId) ? args.accountId : ""
	if (accountId === args.accountId) {
		return { insights: resultGuess.insights, accounts: accountResult.accounts, cashflow: cashflowGuess.cashflow.points, accountId }
	}
	const [result, cashflow] = await Promise.all([
		insights.get({
			kind,
			anchor: custom ? args.customStart : args.anchor || undefined,
			end: custom ? args.customEnd : undefined,
			accountId: undefined,
			view: args.view as View,
		}),
		insights.cashflow({
			kind: custom || kind === "day" ? "month" : kind,
			anchor: custom ? args.customEnd : args.anchor || undefined,
			accountId: undefined,
			periods: 12,
		}),
	])
	return { insights: result.insights, accounts: accountResult.accounts, cashflow: cashflow.cashflow.points, accountId }
}

const loadArgs = (model: Model) => ({
	kind: model.kind,
	anchor: model.anchor,
	customStart: model.customStart,
	customEnd: model.customEnd,
	accountId: model.accountId,
	view: model.view,
})

const loadKey = (model: {
	readonly kind: string
	readonly anchor: string
	readonly customStart: string
	readonly customEnd: string
	readonly accountId: string
	readonly view: string
}) => [model.kind, model.anchor, model.customStart, model.customEnd, model.accountId, model.view].join("|")

const Load = Command.make(
	"LoadInsights",
	{
		args: {
			kind: Schema.String,
			anchor: Schema.String,
			customStart: Schema.String,
			customEnd: Schema.String,
			accountId: Schema.String,
			view: Schema.String,
		},
	},
	(args) =>
		attempt(() => loadInsightsData(args)).pipe(
			Effect.map((result) => Message.Loaded({ result, key: loadKey(args) })),
		),
)

const endOfDayIso = (day: string) => `${day}T23:59:59.999Z`

const LoadBucket = Command.make(
	"LoadBucketTransactions",
	{ args: { start: Schema.String, end: Schema.String, accountId: Schema.String, view: Schema.String, categoryId: Schema.String } },
	({ start, end, accountId, view, categoryId }) =>
		Effect.promise(async () => {
			try {
				const result = await transactions.list({
					startDate: `${start}T00:00:00.000Z`,
					endDate: endOfDayIso(addDays(end, -1)),
					accountId: accountId || undefined,
					categoryId: categoryId || undefined,
					type: view === "income" || view === "transfer" || view === "expense" ? view : undefined,
					limit: 200,
				})
				return Message.BucketLoaded({ transactions: result.transactions })
			} catch {
				return Message.BucketLoaded({ transactions: [] })
			}
		}),
)

const kinds: ReadonlyArray<{ value: PeriodKind; label: string }> = [
	{ value: "week", label: "Week" },
	{ value: "month", label: "Month" },
	{ value: "quarter", label: "Quarter" },
	{ value: "year", label: "Year" },
	{ value: "custom", label: "Custom" },
]

const changePill = (
	h: Html.H<Message>,
	percent: number | null,
	previousLabel: string,
	lowerIsBetter: boolean,
) => {
	if (percent === null) {
		return h.span.class("text-muted-foreground text-xs").children(`No ${previousLabel} to compare`)
	}
	if (percent === 0) {
		return h.span.class("text-muted-foreground text-xs").children(`Same as ${previousLabel}`)
	}
	const good = lowerIsBetter ? percent < 0 : percent > 0
	return h.span
		.class(cn("text-xs", good ? "text-green-600" : "text-red-600"))
		.children(...figureContent(h, `${percent > 0 ? "up" : "down"} ${Math.abs(percent)}% vs ${previousLabel}`))
}

const cardButton = (
	h: Html.H<Message>,
	options: { title: string; description?: string; sheet: Sheet; id?: string },
	content: ReadonlyArray<View.Content<Message>>,
) =>
	h.button
		.attrs({
			type: "button",
			class:
				"rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
			"aria-label": `Open ${options.title} details`,
		})
		.on("click", Message.OpenSheet({ sheet: options.sheet, id: options.id ?? null }))
		.children(
			Card(h, { className: "h-full gap-3 overflow-visible px-4 transition-colors hover:bg-muted/40" }, [
				h.div.class("flex items-start justify-between gap-2").children(
					h.div.children(
						h.p.class("text-title").children(options.title),
						options.description ? h.p.class("text-muted-foreground text-sm").children(...figureContent(h, options.description)) : null,
					),
					Icon(h, { name: "caret-right", className: "size-3 text-muted-foreground" }),
				),
				...content,
			]),
		)

const listRow = (
	h: Html.H<Message>,
	key: string,
	left: ReturnType<typeof h.span> | string | ReadonlyArray<unknown>,
	right: string,
	detail?: string,
) =>
	h.div
		.key(key)
		.class("flex min-h-11 items-center justify-between gap-3 border-b py-2 last:border-0")
		.children(
			h.div.class("flex min-w-0 items-center gap-2").children(left as never),
			h.div.class("text-right").children(
				h.p.class("whitespace-nowrap text-sm font-mono tabular-nums").children(right),
				detail ? h.p.class("text-muted-foreground text-xs").children(...figureContent(h, detail)) : null,
			),
		)

const categoryDot = (h: Html.H<Message>, color: string) =>
	h.span.attrs({
		class: "size-2.5 shrink-0 rounded-full",
		style: `background-color: ${/^#[0-9a-f]{3,8}$/i.test(color) ? color : "var(--muted-foreground)"}`,
		"aria-hidden": "true",
	})

export const InsightsPage = Html.component({
	name: "InsightsPage",
	model: Model,
	message: Message,
}).make({
	init: () => {
		const fromUrl = insightsFromSearch()
		return {
			data: loading<InsightsData>(),
			kind: fromUrl.kind,
			anchor: fromUrl.anchor,
			customStart: fromUrl.customStart,
			customEnd: fromUrl.customEnd,
			accountId: fromUrl.accountId,
			view: fromUrl.view,
			sheet: "none",
			sheetId: null,
			bucketTransactions: null,
			drawingEpoch: 0,
		}
	},
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Loaded: ($, { result, key }) => {
			if (key !== loadKey($.model)) return $.model
			const data = valueOf(result as Loaded<InsightsData>)
			const accountId = data ? data.accountId : $.model.accountId
			writeInsightsSearch({ ...$.model, accountId })
			return $.evolve({ data: result as Loaded<InsightsData>, accountId })
		},
		Retry: ($) => $.evolve({ data: loading<InsightsData>() }).run(Load.make(loadArgs($.model))),
		KindChanged: ($, { kind }) => {
			const next = kinds.find((item) => item.value === kind)?.value ?? "month"
			const model = { ...$.model, kind: next as Model["kind"], anchor: localToday(), sheet: "none" as const }
			writeInsightsSearch(model)
			return $.evolve({ kind: model.kind, anchor: model.anchor, sheet: "none" }).run(
				Load.make({ ...loadArgs($.model), kind: next, anchor: localToday() }),
			)
		},
		Step: ($, { direction }) => {
			const data = valueOf($.model.data as Loaded<InsightsData>)
			if ($.model.kind === "custom") {
				const length = Math.max(1, Math.round((Date.parse($.model.customEnd) - Date.parse($.model.customStart)) / 86_400_000) + 1)
				const customStart = addDays($.model.customStart, length * direction)
				const customEnd = addDays($.model.customEnd, length * direction)
				writeInsightsSearch({ ...$.model, customStart, customEnd })
				return $.evolve({ customStart, customEnd }).run(Load.make({ ...loadArgs($.model), customStart, customEnd }))
			}
			// The day before the period starts is inside the previous period, and
			// the exclusive end is the first day of the next one, whatever the
			// week and month start settings are.
			const anchor = data
				? direction < 0
					? addDays(data.insights.period.start, -1)
					: data.insights.period.end
				: shiftPeriod(
						{ kind: $.model.kind, start: $.model.anchor, end: addDays($.model.anchor, 1) },
						direction < 0 ? -1 : 1,
					).start
			if (anchor > localToday() && direction > 0) return $.model
			writeInsightsSearch({ ...$.model, anchor })
			return $.evolve({ anchor }).run(Load.make({ ...loadArgs($.model), anchor }))
		},
		AccountChanged: ($, { value }) => {
			writeInsightsSearch({ ...$.model, accountId: value })
			return $.evolve({ accountId: value }).run(Load.make({ ...loadArgs($.model), accountId: value }))
		},
		ViewChanged: ($, { view }) => {
			const next: View = view === "income" || view === "transfer" ? view : "expense"
			writeInsightsSearch({ ...$.model, view: next })
			return $.evolve({ view: next }).run(Load.make({ ...loadArgs($.model), view: next }))
		},
		CustomChanged: ($, { name, value }) => {
			const next = name === "customStart" ? { customStart: value } : { customEnd: value }
			const merged = { ...loadArgs($.model), ...next }
			writeInsightsSearch({ ...$.model, ...next })
			if (!merged.customStart || !merged.customEnd) return $.evolve(next)
			return $.evolve(next).run(Load.make(merged))
		},
		OpenSheet: ($, { sheet, id }) => $.evolve({ sheet, sheetId: id }),
		CloseSheet: ($) => $.evolve({ sheet: "none", sheetId: null, bucketTransactions: null }),
		OpenBucket: ($, { index }) => {
			const data = valueOf($.model.data as Loaded<InsightsData>)
			const bucket = data?.insights.buckets[index]
			if (!bucket || !data) return $.model
			return $.evolve({ sheet: "bucket", sheetId: String(index), bucketTransactions: null }).run(
				LoadBucket.make({
					start: bucket.start,
					end: bucket.end,
					accountId: $.model.accountId,
					view: data.insights.view,
					categoryId: "",
				}),
			)
		},
		BucketLoaded: ($, { transactions: rows }) => $.evolve({ bucketTransactions: rows }),
	},
	subscriptions: ({ model }) => [
		drawingReadySubscription(Message.DrawingReady()),
		Subscription.make(
			"insights-data",
			loadKey(model),
			() => loadStream(
				() => loadInsightsData(loadArgs(model)),
				["transactions", "accounts", "categories", "subscriptions", "goals", "user_settings"],
			).pipe(Stream.map((result) => Message.Loaded({ result, key: loadKey(model) }))),
		),
	],
	view: (h, model) => {
		const data = valueOf(model.data as Loaded<InsightsData>)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, { message: "We couldn't load your insights.", onRetry: Message.Retry() })
			}
			return PageSkeleton(h, { cards: 3, subtitle: false })
		}

		const result = data.insights
		const currency = result.currency
		const fmt = (value: number) => formatCurrency(value, currency)
		const viewLabel = result.view === "income" ? "Income" : result.view === "transfer" ? "Transfers" : "Spending"
		const atLatest = result.period.isCurrent || result.period.end > localToday()
		const selectedCategory = result.categories.find((category) => category.categoryId === model.sheetId)
		const bucketIndex = model.sheetId === null ? -1 : Number(model.sheetId)
		const bucket = result.buckets[bucketIndex]
		const bucketRows = (model.bucketTransactions as Transaction[] | null) ?? null

		const tiles: ReadonlyArray<{ view: View; label: string; value: number; tone: string }> = [
			{ view: "expense", label: "Spent", value: result.totals.spent, tone: "text-red-500" },
			{ view: "income", label: "Income", value: result.totals.income, tone: "text-green-500" },
			{ view: "transfer", label: "Transfers", value: result.totals.transfers, tone: "text-blue-500" },
		]

		const sheetTitle =
			model.sheet === "categories"
				? `${result.view === "income" ? "Income" : "Spending"} by category`
				: model.sheet === "category"
					? (selectedCategory?.name ?? "Category")
					: model.sheet === "accounts"
						? "By account"
						: model.sheet === "largest"
							? result.view === "income" ? "Largest income" : "Largest expenses"
							: model.sheet === "recurring"
								? "Recurring"
								: model.sheet === "transfers"
									? "Transfers"
									: model.sheet === "cashflow"
										? "Cash flow"
										: model.sheet === "pace"
											? "Goals and debts"
											: model.sheet === "bucket"
												? bucket
													? `${formatDate(`${bucket.start}T12:00:00Z`)} – ${formatDate(`${addDays(bucket.end, -1)}T12:00:00Z`)}`
													: "Transactions"
												: ""

		const sheetContent = (() => {
			switch (model.sheet) {
				case "categories":
					return h.div.class("flex flex-col gap-4").children(
						h.div.class("flex justify-center").children(
							RingChart(h, {
								arc: 0.7,
								size: 180,
								strokeWidth: 16,
								data: [{ label: "Top category", value: result.categories[0]?.percentage ?? 0, maxValue: 100, color: result.categories[0]?.color }],
								formatValue: (value) => `${value.toFixed(0)}%`,
								label: "Share of the top category",
								children: [
									Ring({ index: 0, color: result.categories[0]?.color }),
									RingCenter({
										value: result.categories[0] ? `${Math.round(result.categories[0].percentage)}%` : "0%",
										label: result.categories[0]?.name ?? "No spending",
									}),
								],
							}),
						),
						result.categories.length === 0
							? h.div.class("flex flex-col items-center py-4").children(
									Drawing(h, { name: "cash-flow", animated: true, className: "w-20" }),
									h.p.class("mt-2 text-center text-muted-foreground text-sm").children("Nothing in this period"),
								)
							: h.div.class("flex flex-col").children(
									result.categories.map((category) =>
										h.button
											.key(category.categoryId)
											.attrs({ type: "button", class: "flex min-h-11 w-full items-center justify-between gap-3 border-b py-2 text-left last:border-0 hover:bg-muted/40" })
											.on("click", Message.OpenSheet({ sheet: "category", id: category.categoryId }))
											.children(
												h.span.class("flex items-center gap-2").children(
													categoryDot(h, category.color),
													h.span.class("flex items-center gap-2 text-sm").children(CategoryGlyph(h, category.icon), category.name),
												),
												h.span.class("flex items-center gap-3 text-sm font-mono tabular-nums").children(
													h.span.class("text-muted-foreground").children(`${category.percentage.toFixed(1)}%`),
													h.span.class("text-sm").children(fmt(category.amount)),
												),
											),
									),
								),
					)
				case "category":
					if (!selectedCategory) return null
					return h.div.class("flex flex-col gap-4").children(
						h.div.class("flex items-baseline justify-between").children(
							h.p.class("text-kpi").children(fmt(selectedCategory.amount)),
							changePill(h, selectedCategory.changePercent, result.previousPeriod.title, result.view !== "income"),
						),
						BarChart(h, {
							id: "insights-category",
							data: selectedCategory.buckets.map((item) => ({ name: item.label, amount: item.value })),
							children: [
								Grid(),
								Bar({ dataKey: "amount", label: selectedCategory.name, fill: selectedCategory.color }),
								BarXAxis(),
								YAxis({ formatValue: fmt }),
								ChartTooltip.child({ formatValue: fmt, showCrosshair: false, showDatePill: false }),
							],
							referenceLine: {
								value:
									selectedCategory.amount /
									Math.max(1, selectedCategory.buckets.filter((item) => item.start <= localToday()).length),
							},
							height: 200,
							label: `${selectedCategory.name} over ${result.period.title}`,
						}),
						h.p.class("text-muted-foreground text-sm").children(
							...figureContent(
								h,
								`${selectedCategory.count} transaction${selectedCategory.count === 1 ? "" : "s"}, ${selectedCategory.percentage.toFixed(1)}% of ${result.view === "income" ? "income" : "spending"}. Previous period: ${fmt(selectedCategory.previousAmount)}.`,
							),
						),
						h.a
							.attrs({
								href: `/transactions?categoryId=${selectedCategory.categoryId}&start=${result.period.start}&end=${addDays(result.period.end, -1)}`,
								class: "inline-flex min-h-11 items-center text-primary text-sm underline-offset-4 hover:underline",
							})
							.children("View transactions"),
					)
				case "accounts":
					return h.div.class("flex flex-col gap-4").children(
						h.div.class("flex justify-center").children(
							RingChart(h, {
								arc: 0.7,
								size: 180,
								strokeWidth: 16,
								data: [{ label: "Top account", value: result.byAccount[0]?.percentage ?? 0, maxValue: 100, color: "var(--muted-foreground)" }],
								children: [
									Ring({ index: 0, color: "var(--muted-foreground)" }),
									RingCenter({
										value: result.byAccount[0] ? `${Math.round(result.byAccount[0].percentage)}%` : "0%",
										label: result.byAccount[0]?.name ?? "No data",
									}),
								],
							}),
						),
						h.div.class("flex flex-col").children(
							result.byAccount.map((account) =>
								listRow(
									h,
									account.accountId,
									account.name,
									fmt(account.amount),
									`${account.percentage.toFixed(1)}%, ${account.count} transactions`,
								),
							),
						),
					)
				case "largest":
					return h.div.class("flex flex-col").children(
						result.largest.length === 0
							? h.p.class("text-muted-foreground text-sm").children("Nothing in this period")
							: result.largest.map((item) =>
									listRow(
										h,
										item.id,
										[CategoryGlyph(h, item.categoryIcon), h.span.class("truncate text-sm").children(item.description)],
										fmt(item.amount),
										`${formatDate(`${item.date}T12:00:00Z`)}, ${item.accountName}`,
									),
								),
					)
				case "recurring":
					return h.div.class("flex flex-col gap-3").children(
						h.div.class("grid grid-cols-2 gap-3").children(
							h.div.class("rounded-lg bg-muted p-3").children(
								h.p.class("text-muted-foreground text-sm").children("Per month"),
								h.p.class("text-kpi").children(fmt(result.recurring.monthly)),
							),
							h.div.class("rounded-lg bg-muted p-3").children(
								h.p.class("text-muted-foreground text-sm").children("Per year"),
								h.p.class("text-kpi").children(fmt(result.recurring.yearly)),
							),
						),
						h.div.class("flex flex-col").children(
							result.recurring.items.map((item) =>
								listRow(
									h,
									item.id,
									item.name,
									fmt(item.amount),
									`${item.intervalCount > 1 ? `every ${item.intervalCount} ` : ""}${item.frequency}, next ${formatDate(`${item.nextRenewalDate}T12:00:00Z`)}`,
								),
							),
						),
					)
				case "transfers":
					return h.div.class("flex flex-col").children(
						result.transfers.list.length === 0
							? h.p.class("text-muted-foreground text-sm").children("No transfers in this period")
							: result.transfers.list.map((item) =>
									listRow(
										h,
										item.id,
										h.span.class("text-sm").children(`${item.from} → ${item.to ?? "Account"}`),
										fmt(item.amount),
										formatDate(`${item.date}T12:00:00Z`),
									),
								),
					)
				case "cashflow":
					return h.div.class("flex flex-col gap-3").children(
						BarChart(h, {
							id: "insights-cashflow-sheet",
							data: data.cashflow.map((point) => ({
								name: point.label.split(" ")[0] ?? point.label,
								income: point.income,
								spent: point.spent,
							})),
							children: [
								Grid(),
								Bar({ dataKey: "income", label: "Income", fill: "var(--chart-2)" }),
								Bar({ dataKey: "spent", label: "Spending", fill: "var(--destructive)" }),
								BarXAxis(),
								YAxis({ formatValue: fmt }),
								ChartTooltip.child({ formatValue: fmt, showCrosshair: false, showDatePill: false }),
							],
							height: 220,
							label: "Income against spending over the last 12 periods",
						}),
						h.div.class("flex justify-center gap-4 text-muted-foreground text-xs").children(
							h.span.children("■ Income"),
							h.span.children("■ Spending"),
						),
					)
				case "pace":
					return h.div.class("flex flex-col").children(
						result.pace.length === 0
							? h.p.class("text-muted-foreground text-sm").children("No active goals or debts")
							: result.pace.map((goal) =>
									listRow(
										h,
										goal.id,
										h.span.class("flex flex-col").children(
											h.span.class("text-sm").children(goal.name),
											h.span.class("text-muted-foreground text-xs").children(
												`${goal.status}${goal.monthsDifference !== null && goal.monthsDifference !== 0 ? `, ${Math.abs(goal.monthsDifference)} month${Math.abs(goal.monthsDifference) === 1 ? "" : "s"} ${goal.monthsDifference > 0 ? "early" : "late"}` : ""}`,
											),
										),
										`${Math.round(goal.progress)}%`,
										goal.monthlyNeeded !== null ? `≈ ${fmt(goal.monthlyNeeded)} a month` : undefined,
									),
								),
					)
				case "bucket":
					return h.div.class("flex flex-col").children(
						bucketRows === null
							? h.div
									.attrs({
										class: "flex flex-col gap-2 py-2",
										role: "status",
										"aria-label": "Loading transactions",
									})
									.children(Skeleton(h, "h-11"), Skeleton(h, "h-11"), Skeleton(h, "h-11"))
							: bucketRows.length === 0
								? h.div.class("flex flex-col items-center py-4").children(
										Drawing(h, { name: "cash-flow", animated: true, className: "w-20" }),
										h.p.class("mt-2 text-muted-foreground text-sm").children("No transactions in this range"),
									)
								: bucketRows.map((item) =>
										listRow(
											h,
											item.id,
											item.description,
											fmt(item.convertedAmount),
											formatDate(item.date),
										),
									),
					)
				default:
					return null
			}
		})()

		const quiet =
			result.totals.spent === 0 && result.totals.income === 0 && result.totals.transfers === 0
		return Page(h, [
			PageHeader(h, {
				title: "Insights",
			}),
			quiet
				? EmptyState(h, {
						drawing: "cash-flow",
						title: "No cash flow in this period",
					})
				: null,
			h.div.class("flex flex-wrap items-center gap-3").children(
				TabsView(h, {
					key: "insights-kind",
					value: model.kind,
					tabs: kinds.map((item) => ({ value: item.value, label: item.label })),
					onSelect: (kind) => Message.KindChanged({ kind }),
				}),
				h.div.class("flex items-center gap-1").children(
					Button(h, { variant: "outline", size: "icon", label: "Previous period" }, [
						Icon(h, { name: "caret-right", className: "size-3 rotate-180" }),
					]).on("click", Message.Step({ direction: -1 })),
					h.span.class("min-w-36 text-center text-sm").children(result.period.title),
					Button(h, { variant: "outline", size: "icon", label: "Next period", disabled: atLatest }, [
						Icon(h, { name: "caret-right", className: "size-3" }),
					]).on("click", Message.Step({ direction: 1 })),
				),
				model.kind === "custom"
					? h.div.class("flex items-center gap-2").children(
							Input(h, {
								name: "customStart",
								type: "date",
								value: model.customStart,
								label: "Start date",
								onInput: (value) => Message.CustomChanged({ name: "customStart", value }),
							}),
							h.span.class("text-muted-foreground text-sm").children("to"),
							Input(h, {
								name: "customEnd",
								type: "date",
								value: model.customEnd,
								label: "End date",
								onInput: (value) => Message.CustomChanged({ name: "customEnd", value }),
							}),
						)
					: null,
				h.div.class("w-full md:w-48").children(
					NativeSelect(h, {
						name: "accountScope",
						value: model.accountId,
						placeholder: "All Accounts",
						options: data.accounts.map((account) => ({ value: account.id, label: account.name })),
						onChange: (value) => Message.AccountChanged({ value }),
					}),
				),
			),
			quiet ? null : h.div.class("grid gap-3 sm:grid-cols-3").children(
				tiles.map((tile) =>
					h.button
						.key(tile.view)
						.attrs({
							type: "button",
							"aria-pressed": model.view === tile.view ? "true" : "false",
							class:
								"rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
						})
						.on("click", Message.ViewChanged({ view: tile.view }))
						.children(
							Card(h, {
								className: cn(
									"h-full items-start gap-1 px-4 transition-colors hover:bg-muted/40",
									model.view === tile.view && "border-primary",
								),
							}, [
								h.span.class("text-muted-foreground text-sm").children(tile.label),
								h.span.class(cn("text-kpi", tile.tone)).children(fmt(tile.value)),
							]),
						),
				),
			),
			quiet && result.netWorth.current === 0 ? null : Card(h, {}, [
				CardHeader(h, {}, [
					h.div.class("flex flex-wrap items-center justify-between gap-2").children(
						h.div.children(
							CardTitle(h, {}, [model.accountId ? "Balance" : "Net worth"]),
							CardDescription(h, {}, [
								...figureContent(
									h,
									`${fmt(result.netWorth.current)}, ${result.netWorth.change >= 0 ? "+" : "−"}${fmt(Math.abs(result.netWorth.change))} this ${result.period.kind === "custom" ? "period" : result.period.kind}`,
								),
							]),
						),
					),
				]),
				CardContent(h, {}, [
					AreaChart(h, {
						id: "insights-net-worth",
						data: result.netWorth.series.map((value, index) => ({
							date: formatDate(
								`${index === 0 ? result.period.start : addDays(result.period.start, index - 1)}T12:00:00Z`,
							),
							current: value,
							...(result.period.kind !== "custom" && index < result.netWorth.previousSeries.length
								? { previous: result.netWorth.previousSeries[index] }
								: {}),
						})),
						children: [
							Grid(),
							Area({ dataKey: "current", label: result.period.title, fill: "var(--chart-1)" }),
							...(result.period.kind === "custom"
								? []
								: [
										Line({
											dataKey: "previous",
											label: result.previousPeriod.title,
											stroke: "var(--muted-foreground)",
											dashFromIndex: 0,
										}),
									]),
							XAxis({
								labels: result.netWorth.series.map((_, index) =>
									index === 0
										? formatDate(`${result.period.start}T12:00:00Z`)
										: index === result.netWorth.series.length - 1
											? "Now"
											: "",
								),
							}),
							YAxis({ formatValue: fmt }),
							ChartTooltip.child({ formatValue: fmt }),
						],
						height: 200,
						label: "Balance over the period compared with the previous period",
					}),
				]),
			]),
			quiet ? null : Card(h, {}, [
				CardHeader(h, {}, [
					h.div.class("flex flex-wrap items-center justify-between gap-2").children(
						h.div.children(
							CardTitle(h, {}, [viewLabel]),
							CardDescription(h, {}, [
								...figureContent(
									h,
									result.forecast !== null && result.view === "expense"
										? `~${fmt(result.forecast)} forecasted`
										: `Average ${fmt(result.average)} per ${result.averageUnit === "week" ? "week" : result.averageUnit}`,
								),
							]),
						),
						result.comparison.compares
							? changePill(h, result.comparison.percent, result.comparison.previousLabel, result.view !== "income")
							: null,
					),
				]),
				CardContent(h, {}, [
					result.view === "transfer"
						? BarChart(h, {
								id: "insights-transfers",
								data: result.transfers.buckets.map((item) => ({
									name: item.label,
									in: model.accountId ? item.incoming : item.outgoing,
									out: -Math.abs(item.outgoing),
								})),
								children: [
									Grid({ highlightRowValues: [0] }),
									Bar({ dataKey: "in", label: "In", fill: "var(--chart-2)" }),
									Bar({ dataKey: "out", label: "Out", fill: "var(--chart-4)" }),
									BarXAxis(),
									YAxis({ formatValue: fmt }),
									ChartTooltip.child({ formatValue: fmt, showCrosshair: false, showDatePill: false }),
								],
								label: "Transfers in and out",
							})
						: BarChart(h, {
								id: "insights-period",
								data: result.buckets.map((item) => ({ name: item.label, value: item.value })),
								children: [
									Grid(),
									Bar({
										dataKey: "value",
										label: viewLabel,
										fill: result.view === "income" ? "var(--chart-2)" : "var(--chart-1)",
										showValue: result.period.kind === "month",
										valueLabelFormatter: fmt,
									}),
									BarXAxis(),
									YAxis({ formatValue: fmt }),
									ChartTooltip.child({ formatValue: fmt, showCrosshair: false, showDatePill: false }),
								],
								referenceLine: { value: result.average, label: `Average ${fmt(result.average)}` },
								onBarClick: (index) => Message.OpenBucket({ index }),
								label: `${viewLabel} by period. Select a bar to see its transactions.`,
							}),
				]),
			]),
			quiet ? null : h.div.class("grid gap-4 md:grid-cols-2 xl:grid-cols-3").children(
				cardButton(
					h,
					{
						title: result.view === "income" ? "Income by category" : "Spending by category",
						sheet: "categories",
					},
					[
						ShareBar(h, {
							segments: result.categories.map((category) => ({
								key: category.categoryId,
								label: category.name,
								value: category.amount,
								color: category.color,
							})),
						}),
						h.div.class("flex flex-col gap-1.5").children(
							result.categories.slice(0, 3).map((category) =>
								h.div.key(category.categoryId).class("flex items-center justify-between text-sm").children(
									h.span.class("flex items-center gap-2").children(categoryDot(h, category.color), CategoryGlyph(h, category.icon), category.name),
									h.span.class("font-mono tabular-nums").children(fmt(category.amount)),
								),
							),
						),
					],
				),
				!model.accountId
					? cardButton(h, { title: "By account", sheet: "accounts" }, [
							ShareBar(h, {
								segments: result.byAccount.map((account) => ({
									key: account.accountId,
									label: account.name,
									value: account.amount,
									color: "var(--muted-foreground)",
								})),
							}),
							h.div.class("flex flex-col gap-1.5").children(
								result.byAccount.slice(0, 3).map((account) =>
									h.div.key(account.accountId).class("flex items-center justify-between text-sm").children(
										h.span.children(account.name),
										h.span.class("font-mono tabular-nums").children(fmt(account.amount)),
									),
								),
							),
						])
					: null,
				cardButton(
					h,
					{ title: result.view === "income" ? "Largest income" : "Largest expenses", sheet: "largest" },
					[
						h.div.class("flex flex-col gap-1.5").children(
							result.largest.slice(0, 3).map((item) =>
								h.div.key(item.id).class("flex items-center justify-between gap-2 text-sm").children(
									h.span.class("flex min-w-0 items-center gap-2 truncate").children(CategoryGlyph(h, item.categoryIcon), item.description),
									h.span.class("font-mono tabular-nums").children(fmt(item.amount)),
								),
							),
						),
					],
				),
				cardButton(h, { title: "Recurring", sheet: "recurring" }, [
					h.div.class("flex flex-col gap-1.5").children(
						result.recurring.items.slice(0, 3).map((item) =>
							h.div.key(item.id).class("flex items-center justify-between text-sm").children(
								h.span.children(item.name),
								h.span.children(...figureContent(h, `${fmt(item.monthly)}/month`)),
							),
						),
					),
				]),
				cardButton(h, { title: "Transfers", sheet: "transfers" }, [
					h.p.class("text-kpi").children(fmt(result.totals.transfers)),
					h.p.class("text-muted-foreground text-xs").children(`${result.transfers.list.length} transfer${result.transfers.list.length === 1 ? "" : "s"} in this period`),
				]),
				cardButton(
					h,
					{
						title: "Set aside",
						sheet: "pace",
					},
					[
						h.p.class("text-kpi").children(fmt(result.setAside.amount)),
						h.div.class("flex flex-col gap-1").children(
							result.pace.slice(0, 3).map((goal) =>
								h.div.key(goal.id).class("flex items-center justify-between text-sm").children(
									h.span.children(goal.name),
									h.span
										.class(
											cn(
												"text-xs",
												goal.status === "Behind" || goal.status === "Overdue" ? "text-red-500" : "text-muted-foreground",
											),
										)
										.children(goal.status),
								),
							),
						),
					],
				),
				cardButton(h, { title: "Cash flow", sheet: "cashflow" }, [
					BarChart(h, {
						id: "insights-cashflow-card",
						data: data.cashflow.map((point) => ({
							name: point.label.split(" ")[0] ?? point.label,
							income: point.income,
							spent: point.spent,
						})),
						children: [
							Grid(),
							Bar({ dataKey: "income", label: "Income", fill: "var(--chart-2)" }),
							Bar({ dataKey: "spent", label: "Spending", fill: "var(--destructive)" }),
							YAxis({ formatValue: fmt }),
							ChartTooltip.child({ formatValue: fmt, showCrosshair: false, showDatePill: false }),
						],
						height: 120,
						label: "Cash flow over the last 12 periods",
					}),
				]),
			),
			DialogView(h, {
				key: "insights-sheet",
				open: model.sheet !== "none",
				title: sheetTitle,
				description: result.period.title,
				onClose: Message.CloseSheet(),
				className: "md:max-w-lg",
				content: sheetContent,
				footer:
					model.sheet === "category"
						? [Button(h, { variant: "outline" }, ["Back to categories"]).on("click", Message.OpenSheet({ sheet: "categories", id: null }))]
						: undefined,
			}),
		])
	},
})
