import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	investments,
	user,
	type Investment,
	type InvestmentsSummary,
	type PortfolioHistoryPoint,
	type UserSettings,
} from "../data/client"
import { cn } from "../kit/cn"
import { formatCurrency, formatDate, formatPercent, todayInput } from "../kit/format"
import { Icon } from "../kit/Icon"
import { AreaChart, Area } from "../kit/charts/AreaChart"
import { ChartTooltip } from "../kit/charts/ChartTooltip"
import { Grid } from "../kit/charts/Grid"
import { PieChart, PieCenter, PieSlice } from "../kit/charts/PieChart"
import { XAxis, YAxis } from "../kit/charts/axes"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { NativeSelect } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input } from "../kit/primitives/Input"
import { MenuView } from "../kit/primitives/Menu"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import {
	currencies,
	DialogFooterButtons,
	dialogFooterClass,
	ErrorState,
	menuTriggerClass,
	PageSkeleton,
	StatCard,
} from "../kit/composites/shared"
import { attempt, errorMessage, failed, loaded, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"
import { forgetCached, patchCached, rememberChange, rollbackCached, showToast, takeChange } from "../data/optimistic"

interface InvestmentsData {
	readonly investments: ReadonlyArray<Investment>
	readonly summary: InvestmentsSummary
	readonly history: ReadonlyArray<PortfolioHistoryPoint>
	readonly settings: UserSettings
}

type Form = Readonly<Record<string, string>>
type InvestmentType = Investment["type"]

const investmentTypes: ReadonlyArray<{ value: InvestmentType; label: string }> = [
	{ value: "stock", label: "Stock" },
	{ value: "etf", label: "ETF" },
	{ value: "crypto", label: "Crypto" },
	{ value: "mutual_fund", label: "Mutual Fund" },
	{ value: "bond", label: "Bond" },
	{ value: "real_estate", label: "Real Estate" },
	{ value: "other", label: "Other" },
]

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	dialogOpen: Schema.Boolean,
	form: Schema.Record(Schema.String, Schema.String),
	openMenu: Schema.NullOr(Schema.String),
	deleteId: Schema.NullOr(Schema.String),
	pending: Schema.Boolean,
	formError: Schema.NullOr(Schema.String),
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Loaded: { result: Schema.Unknown },
	Retry: {},
	OpenDialog: {},
	CloseDialog: {},
	FieldChanged: { name: Schema.String, value: Schema.String },
	Submit: {},
	Saved: {},
	SaveFailed: { error: Schema.String },
	MenuChanged: { id: Schema.NullOr(Schema.String) },
	AskDelete: { id: Schema.String },
	CancelDelete: {},
	ConfirmDelete: {},
	DrawingReady: {},
})
type Message = typeof Message.Type

const loadData = async (): Promise<InvestmentsData> => {
	const [investmentResult, summaryResult, historyResult, settingsResult] = await Promise.all([
		investments.list(),
		investments.summary(),
		investments.history(30).catch(() => ({ history: [] as PortfolioHistoryPoint[] })),
		user.settings(),
	])
	return {
		investments: investmentResult.investments,
		summary: summaryResult.summary,
		history: historyResult.history,
		settings: settingsResult.settings,
	}
}

const initialForm = (): Form => ({
	name: "",
	symbol: "",
	type: "stock",
	currency: "KES",
	quantity: "",
	purchasePrice: "",
	currentPrice: "",
	purchaseDate: todayInput(),
})

const Load = Command.make("LoadInvestments", {}, () =>
	attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
)

const Save = Command.make(
	"CreateInvestment",
	{ args: { form: Schema.Record(Schema.String, Schema.String) } },
	({ form }) =>
		Effect.promise(async () => {
			try {
				const purchasePrice = numberFrom(form.purchasePrice ?? "")
				const type = investmentTypes.find((item) => item.value === form.type)?.value ?? "stock"
				await investments.create({
					name: (form.name ?? "").trim(),
					type,
					symbol: form.symbol?.trim() ? form.symbol.trim() : null,
					quantity: numberFrom(form.quantity ?? ""),
					purchasePrice,
					currentPrice: form.currentPrice?.trim() ? numberFrom(form.currentPrice) : purchasePrice,
					currency: form.currency ?? "KES",
					purchaseDate: new Date(form.purchaseDate ?? todayInput()).toISOString(),
					accountId: null,
					notes: null,
				})
				return Message.Saved()
			} catch (error) {
				rollbackCached("investments")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const Delete = Command.make("DeleteInvestment", { args: { id: Schema.String } }, ({ id }) =>
	Effect.promise(async () => {
		try {
			await investments.delete(id)
		} catch (error) {
			rollbackCached("investments")
			showToast(errorMessage(error))
			const previous = takeChange<InvestmentsData>("investments")
			return Message.Loaded({ result: previous ? { _tag: "Success", value: previous } : failed(errorMessage(error)) })
		}
		showToast("Investment deleted", { resource: "investments", id })
		try {
			return Message.Loaded({ result: { _tag: "Success", value: await loadData() } })
		} catch (error) {
			return Message.Loaded({ result: failed(errorMessage(error)) })
		}
	}),
)

export const InvestmentsPage = Html.component({
	name: "InvestmentsPage",
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<InvestmentsData>(),
		dialogOpen: false,
		form: initialForm(),
		openMenu: null,
		deleteId: null,
		pending: false,
		formError: null,
			drawingEpoch: 0,
	}),
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<InvestmentsData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<InvestmentsData>() }).run(Load.make()),
		OpenDialog: ($) => $.evolve({ dialogOpen: true, form: initialForm(), formError: null }),
		CloseDialog: ($) => $.evolve({ dialogOpen: false, formError: null, form: initialForm() }),
		FieldChanged: ($, { name, value }) => $.evolve({ form: { ...$.model.form, [name]: value } }),
		Submit: ($) => {
			const form = $.model.form
			if (!(form.name ?? "").trim()) return $.evolve({ formError: "Name is required" })
			if (!(numberFrom(form.quantity ?? "") > 0)) return $.evolve({ formError: "Enter a quantity greater than zero" })
			if (!(numberFrom(form.purchasePrice ?? "") >= 0) || !(form.purchasePrice ?? "").trim()) {
				return $.evolve({ formError: "Enter a purchase price" })
			}
			if ($.model.pending) return $.model
			const data = valueOf($.model.data as Loaded<InvestmentsData>)
			if (!data) return $.model
			const purchasePrice = numberFrom(form.purchasePrice ?? "")
			const investment: Investment = {
				id: `optimistic-${Date.now()}`,
				name: (form.name ?? "").trim(),
				type: investmentTypes.find((item) => item.value === form.type)?.value ?? "stock",
				symbol: form.symbol?.trim() ? form.symbol.trim() : null,
				quantity: numberFrom(form.quantity ?? ""),
				purchasePrice,
				currentPrice: form.currentPrice?.trim() ? numberFrom(form.currentPrice) : purchasePrice,
				currency: form.currency ?? "KES",
				purchaseDate: new Date(form.purchaseDate ?? todayInput()).toISOString(),
				accountId: null,
				notes: null,
			}
			rememberChange("investments", data)
			const next = { ...data, investments: [...data.investments, investment] }
			patchCached("investments", (key) => key.startsWith("GET /api/investments"), (value) => {
				const current = value as { investments?: Investment[] }
				return Array.isArray(current.investments) ? { ...current, investments: [...current.investments, investment] } : value
			})
			return $.evolve({ data: loaded(next), pending: true, formError: null, dialogOpen: false }).run(
				Save.make({ form }),
			)
		},
		Saved: ($) => {
			forgetCached("investments")
			takeChange("investments")
			return $.evolve({ pending: false, form: initialForm() }).run(Load.make())
		},
		SaveFailed: ($, { error }) => {
			const previous = takeChange<InvestmentsData>("investments")
			rollbackCached("investments")
			showToast(error)
			return $.evolve({
				pending: false,
				data: previous ? loaded(previous) : $.model.data,
				formError: error,
				dialogOpen: Boolean(($.model.form.name ?? "").trim()),
			})
		},
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		AskDelete: ($, { id }) => {
			if ($.model.pending) return $.evolve({ openMenu: null })
			const data = valueOf($.model.data as Loaded<InvestmentsData>)
			if (!data) return $.evolve({ openMenu: null })
			rememberChange("investments", data)
			const next = { ...data, investments: data.investments.filter((item) => item.id !== id) }
			patchCached("investments", (key) => key.startsWith("GET /api/investments"), (value) => {
				const current = value as { investments?: Investment[] }
				if (!Array.isArray(current.investments)) return value
				return { ...current, investments: current.investments.filter((item) => item.id !== id) }
			})
			return $.evolve({ openMenu: null, deleteId: null, pending: true, data: loaded(next) }).run(Delete.make({ id }))
		},
		CancelDelete: ($) => $.evolve({ deleteId: null }),
		ConfirmDelete: ($) => {
			const id = $.model.deleteId
			if (!id) return $.model
			return $.evolve({ deleteId: null, pending: true }).run(Delete.make({ id }))
		},
	},
	subscriptions: () => [
		drawingReadySubscription(Message.DrawingReady()),
		Subscription.make(
			"investments-data",
			loadStream(loadData, ["investments", "investment_snapshots"]).pipe(
				Stream.map((result) => Message.Loaded({ result })),
			),
		),
	],
	view: (h, model) => {
		const data = valueOf(model.data as Loaded<InvestmentsData>)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, {
					message: "We couldn't load your investments.",
					onRetry: Message.Retry(),
				})
			}
			return PageSkeleton(h, { cards: 3, titleWidth: "w-40" })
		}

		const currency = data.settings.baseCurrency
		const total = data.summary.total
		const isPositive = total.gainLoss >= 0
		const addButton = (label: string, variant: "default" | "outline" = "default") =>
			Button(h, { variant }, [Icon(h, { name: "plus" }), label]).on("click", Message.OpenDialog())

		return Page(h, [
			PageHeader(h, {
				title: "Investments",
				action: addButton("Add Investment"),
			}),
			h.div
				.class("grid gap-4 md:grid-cols-3")
				.children(
					StatCard(h, {
						title: "Total Value",
						icon: Icon(h, { name: "trend-up", className: "text-muted-foreground" }),
						value: formatCurrency(total.currentValue, currency),
						caption: `Cost basis: ${formatCurrency(total.costBasis, currency)}`,
					}),
					StatCard(h, {
						title: "Total Gain/Loss",
						icon: Icon(h, {
							name: isPositive ? "caret-up" : "caret-down",
							className: isPositive ? "text-chart-2" : "text-destructive",
						}),
						value: `${isPositive ? "+" : ""}${formatCurrency(total.gainLoss, currency)}`,
						valueClassName: isPositive ? "text-chart-2" : "text-destructive",
						caption: `${isPositive ? "+" : ""}${formatPercent(total.gainLossPercent)}`,
						captionClassName: isPositive ? "text-chart-2" : "text-destructive",
					}),
					StatCard(h, {
						title: "Holdings",
						value: String(data.investments.length),
					}),
				),
			data.investments.length > 0
				? h.div
						.class("grid gap-4 lg:grid-cols-7")
						.children(
							Card(h, { className: "lg:col-span-4" }, [
								CardHeader(h, {}, [
									CardTitle(h, {}, ["Portfolio Value"]),
									CardDescription(h, {}, ["Value over the last 30 days"]),
								]),
								CardContent(h, {}, [
									data.history.length > 0
										? AreaChart(h, {
												id: "portfolio-history",
												data: data.history.map((point) => ({
													date: formatDate(point.date),
													value: point.value,
												})),
												children: [
													Grid(),
													Area({ dataKey: "value", label: "Value", fill: "var(--chart-1)" }),
													XAxis(),
													YAxis({ formatValue: (value) => formatCurrency(value, currency) }),
													ChartTooltip.child({
														formatValue: (value) => formatCurrency(value, currency),
													}),
												],
												height: 220,
												label: "Portfolio value over time",
											})
										: h.div
												.class("flex h-[200px] items-center justify-center text-muted-foreground")
												.children("No portfolio history yet"),
								]),
							]),
							Card(h, { className: "lg:col-span-3" }, [
								CardHeader(h, {}, [
									CardTitle(h, {}, ["Allocation"]),
									CardDescription(h, {}, ["Value by investment type"]),
								]),
								CardContent(h, { className: "flex justify-center" }, [
									PieChart(h, {
										data: data.summary.byType.map((item) => ({
											label: item.type.replace("_", " "),
											value: item.currentValue,
										})),
										innerRadius: 60,
										formatValue: (value) => formatCurrency(value, currency),
										label: "Portfolio allocation by type",
										children: [
											...data.summary.byType.map((_, index) => PieSlice({ index })),
											PieCenter({
												defaultLabel: "Total",
												value: formatCurrency(total.currentValue, currency, {
													notation: "compact",
													maximumFractionDigits: 1,
												}),
												formatValue: (value) => formatCurrency(value, currency),
											}),
										],
									}),
								]),
							]),
						)
				: null,
			Card(h, {}, [
				CardHeader(h, {}, [CardTitle(h, {}, ["Holdings"])]),
				CardContent(h, {}, [
					data.investments.length > 0
						? h.div
								.class("flex flex-col gap-4")
								.children(
									data.investments.map((investment) => {
										const value = investment.quantity * investment.currentPrice
										const cost = investment.quantity * investment.purchasePrice
										const gain = value - cost
										const gainPercent = cost > 0 ? (gain / cost) * 100 : 0
										const positive = gain >= 0
										return h.div
											.key(investment.id)
											.class("flex items-center justify-between py-3")
											.children(
												h.div
													.class("flex items-center gap-4")
													.children(
														h.div
															.class(
																cn(
																	"flex h-10 w-10 items-center justify-center rounded-full",
																	positive ? "bg-chart-2/10" : "bg-destructive/10",
																),
															)
															.children(
																Icon(h, {
																	name: positive ? "caret-up" : "caret-down",
																	className: cn("size-5", positive ? "text-chart-2" : "text-destructive"),
																}),
															),
														h.div.children(
															h.div
																.class("flex items-center gap-2")
																.children(
																	h.p.class("text-sm").children(investment.name),
																	investment.symbol
																		? h.span
																				.class("text-muted-foreground text-xs")
																				.children(investment.symbol)
																		: null,
																	Badge(h, { variant: "outline", className: "capitalize" }, [
																		investment.type.replace("_", " "),
																	]),
																),
															h.p
																.class("font-mono text-muted-foreground text-sm tabular-nums")
																.children(formatCurrency(value, investment.currency)),
														),
													),
												h.div
													.class("flex items-center gap-4")
													.children(
														h.div
															.class("text-right")
															.children(
																h.p
																	.class(
																		cn("font-mono tabular-nums", positive ? "text-chart-2" : "text-destructive"),
																	)
																	.children(
																		`${positive ? "+" : ""}${formatCurrency(gain, investment.currency)}`,
																	),
																h.p
																	.class(cn("font-mono text-sm tabular-nums", positive ? "text-chart-2" : "text-destructive"))
																	.children(`${positive ? "+" : ""}${formatPercent(gainPercent)}`),
															),
														MenuView(h, {
															key: `investment-menu-${investment.id}`,
															open: model.openMenu === investment.id,
															triggerLabel: "Investment options",
															triggerClassName: menuTriggerClass,
															trigger: Icon(h, { name: "dots-three" }),
															items: [{ value: "delete", label: "Delete", icon: "trash", destructive: true }],
															onOpenChange: (open) =>
																Message.MenuChanged({ id: open ? investment.id : null }),
															onPick: () => Message.AskDelete({ id: investment.id }),
														}),
													),
											)
									}),
								)
						: EmptyState(h, {
								drawing: "stocks",
								title: "No investments yet",
								action: h.div.class("mt-4").children(addButton("Add your first investment", "outline")),
							}),
				]),
			]),
			DialogView(h, {
				key: "create-investment",
				open: model.dialogOpen,
				title: "Add Investment",
				onClose: Message.CloseDialog(),
				content: h.form
					.class("flex flex-col gap-4")
					.on("submit", Message.Submit())
					.children(
						h.div
							.class("grid grid-cols-2 gap-4")
							.children(
								Field(h, { label: "Name", for: "name" }, Input(h, {
									name: "name",
									value: model.form.name ?? "",
									placeholder: "e.g., Apple Inc.",
									onInput: (value) => Message.FieldChanged({ name: "name", value }),
								})),
								Field(h, { label: "Symbol (optional)", for: "symbol" }, Input(h, {
									name: "symbol",
									value: model.form.symbol ?? "",
									placeholder: "e.g., AAPL",
									onInput: (value) => Message.FieldChanged({ name: "symbol", value }),
								})),
							),
						h.div
							.class("grid grid-cols-2 gap-4")
							.children(
								Field(h, { label: "Type", for: "type" }, NativeSelect(h, {
									name: "type",
									value: model.form.type ?? "stock",
									options: investmentTypes,
									onChange: (value) => Message.FieldChanged({ name: "type", value }),
								})),
								Field(h, { label: "Currency", for: "currency" }, NativeSelect(h, {
									name: "currency",
									value: model.form.currency ?? "KES",
									options: currencies,
									onChange: (value) => Message.FieldChanged({ name: "currency", value }),
								})),
							),
						Field(h, { label: "Quantity", for: "quantity" }, Input(h, {
							name: "quantity",
							type: "number",
							min: "0",
							step: "any",
							value: model.form.quantity ?? "",
							placeholder: "0",
							onInput: (value) => Message.FieldChanged({ name: "quantity", value }),
						})),
						h.div
							.class("grid grid-cols-2 gap-4")
							.children(
								Field(h, { label: "Purchase Price", for: "purchasePrice" }, Input(h, {
									name: "purchasePrice",
									type: "number",
									min: "0",
									step: "0.01",
									value: model.form.purchasePrice ?? "",
									placeholder: "0.00",
									onInput: (value) => Message.FieldChanged({ name: "purchasePrice", value }),
								})),
								Field(h, { label: "Current Price (optional)", for: "currentPrice" }, Input(h, {
									name: "currentPrice",
									type: "number",
									min: "0",
									step: "0.01",
									value: model.form.currentPrice ?? "",
									placeholder: "Same as purchase",
									onInput: (value) => Message.FieldChanged({ name: "currentPrice", value }),
								})),
							),
						Field(h, { label: "Purchase Date", for: "purchaseDate" }, Input(h, {
							name: "purchaseDate",
							type: "date",
							value: model.form.purchaseDate ?? "",
							onInput: (value) => Message.FieldChanged({ name: "purchaseDate", value }),
						})),
						model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
						h.div
							.class(dialogFooterClass)
							.children(
								DialogFooterButtons(h, {
									onCancel: Message.CloseDialog(),
									submitLabel: "Add Investment",
									pendingLabel: "Adding…",
									pending: model.pending,
								}),
							),
					),
			}),
		])
	},
})
