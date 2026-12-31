import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	accounts,
	categories,
	transactions,
	type Account,
	type Category,
	type Transaction,
} from "../data/client"
import { cn } from "../kit/cn"
import { formatCurrency, formatDate, signPrefix } from "../kit/format"
import { Icon } from "../kit/Icon"
import { AreaChart, Area } from "../kit/charts/AreaChart"
import { ChartTooltip } from "../kit/charts/ChartTooltip"
import { Grid } from "../kit/charts/Grid"
import { XAxis, YAxis } from "../kit/charts/axes"
import { Badge } from "../kit/primitives/Badge"
import { LinkButton } from "../kit/primitives/Button"
import { Card, CardContent, CardHeader, CardTitle } from "../kit/primitives/Card"
import { EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import { pageScrollSubscription, visibleRange } from "../kit/virtual-list"
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "../kit/primitives/Table"
import { href } from "../route"
import {
	accountTypeIcon,
	ErrorState,
	PageSkeleton,
	StatCard,
	TransactionIcon,
	transactionBgClass,
	transactionTextClass,
} from "../kit/composites/shared"
import { attempt, loading, loadStream, valueOf, type Loaded } from "./data"

interface AccountDetailData {
	readonly account: Account
	readonly transactions: ReadonlyArray<Transaction>
	readonly categories: ReadonlyArray<Category>
	readonly accounts: ReadonlyArray<Account>
}

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	scrollTop: Schema.Number,
	viewport: Schema.Number,
	listOffset: Schema.Number,
	rowHeight: Schema.Number,
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Loaded: { result: Schema.Unknown },
	Retry: {},
	DrawingReady: {},
	Scrolled: {
		scrollTop: Schema.Number,
		viewport: Schema.Number,
		listOffset: Schema.Number,
		rowHeight: Schema.Number,
	},
})
type Message = typeof Message.Type

const loadFor = (accountId: string) => async (): Promise<AccountDetailData> => {
	const [accountResult, transactionResult, categoryResult, accountList] = await Promise.all([
		accounts.get(accountId),
		transactions.listAll({ accountId }),
		categories.list(),
		accounts.list(true),
	])
	return {
		account: accountResult.account,
		transactions: transactionResult.transactions,
		categories: categoryResult.categories,
		accounts: accountList.accounts,
	}
}

export const AccountDetailPage = Html.component({
	name: "AccountDetailPage",
	props: Schema.Struct({ accountId: Schema.String }),
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<AccountDetailData>(),
		drawingEpoch: 0,
		scrollTop: 0,
		viewport: 800,
		listOffset: 0,
		rowHeight: 57,
	}),
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Scrolled: ($, window) => $.evolve(window),
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<AccountDetailData> }),
		Retry: ($) =>
			$.evolve({ data: loading<AccountDetailData>() }).run(
				Command.make("LoadAccountDetail", {}, () =>
					attempt(loadFor($.props.accountId)).pipe(Effect.map((result) => Message.Loaded({ result }))),
				).make(),
			),
	},
	subscriptions: ($) => [
		drawingReadySubscription(Message.DrawingReady()),
		pageScrollSubscription((window) => Message.Scrolled(window), "[data-virtual-row]", 57),
		Subscription.make(
			"account-detail-data",
			$.props.accountId,
			(accountId) =>
				loadStream(loadFor(accountId), ["accounts", "transactions", "categories"]).pipe(
					Stream.map((result) => Message.Loaded({ result })),
				),
		),
	],
	view: (h, model) => {
		const data = valueOf(model.data as Loaded<AccountDetailData>)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return h.div
					.class("flex flex-1 flex-col")
					.children(
						ErrorState(h, {
							message: "We couldn't load this account.",
							onRetry: Message.Retry(),
						}),
						h.div
							.class("flex justify-center pb-2")
							.children(LinkButton(h, { href: href.accounts, variant: "outline" }, ["Back to accounts"])),
					)
			}
			return PageSkeleton(h, { page: "account" })
		}

		const { account } = data
		const categoryMap = new Map(data.categories.map((category) => [category.id, category]))
		const accountMap = new Map(data.accounts.map((item) => [item.id, item]))
		const sorted = [...data.transactions].sort(
			(a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
		)
		const income = sorted
			.filter((transaction) => transaction.type === "income")
			.reduce((sum, transaction) => sum + transaction.amount, 0)
		const expenses = sorted
			.filter((transaction) => transaction.type === "expense")
			.reduce((sum, transaction) => sum + transaction.amount, 0)

		const chronological = sorted.slice().reverse()
		let running = account.balance
		const balances: number[] = []
		for (let index = chronological.length - 1; index >= 0; index--) {
			const transaction = chronological[index]
			if (!transaction) continue
			balances[index] = running
			if (transaction.type === "income") running -= transaction.amount
			else if (transaction.type === "expense") running += transaction.amount
			else if (transaction.accountId === account.id) running += transaction.amount
			else running -= transaction.amount
		}
		const history = chronological.slice(-30)
		const historyBalances = balances.slice(-30)
		const range = visibleRange(sorted.length, model.scrollTop - model.listOffset, model.viewport, model.rowHeight)
		const visible = sorted.slice(range.start, range.end)

		return Page(h, [
			h.a
				.attrs({
					href: href.accounts,
					class:
						"inline-flex min-h-11 w-fit items-center gap-1 text-muted-foreground text-sm transition-colors hover:text-foreground",
				})
				.children(Icon(h, { name: "caret-right", className: "size-3 rotate-180" }), "Back to accounts"),
			PageHeader(h, {
				title: account.name,
				action: h.div
					.class("flex items-center gap-2")
					.children(
						account.isArchived ? Badge(h, { variant: "secondary" }, ["Archived"]) : null,
						h.div
							.class("flex h-10 w-10 items-center justify-center rounded-full bg-primary/10")
							.children(
								Icon(h, {
									name: accountTypeIcon(account.type),
									className: "size-5 text-primary",
									label: account.type,
								}),
							),
					),
			}),
			h.div
				.class("grid gap-4 md:grid-cols-3")
				.children(
					StatCard(h, {
						title: "Current Balance",
						icon: Icon(h, { name: "wallet", className: "text-muted-foreground" }),
						value: formatCurrency(account.balance, account.currency),
					}),
					StatCard(h, {
						title: "Income",
						icon: Icon(h, { name: "arrow-up-right", className: "text-chart-2" }),
						value: `${signPrefix("+")}${formatCurrency(income, account.currency)}`,
						valueClassName: "text-chart-2",
					}),
					StatCard(h, {
						title: "Expenses",
						icon: Icon(h, { name: "arrow-down-right", className: "text-destructive" }),
						value: `-${formatCurrency(expenses, account.currency)}`,
						valueClassName: "text-destructive",
					}),
				),
			Card(h, {}, [
				CardHeader(h, {}, [
					CardTitle(h, {}, ["Balance History"]),
				]),
				CardContent(h, {}, [
					history.length > 0
						? AreaChart(h, {
								id: `account-history-${account.id}`,
								data: history.map((transaction, index) => ({
									date: formatDate(transaction.date),
									balance: historyBalances[index] ?? 0,
								})),
								children: [
									Grid(),
									Area({ dataKey: "balance", label: "Balance", fill: "var(--chart-1)" }),
									XAxis(),
									YAxis({ formatValue: (value) => formatCurrency(value, account.currency) }),
									ChartTooltip.child({
										formatValue: (value) => formatCurrency(value, account.currency),
									}),
								],
								height: 220,
								label: `Balance history for ${account.name}`,
							})
						: h.div
								.class("flex h-[200px] items-center justify-center text-muted-foreground")
								.children("No balance history yet"),
				]),
			]),
			Card(h, {}, [
				CardHeader(h, {}, [
					CardTitle(h, {}, ["Transactions"]),
				]),
				CardContent(h, {}, [
					sorted.length > 0
						? h.div.attrs({ "data-virtual-list": "" }).children(Table(h, {}, [
								TableHeader(h, {}, [
									TableRow(h, {}, [
										TableHead(h, {}, ["Description"]),
										TableHead(h, {}, ["Category"]),
										TableHead(h, {}, ["Date"]),
										TableHead(h, { className: "text-right" }, ["Amount"]),
									]),
								]),
								TableBody(
									h,
									{},
									[
										range.start > 0
											? TableRow(h, { key: "before" }, [
													TableCell(h, { className: "p-0" }, [
														h.div.attrs({ style: `height:${range.start * model.rowHeight}px`, "aria-hidden": "true" }),
													]),
												])
											: null,
										...visible.map((transaction) => {
										const incoming =
											transaction.type === "income" ||
											(transaction.type === "transfer" && transaction.toAccountId === account.id)
										const category = categoryMap.get(transaction.categoryId)
										const destination = transaction.toAccountId
											? accountMap.get(transaction.toAccountId)?.name
											: undefined
										return TableRow(h, { key: transaction.id }, [
											TableCell(h, {}, [
														h.div
															.attrs({ class: "flex items-center gap-3", "data-virtual-row": "" })
													.children(
														h.div
															.class(
																cn(
																	"flex h-8 w-8 items-center justify-center rounded-full",
																	transactionBgClass(transaction.type),
																),
															)
															.children(TransactionIcon(h, transaction.type)),
														h.div.children(
															h.span.class("text-sm").children(transaction.description),
															transaction.type === "transfer" && destination
																? h.p
																		.class("text-muted-foreground text-xs")
																		.children(`To ${destination}`)
																: null,
														),
													),
											]),
											TableCell(h, {}, [category?.name ?? transaction.categoryName ?? "Uncategorized"]),
											TableCell(h, {}, [formatDate(transaction.date)]),
											TableCell(h, { className: "text-right" }, [
												h.span
													.class(
														cn(
															"font-mono tabular-nums",
															incoming && transaction.type !== "expense"
																? transaction.type === "income"
																	? transactionTextClass("income")
																	: "text-blue-500"
																: transactionTextClass(transaction.type),
														),
													)
													.children(
														`${signPrefix(incoming ? "+" : "-")}${formatCurrency(transaction.amount, transaction.currency)}`,
													),
											]),
										])
										}),
										range.end < sorted.length
											? TableRow(h, { key: "after" }, [
													TableCell(h, { className: "p-0" }, [
														h.div.attrs({
															style: `height:${(sorted.length - range.end) * model.rowHeight}px`,
															"aria-hidden": "true",
														}),
													]),
												])
											: null,
									],
								),
							]))
						: EmptyState(h, {
								drawing: "receipt",
								title: "No transactions in this account yet",
								action: h.div
									.class("mt-4")
									.children(
										LinkButton(h, { href: href.transactions, variant: "outline" }, [
											"View all transactions",
										]),
									),
							}),
				]),
			]),
		])
	},
})
