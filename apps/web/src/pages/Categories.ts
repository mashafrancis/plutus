import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { categories, transactions, type Category, type Transaction } from "../data/client"
import { cn } from "../kit/cn"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardHeader, CardTitle } from "../kit/primitives/Card"
import { NativeSelect, TabsView } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input } from "../kit/primitives/Input"
import { MenuView } from "../kit/primitives/Menu"
import { Icon } from "../kit/Icon"
import { CATEGORY_ICONS, CategoryGlyph, categoryIconName, categoryIconToStore } from "../kit/category-icon"
import { DialogFooterButtons, dialogFooterClass, ErrorState, menuTriggerClass, PageSkeleton } from "../kit/composites/shared"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import { pageScrollSubscription, visibleRange } from "../kit/virtual-list"
import { attempt, errorMessage, failed, loaded, loading, loadStream, valueOf, type Loaded } from "./data"
import { forgetCached, patchCached, rememberChange, rollbackCached, showToast, takeChange } from "../data/optimistic"

/** Dime's 24-colour category palette. */
export const CATEGORY_PALETTE = [
	"#279AF4", "#EC7A58", "#A6678A", "#C56AF7", "#6E7BF1", "#F3BF56",
	"#ED80A2", "#F6D24A", "#E34D63", "#61C7FA", "#7014F5", "#EB7068",
	"#84B4EB", "#4088AD", "#B8D6FA", "#C38D5D", "#A0ACF9", "#7CB0AA",
	"#F6D489", "#88997A", "#F1AF8A", "#2D4B7B", "#5FAF9F", "#D46D7F",
] as const

const SUGGESTED: Record<"expense" | "income", ReadonlyArray<{ name: string; icon: string }>> = {
	expense: [
		{ name: "Food", icon: "fork-knife" },
		{ name: "Transport", icon: "train" },
		{ name: "Rent", icon: "house" },
		{ name: "Subscriptions", icon: "repeat" },
		{ name: "Groceries", icon: "shopping-cart" },
		{ name: "Family", icon: "users" },
		{ name: "Utilities", icon: "lightning" },
		{ name: "Fashion", icon: "t-shirt" },
		{ name: "Healthcare", icon: "first-aid" },
		{ name: "Pets", icon: "dog" },
		{ name: "Sneakers", icon: "sneaker" },
		{ name: "Gifts", icon: "gift" },
	],
	income: [
		{ name: "Paycheck", icon: "money" },
		{ name: "Allowance", icon: "hand-coins" },
		{ name: "Part-Time", icon: "briefcase" },
		{ name: "Investments", icon: "chart-line-up" },
		{ name: "Gifts", icon: "gift" },
		{ name: "Tips", icon: "coins" },
	],
}

interface CategoriesData {
	readonly categories: ReadonlyArray<Category>
	readonly transactions: ReadonlyArray<Transaction>
}

type CategoryType = "expense" | "income"

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	tab: Schema.Literals(["expense", "income"]),
	dialog: Schema.Literals(["none", "form", "delete"]),
	editingId: Schema.NullOr(Schema.String),
	deleteId: Schema.NullOr(Schema.String),
	reassignTo: Schema.String,
	form: Schema.Record(Schema.String, Schema.String),
	openMenu: Schema.NullOr(Schema.String),
	pending: Schema.Boolean,
	formError: Schema.NullOr(Schema.String),
	scrollTop: Schema.Number,
	viewport: Schema.Number,
	listOffset: Schema.Number,
	rowHeight: Schema.Number,
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Loaded: { result: Schema.Unknown },
	Retry: {},
	TabChanged: { tab: Schema.String },
	OpenCreate: {},
	OpenEdit: { id: Schema.String },
	OpenDelete: { id: Schema.String },
	CloseDialog: {},
	FieldChanged: { name: Schema.String, value: Schema.String },
	ReassignChanged: { value: Schema.String },
	AddSuggestion: { name: Schema.String, icon: Schema.String },
	Submit: {},
	Saved: {},
	SaveFailed: { error: Schema.String },
	ConfirmDelete: {},
	MenuChanged: { id: Schema.NullOr(Schema.String) },
	MenuPicked: { id: Schema.String, action: Schema.String },
	DrawingReady: {},
	Scrolled: {
		scrollTop: Schema.Number,
		viewport: Schema.Number,
		listOffset: Schema.Number,
		rowHeight: Schema.Number,
	},
})
type Message = typeof Message.Type

const loadData = async (): Promise<CategoriesData> => {
	const [categoryResult, transactionResult] = await Promise.all([
		categories.list(),
		transactions.listAll(),
	])
	return { categories: categoryResult.categories, transactions: transactionResult.transactions }
}

const Load = Command.make("LoadCategories", {}, () =>
	attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
)

const Save = Command.make(
	"SaveCategory",
	{ args: { id: Schema.NullOr(Schema.String), form: Schema.Record(Schema.String, Schema.String) } },
	({ id, form }) =>
		Effect.promise(async () => {
			try {
				const input = {
					name: (form.name ?? "").trim(),
					icon: categoryIconToStore(form.icon ?? ""),
					color: form.color || CATEGORY_PALETTE[0],
					type: form.type === "income" ? ("income" as const) : ("expense" as const),
				}
				if (id) await categories.update(id, input)
				else await categories.create(input)
				return Message.Saved()
			} catch (error) {
				rollbackCached("categories")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const AddSuggestion = Command.make(
	"AddSuggestedCategory",
	{ args: { name: Schema.String, icon: Schema.String, type: Schema.String, color: Schema.String } },
	({ name, icon, type, color }) =>
		Effect.promise(async () => {
			try {
				await categories.create({ name, icon, color, type: type === "income" ? "income" : "expense" })
				return Message.Saved()
			} catch (error) {
				return Message.Loaded({ result: failed(errorMessage(error)) })
			}
		}),
)

const Delete = Command.make(
	"DeleteCategory",
	{ args: { id: Schema.String, reassignTo: Schema.String } },
	({ id, reassignTo }) =>
		Effect.promise(async () => {
			try {
				await categories.delete(id, reassignTo || undefined)
				showToast("Category deleted", { resource: "categories", id })
				return Message.Saved()
			} catch (error) {
				rollbackCached("categories")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const Reorder = Command.make("ReorderCategories", { args: { ids: Schema.Array(Schema.String) } }, ({ ids }) =>
	Effect.promise(async () => {
		try {
			await categories.reorder([...ids])
			return Message.Saved()
		} catch (error) {
			return Message.Loaded({ result: failed(errorMessage(error)) })
		}
	}),
)

/** Picks the palette colour used by the fewest existing categories. */
export const nextPaletteColor = (used: ReadonlyArray<string>): string => {
	const counts = CATEGORY_PALETTE.map((color) => used.filter((item) => item.toUpperCase() === color).length)
	const minimum = Math.min(...counts)
	return CATEGORY_PALETTE[counts.indexOf(minimum)] ?? CATEGORY_PALETTE[0]
}

const sorted = (list: ReadonlyArray<Category>, type: CategoryType) =>
	list
		.filter((category) => category.type === type)
		.slice()
		.sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0) || a.name.localeCompare(b.name))

export const CategoriesPage = Html.component({
	name: "CategoriesPage",
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<CategoriesData>(),
		tab: "expense" as const,
		dialog: "none" as const,
		editingId: null,
		deleteId: null,
		reassignTo: "",
		form: {},
		openMenu: null,
		pending: false,
		formError: null,
			drawingEpoch: 0,
		scrollTop: 0,
		viewport: 800,
		listOffset: 0,
		rowHeight: 56,
	}),
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Scrolled: ($, window) => $.evolve(window),
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<CategoriesData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<CategoriesData>() }).run(Load.make()),
		TabChanged: ($, { tab }) => $.evolve({ tab: tab === "income" ? "income" : "expense" }),
		OpenCreate: ($) => {
			const used = valueOf($.model.data as Loaded<CategoriesData>)?.categories.map((category) => category.color) ?? []
			return $.evolve({
				dialog: "form",
				editingId: null,
				formError: null,
				form: { name: "", icon: "tag", color: nextPaletteColor(used), type: $.model.tab },
			})
		},
		OpenEdit: ($, { id }) => {
			const category = valueOf($.model.data as Loaded<CategoriesData>)?.categories.find((item) => item.id === id)
			if (!category) return $.model
			return $.evolve({
				dialog: "form",
				editingId: id,
				openMenu: null,
				formError: null,
				form: { name: category.name, icon: category.icon, color: category.color, type: category.type },
			})
		},
		OpenDelete: ($, { id }) => {
			if ($.model.pending) return $.model
			const data = valueOf($.model.data as Loaded<CategoriesData>)
			if (!data) return $.model
			rememberChange("categories", data)
			const next = { ...data, categories: data.categories.filter((item) => item.id !== id) }
			patchCached("categories", (key) => key.startsWith("GET /api/categories"), (value) => {
				const current = value as { categories?: Category[] }
				if (!Array.isArray(current.categories)) return value
				return { ...current, categories: current.categories.filter((item) => item.id !== id) }
			})
			return $.evolve({ dialog: "none", deleteId: id, openMenu: null, pending: true, data: loaded(next) }).run(
				Delete.make({ id, reassignTo: "" }),
			)
		},
		CloseDialog: ($) => $.evolve({ dialog: "none", formError: null, deleteId: null }),
		FieldChanged: ($, { name, value }) => $.evolve({ form: { ...$.model.form, [name]: value } }),
		ReassignChanged: ($, { value }) => $.evolve({ reassignTo: value }),
		AddSuggestion: ($, { name, icon }) => {
			const used = valueOf($.model.data as Loaded<CategoriesData>)?.categories.map((category) => category.color) ?? []
			return $.run(AddSuggestion.make({ name, icon, type: $.model.tab, color: nextPaletteColor(used) }))
		},
		Submit: ($) => {
			if ($.model.pending) return $.model
			if (!($.model.form.name ?? "").trim()) return $.evolve({ formError: "Category name is required" })
			const data = valueOf($.model.data as Loaded<CategoriesData>)
			if (!data) return $.model
			const category: Category = {
				id: $.model.editingId ?? `optimistic-${Date.now()}`,
				name: ($.model.form.name ?? "").trim(),
				icon: categoryIconToStore($.model.form.icon ?? ""),
				color: $.model.form.color || CATEGORY_PALETTE[0] || "#64748b",
				type: $.model.form.type === "income" ? "income" : "expense",
				isDefault: false,
			}
			rememberChange("categories", data)
			const next = {
				...data,
				categories: $.model.editingId
					? data.categories.map((item) => (item.id === $.model.editingId ? { ...item, ...category, id: item.id, isDefault: item.isDefault } : item))
					: [...data.categories, category],
			}
			patchCached("categories", (key) => key.startsWith("GET /api/categories"), (value) => {
				const current = value as { categories?: Category[] }
				if (!Array.isArray(current.categories)) return value
				return {
					...current,
					categories: $.model.editingId
						? current.categories.map((item) => (item.id === $.model.editingId ? { ...item, ...category, id: item.id } : item))
						: [...current.categories, category],
				}
			})
			return $.evolve({
				data: loaded(next),
				pending: true,
				formError: null,
				dialog: "none",
			}).run(Save.make({ id: $.model.editingId, form: $.model.form }))
		},
		Saved: ($) => {
			forgetCached("categories")
			takeChange("categories")
			return $.evolve({ pending: false, dialog: "none", editingId: null, deleteId: null }).run(Load.make())
		},
		SaveFailed: ($, { error }) => {
			const previous = takeChange<CategoriesData>("categories")
			rollbackCached("categories")
			showToast(error)
			return $.evolve({
				pending: false,
				data: previous ? loaded(previous) : $.model.data,
				formError: $.model.deleteId ? null : error,
				dialog: $.model.deleteId ? "none" : "form",
				deleteId: null,
			})
		},
		ConfirmDelete: ($) => {
			const id = $.model.deleteId
			if (!id) return $.model
			return $.evolve({ pending: true, formError: null }).run(Delete.make({ id, reassignTo: $.model.reassignTo }))
		},
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		MenuPicked: ($, { id, action }) => {
			const data = valueOf($.model.data as Loaded<CategoriesData>)
			const category = data?.categories.find((item) => item.id === id)
			if (action === "edit" && category) {
				return $.evolve({
					dialog: "form",
					editingId: id,
					openMenu: null,
					formError: null,
					form: { name: category.name, icon: category.icon, color: category.color, type: category.type },
				})
			}
			if (action === "delete" && category && data) {
				if ($.model.pending) return $.evolve({ openMenu: null })
				rememberChange("categories", data)
				const next = { ...data, categories: data.categories.filter((item) => item.id !== id) }
				patchCached("categories", (key) => key.startsWith("GET /api/categories"), (value) => {
					const current = value as { categories?: Category[] }
					if (!Array.isArray(current.categories)) return value
					return { ...current, categories: current.categories.filter((item) => item.id !== id) }
				})
				return $.evolve({ dialog: "none", deleteId: id, openMenu: null, pending: true, data: loaded(next) }).run(
					Delete.make({ id, reassignTo: "" }),
				)
			}
			if ((action === "up" || action === "down") && category && data) {
				const list = sorted(data.categories, category.type).map((item) => item.id)
				const index = list.indexOf(id)
				const target = action === "up" ? index - 1 : index + 1
				if (target < 0 || target >= list.length) return $.evolve({ openMenu: null })
				const next = [...list]
				const [moved] = next.splice(index, 1)
				if (moved) next.splice(target, 0, moved)
				const other = sorted(data.categories, category.type === "expense" ? "income" : "expense").map((item) => item.id)
				return $.evolve({ openMenu: null }).run(Reorder.make({ ids: [...next, ...other] }))
			}
			return $.evolve({ openMenu: null })
		},
	},
	subscriptions: () => [
		drawingReadySubscription(Message.DrawingReady()),
		pageScrollSubscription((window) => Message.Scrolled(window), "[data-virtual-row]", 56),
		Subscription.make(
			"categories-data",
			loadStream(loadData, ["categories", "transactions"]).pipe(Stream.map((result) => Message.Loaded({ result }))),
		),
	],
	view: (h, model) => {
		const data = valueOf(model.data as Loaded<CategoriesData>)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, { message: "We couldn't load your categories.", onRetry: Message.Retry() })
			}
			return PageSkeleton(h, { page: "categories" })
		}

		const list = sorted(data.categories, model.tab)
		const range = visibleRange(list.length, model.scrollTop - model.listOffset, model.viewport, model.rowHeight)
		const usage = new Map<string, number>()
		for (const transaction of data.transactions) {
			usage.set(transaction.categoryId, (usage.get(transaction.categoryId) ?? 0) + 1)
		}
		const existingNames = new Set(data.categories.filter((category) => category.type === model.tab).map((category) => category.name.toLowerCase()))
		const suggestions = SUGGESTED[model.tab].filter((item) => !existingNames.has(item.name.toLowerCase()))
		return Page(h, [
			PageHeader(h, {
				title: "Categories",
				action: Button(h, {}, [Icon(h, { name: "plus" }), "New category"]).on("click", Message.OpenCreate()),
			}),
			TabsView(h, {
				key: "category-type",
				value: model.tab,
				tabs: [
					{ value: "expense", label: "Expenses" },
					{ value: "income", label: "Income" },
				],
				onSelect: (tab) => Message.TabChanged({ tab }),
			}),
			Card(h, {}, [
				CardContent(h, { className: "pt-4" }, [
					list.length === 0
						? EmptyState(h, {
								drawing: "checkout",
								title: "No categories yet",
								description: "Add a category to sort spending and income.",
							})
						: h.ul.attrs({ class: "flex flex-col", "data-virtual-list": "" }).children(
								range.start > 0
									? h.li.attrs({ style: `height:${range.start * model.rowHeight}px`, "aria-hidden": "true" })
									: null,
								...list.slice(range.start, range.end).map((category, offset) => {
									const index = range.start + offset
									return h.li
										.key(category.id)
										.attrs({ class: "flex items-center gap-3 py-2", "data-virtual-row": "" })
										.children(
											h.span
												.attrs({
													class: "flex size-10 shrink-0 items-center justify-center rounded-full text-lg",
													style: `background-color: ${/^#[0-9a-f]{3,8}$/i.test(category.color) ? `${category.color}22` : "var(--muted)"}`,
												})
												.children(CategoryGlyph(h, category.icon, "size-5")),
											h.button
												.attrs({ type: "button", class: "flex min-h-11 min-w-0 flex-1 flex-col items-start justify-center text-left" })
												.on("click", Message.OpenEdit({ id: category.id }))
												.children(
													h.span.class("flex items-center gap-2").children(
														h.span.attrs({
															class: "size-2.5 rounded-full",
															style: `background-color: ${/^#[0-9a-f]{3,8}$/i.test(category.color) ? category.color : "var(--muted-foreground)"}`,
															"aria-hidden": "true",
														}),
														category.name,
													),
													h.span
														.class("text-muted-foreground text-xs")
														.children(`${usage.get(category.id) ?? 0} transactions`),
												),
											h.div.class("flex items-center gap-1").children(
												Button(h, { variant: "ghost", size: "icon-sm", label: `Move ${category.name} up`, disabled: index === 0 }, [
													Icon(h, { name: "caret-up", className: "size-3" }),
												]).on("click", Message.MenuPicked({ id: category.id, action: "up" })),
												Button(h, { variant: "ghost", size: "icon-sm", label: `Move ${category.name} down`, disabled: index === list.length - 1 }, [
													Icon(h, { name: "caret-down", className: "size-3" }),
												]).on("click", Message.MenuPicked({ id: category.id, action: "down" })),
												MenuView(h, {
													key: `category-menu-${category.id}`,
													open: model.openMenu === category.id,
													trigger: [Icon(h, { name: "dots-three" })],
													triggerClassName: menuTriggerClass,
													triggerLabel: `Actions for ${category.name}`,
													items: [
														{ value: "edit", label: "Edit", icon: "pencil-simple" },
														{ value: "delete", label: "Delete", icon: "trash", destructive: true },
													],
													onOpenChange: (open) => Message.MenuChanged({ id: open ? category.id : null }),
													onPick: (action) => Message.MenuPicked({ id: category.id, action }),
												}),
											),
										)
								}),
								range.end < list.length
									? h.li.attrs({
											style: `height:${(list.length - range.end) * model.rowHeight}px`,
											"aria-hidden": "true",
										})
									: null,
							),
				]),
			]),
			suggestions.length > 0
				? Card(h, {}, [
						CardHeader(h, {}, [CardTitle(h, {}, ["Suggested categories"])]),
						CardContent(h, {}, [
							h.div.class("flex flex-wrap gap-2").children(
								suggestions.map((item) =>
									h.span.key(item.name).children(
										Button(h, { variant: "outline", size: "sm" }, [CategoryGlyph(h, item.icon), item.name, Icon(h, { name: "plus" })]).on(
											"click",
											Message.AddSuggestion({ name: item.name, icon: item.icon }),
										),
									),
								),
							),
						]),
					])
				: null,
			DialogView(h, {
				key: "category-form",
				open: model.dialog === "form",
				title: model.editingId ? "Edit category" : "New category",
				onClose: Message.CloseDialog(),
				content: h.form
					.class("flex flex-col gap-4")
					.on("submit", Message.Submit())
					.children(
						model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
						h.div.class("flex items-center gap-3").children(
							h.span
								.attrs({
									class: "flex size-14 items-center justify-center rounded-full text-lg",
									style: `background-color: ${/^#[0-9a-f]{3,8}$/i.test(model.form.color ?? "") ? `${model.form.color}33` : "var(--muted)"}`,
								})
								.children(CategoryGlyph(h, model.form.icon || "tag", "size-5")),
							h.div.class("flex-1").children(
								Field(h, { label: "Name", for: "name" }, Input(h, {
									name: "name",
									value: model.form.name ?? "",
									onInput: (value) => Message.FieldChanged({ name: "name", value }),
								})),
							),
						),
						model.editingId
							? null
							: Field(
									h,
									{ label: "Type", for: "type" },
									NativeSelect(h, {
										name: "type",
										value: model.form.type ?? "expense",
										options: [
											{ value: "expense", label: "Expense" },
											{ value: "income", label: "Income" },
										],
										onChange: (value) => Message.FieldChanged({ name: "type", value }),
									}),
								),
						h.div.class("flex flex-col gap-2").children(
							h.span.class("text-sm").children("Icon"),
							h.div
								.attrs({ role: "radiogroup", "aria-label": "Icon", class: "grid max-h-52 grid-cols-6 gap-1 overflow-y-auto md:max-h-40 md:grid-cols-9" })
								.children(
									CATEGORY_ICONS.map((icon) =>
										h.button
											.key(icon)
											.attrs({
												type: "button",
												role: "radio",
												"aria-checked": categoryIconName(model.form.icon ?? "") === icon ? "true" : "false",
												"aria-label": icon,
												class: cn(
													"flex size-11 items-center justify-center rounded-md hover:bg-muted md:size-8",
													categoryIconName(model.form.icon ?? "") === icon && "bg-muted border-2 border-primary",
												),
											})
											.on("click", Message.FieldChanged({ name: "icon", value: icon }))
											.children(Icon(h, { name: icon, className: "size-4" })),
									),
								),
						),
						h.div.class("flex flex-col gap-2").children(
							h.span.class("text-sm").children("Colour"),
							h.div
								.attrs({ role: "radiogroup", "aria-label": "Colour", class: "grid grid-cols-6 gap-2 md:grid-cols-8" })
								.children(
									CATEGORY_PALETTE.map((color) =>
										h.button
											.key(color)
											.attrs({
												type: "button",
												role: "radio",
												"aria-checked": (model.form.color ?? "").toUpperCase() === color ? "true" : "false",
												"aria-label": `Colour ${color}`,
												class: cn(
													"size-11 rounded-full border-2 border-transparent transition-colors md:size-7",
													(model.form.color ?? "").toUpperCase() === color && "outline-2 outline-offset-2 outline-foreground",
												),
												style: `background-color: ${color}`,
											})
											.on("click", Message.FieldChanged({ name: "color", value: color })),
									),
								),
						),
						h.div
							.class(dialogFooterClass)
							.children(
								DialogFooterButtons(h, {
									onCancel: Message.CloseDialog(),
									submitLabel: model.editingId ? "Save changes" : "Create category",
									pendingLabel: "Saving…",
									pending: model.pending,
								}),
							),
					),
			}),
		])
	},
})
