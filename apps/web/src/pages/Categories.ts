import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import { categories, transactions, type Category, type Transaction } from "../data/client"
import { cn } from "../kit/cn"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { NativeSelect, TabsView } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input } from "../kit/primitives/Input"
import { MenuView } from "../kit/primitives/Menu"
import { Icon } from "../kit/Icon"
import { DialogFooterButtons, ErrorState, menuTriggerClass, PageSkeleton } from "../kit/composites/shared"
import { attempt, errorMessage, failed, loading, loadStream, valueOf, type Loaded } from "./data"

/** Dime's 24-colour category palette. */
export const CATEGORY_PALETTE = [
	"#279AF4", "#EC7A58", "#A6678A", "#C56AF7", "#6E7BF1", "#F3BF56",
	"#ED80A2", "#F6D24A", "#E34D63", "#61C7FA", "#7014F5", "#EB7068",
	"#84B4EB", "#4088AD", "#B8D6FA", "#C38D5D", "#A0ACF9", "#7CB0AA",
	"#F6D489", "#88997A", "#F1AF8A", "#2D4B7B", "#5FAF9F", "#D46D7F",
] as const

const EMOJIS = [
	"🍔", "🛒", "🚆", "🚗", "🏠", "💡", "🔄", "👔", "🚑", "💊", "🐕", "👟",
	"🎁", "🎮", "🎬", "✈️", "📚", "☕", "🍺", "💇", "📱", "🧾", "🏋️", "👶",
	"💰", "🤑", "💼", "💹", "🧧", "🪙", "🏦", "📈", "🎓", "🛠️", "🧴", "🍕",
]

const SUGGESTED: Record<"expense" | "income", ReadonlyArray<{ name: string; emoji: string }>> = {
	expense: [
		{ name: "Food", emoji: "🍔" },
		{ name: "Transport", emoji: "🚆" },
		{ name: "Rent", emoji: "🏠" },
		{ name: "Subscriptions", emoji: "🔄" },
		{ name: "Groceries", emoji: "🛒" },
		{ name: "Family", emoji: "👨‍👩‍👦" },
		{ name: "Utilities", emoji: "💡" },
		{ name: "Fashion", emoji: "👔" },
		{ name: "Healthcare", emoji: "🚑" },
		{ name: "Pets", emoji: "🐕" },
		{ name: "Sneakers", emoji: "👟" },
		{ name: "Gifts", emoji: "🎁" },
	],
	income: [
		{ name: "Paycheck", emoji: "💰" },
		{ name: "Allowance", emoji: "🤑" },
		{ name: "Part-Time", emoji: "💼" },
		{ name: "Investments", emoji: "💹" },
		{ name: "Gifts", emoji: "🧧" },
		{ name: "Tips", emoji: "🪙" },
	],
}

interface CategoriesData {
	readonly categories: ReadonlyArray<Category>
	readonly transactions: ReadonlyArray<Transaction>
}

type CategoryType = "expense" | "income"

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	tab: Schema.Literals(["expense", "income"]),
	dialog: Schema.Literals(["none", "form", "delete"]),
	editingId: Schema.NullOr(Schema.String),
	deleteId: Schema.NullOr(Schema.String),
	reassignTo: Schema.String,
	form: Schema.Record(Schema.String, Schema.String),
	openMenu: Schema.NullOr(Schema.String),
	pending: Schema.Boolean,
	formError: Schema.NullOr(Schema.String),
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
	AddSuggestion: { name: Schema.String, emoji: Schema.String },
	Submit: {},
	Saved: {},
	SaveFailed: { error: Schema.String },
	ConfirmDelete: {},
	MenuChanged: { id: Schema.NullOr(Schema.String) },
	MenuPicked: { id: Schema.String, action: Schema.String },
})
type Message = typeof Message.Type

const loadData = async (): Promise<CategoriesData> => {
	const [categoryResult, transactionResult] = await Promise.all([
		categories.list(),
		transactions.list({ limit: 500 }),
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
					icon: (form.icon ?? "").trim() || "🏷️",
					color: form.color || CATEGORY_PALETTE[0],
					type: form.type === "income" ? ("income" as const) : ("expense" as const),
				}
				if (id) await categories.update(id, input)
				else await categories.create(input)
				return Message.Saved()
			} catch (error) {
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const AddSuggestion = Command.make(
	"AddSuggestedCategory",
	{ args: { name: Schema.String, emoji: Schema.String, type: Schema.String, color: Schema.String } },
	({ name, emoji, type, color }) =>
		Effect.promise(async () => {
			try {
				await categories.create({ name, icon: emoji, color, type: type === "income" ? "income" : "expense" })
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
				return Message.Saved()
			} catch (error) {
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
	}),
	update: {
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<CategoriesData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<CategoriesData>() }).run(Load.make()),
		TabChanged: ($, { tab }) => $.evolve({ tab: tab === "income" ? "income" : "expense" }),
		OpenCreate: ($) => {
			const used = valueOf($.model.data as Loaded<CategoriesData>)?.categories.map((category) => category.color) ?? []
			return $.evolve({
				dialog: "form",
				editingId: null,
				formError: null,
				form: { name: "", icon: "🏷️", color: nextPaletteColor(used), type: $.model.tab },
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
			const data = valueOf($.model.data as Loaded<CategoriesData>)
			const category = data?.categories.find((item) => item.id === id)
			const fallback = data?.categories.find((item) => item.id !== id && item.type === category?.type)
			return $.evolve({ dialog: "delete", deleteId: id, reassignTo: fallback?.id ?? "", openMenu: null, formError: null })
		},
		CloseDialog: ($) => $.evolve({ dialog: "none", formError: null, deleteId: null }),
		FieldChanged: ($, { name, value }) => $.evolve({ form: { ...$.model.form, [name]: value } }),
		ReassignChanged: ($, { value }) => $.evolve({ reassignTo: value }),
		AddSuggestion: ($, { name, emoji }) => {
			const used = valueOf($.model.data as Loaded<CategoriesData>)?.categories.map((category) => category.color) ?? []
			return $.run(AddSuggestion.make({ name, emoji, type: $.model.tab, color: nextPaletteColor(used) }))
		},
		Submit: ($) => {
			if (!($.model.form.name ?? "").trim()) return $.evolve({ formError: "Category name is required" })
			return $.evolve({ pending: true, formError: null }).run(Save.make({ id: $.model.editingId, form: $.model.form }))
		},
		Saved: ($) => $.evolve({ pending: false, dialog: "none", editingId: null, deleteId: null }).run(Load.make()),
		SaveFailed: ($, { error }) => $.evolve({ pending: false, formError: error }),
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
				const fallback = data.categories.find((item) => item.id !== id && item.type === category.type)
				return $.evolve({ dialog: "delete", deleteId: id, reassignTo: fallback?.id ?? "", openMenu: null, formError: null })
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
			return PageSkeleton(h, { cards: 1 })
		}

		const list = sorted(data.categories, model.tab)
		const usage = new Map<string, number>()
		for (const transaction of data.transactions) {
			usage.set(transaction.categoryId, (usage.get(transaction.categoryId) ?? 0) + 1)
		}
		const existingNames = new Set(data.categories.filter((category) => category.type === model.tab).map((category) => category.name.toLowerCase()))
		const suggestions = SUGGESTED[model.tab].filter((item) => !existingNames.has(item.name.toLowerCase()))
		const deleteTarget = data.categories.find((category) => category.id === model.deleteId)
		const reassignOptions = data.categories.filter(
			(category) => category.id !== model.deleteId && category.type === deleteTarget?.type,
		)

		return Page(h, [
			PageHeader(h, {
				title: "Categories",
				description: "Organise spending and income with emoji and colours",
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
						? h.p.class("py-6 text-center text-muted-foreground text-sm").children("No categories yet")
						: h.ul.class("flex flex-col").children(
								list.map((category, index) =>
									h.li
										.key(category.id)
										.class("flex items-center gap-3 border-b py-2.5 last:border-0")
										.children(
											h.span
												.attrs({
													class: "flex size-10 shrink-0 items-center justify-center rounded-full text-lg",
													style: `background-color: ${/^#[0-9a-f]{3,8}$/i.test(category.color) ? `${category.color}22` : "var(--muted)"}`,
												})
												.children(category.icon),
											h.button
												.attrs({ type: "button", class: "flex min-w-0 flex-1 flex-col items-start text-left" })
												.on("click", Message.OpenEdit({ id: category.id }))
												.children(
													h.span.class("flex items-center gap-2 font-medium").children(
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
													Icon(h, { name: "caret-up" }),
												]).on("click", Message.MenuPicked({ id: category.id, action: "up" })),
												Button(h, { variant: "ghost", size: "icon-sm", label: `Move ${category.name} down`, disabled: index === list.length - 1 }, [
													Icon(h, { name: "caret-down" }),
												]).on("click", Message.MenuPicked({ id: category.id, action: "down" })),
												MenuView(h, {
													key: `category-menu-${category.id}`,
													open: model.openMenu === category.id,
													trigger: [Icon(h, { name: "dots-three", weight: "bold" })],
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
										),
								),
							),
				]),
			]),
			suggestions.length > 0
				? Card(h, {}, [
						CardHeader(h, {}, [
							CardTitle(h, {}, ["Suggested categories"]),
							CardDescription(h, {}, ["Add a common category with one tap"]),
						]),
						CardContent(h, {}, [
							h.div.class("flex flex-wrap gap-2").children(
								suggestions.map((item) =>
									h.span.key(item.name).children(
										Button(h, { variant: "outline", size: "sm" }, [`${item.emoji} ${item.name}`, Icon(h, { name: "plus" })]).on(
											"click",
											Message.AddSuggestion({ name: item.name, emoji: item.emoji }),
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
									class: "flex size-14 items-center justify-center rounded-full text-3xl",
									style: `background-color: ${/^#[0-9a-f]{3,8}$/i.test(model.form.color ?? "") ? `${model.form.color}33` : "var(--muted)"}`,
								})
								.children(model.form.icon || "🏷️"),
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
							h.span.class("font-medium text-sm").children("Emoji"),
							h.div
								.attrs({ role: "radiogroup", "aria-label": "Emoji", class: "grid max-h-40 grid-cols-9 gap-1 overflow-y-auto" })
								.children(
									EMOJIS.map((emoji) =>
										h.button
											.key(emoji)
											.attrs({
												type: "button",
												role: "radio",
												"aria-checked": model.form.icon === emoji ? "true" : "false",
												"aria-label": emoji,
												class: cn(
													"flex size-8 items-center justify-center rounded-md text-lg hover:bg-muted",
													model.form.icon === emoji && "bg-muted ring-2 ring-primary",
												),
											})
											.on("click", Message.FieldChanged({ name: "icon", value: emoji }))
											.children(emoji),
									),
								),
							Input(h, {
								name: "icon",
								value: model.form.icon ?? "",
								label: "Custom emoji",
								placeholder: "Or type any emoji",
								onInput: (value) => Message.FieldChanged({ name: "icon", value: [...value].slice(-2).join("") }),
							}),
						),
						h.div.class("flex flex-col gap-2").children(
							h.span.class("font-medium text-sm").children("Colour"),
							h.div
								.attrs({ role: "radiogroup", "aria-label": "Colour", class: "grid grid-cols-8 gap-2" })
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
													"size-7 rounded-full ring-offset-2 ring-offset-background transition-shadow",
													(model.form.color ?? "").toUpperCase() === color && "ring-2 ring-foreground",
												),
												style: `background-color: ${color}`,
											})
											.on("click", Message.FieldChanged({ name: "color", value: color })),
									),
								),
						),
						h.div
							.class("-mx-4 -mb-4 flex flex-col-reverse gap-2 rounded-b-xl border-t bg-muted/50 p-4 sm:flex-row sm:justify-end")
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
			DialogView(h, {
				key: "category-delete",
				open: model.dialog === "delete",
				title: deleteTarget ? `Delete "${deleteTarget.name}"?` : "Delete category?",
				description: "Transactions in this category move to the category you choose.",
				onClose: Message.CloseDialog(),
				content: h.div.class("flex flex-col gap-3").children(
					model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
					reassignOptions.length > 0
						? Field(
								h,
								{ label: "Move transactions to", for: "reassignTo" },
								NativeSelect(h, {
									name: "reassignTo",
									value: model.reassignTo,
									options: reassignOptions.map((category) => ({
										value: category.id,
										label: `${category.icon} ${category.name}`,
									})),
									onChange: (value) => Message.ReassignChanged({ value }),
								}),
							)
						: Alert(h, { message: "There is no other category of this type to move transactions to." }),
				),
				footer: [
					Button(h, { variant: "outline" }, ["Cancel"]).on("click", Message.CloseDialog()),
					Button(h, { variant: "destructive", disabled: model.pending }, [model.pending ? "Deleting…" : "Delete"]).on(
						"click",
						Message.ConfirmDelete(),
					),
				],
			}),
		])
	},
})
