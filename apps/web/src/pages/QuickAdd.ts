import { Effect, Schema, Stream } from "effect"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	accounts,
	categories,
	quickAdd,
	type Account,
	type Category,
	type QuickAddTemplate,
} from "../data/client"
import { formatCurrency } from "../kit/format"
import { Icon } from "../kit/Icon"
import { CategoryGlyph } from "../kit/category-icon"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { NativeSelect } from "../kit/primitives/Controls"
import { DialogView } from "../kit/primitives/Dialog"
import { Alert, EmptyState, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Field, Input } from "../kit/primitives/Input"
import { MenuView } from "../kit/primitives/Menu"
import { DialogFooterButtons, dialogFooterClass, ErrorState, menuTriggerClass, PageSkeleton } from "../kit/composites/shared"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import { attempt, errorMessage, loaded, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"
import { forgetCached, patchCached, rememberChange, rollbackCached, showToast, takeChange } from "../data/optimistic"

const MAX_TEMPLATES = 4

interface QuickAddData {
	readonly templates: ReadonlyArray<QuickAddTemplate>
	readonly accounts: ReadonlyArray<Account>
	readonly categories: ReadonlyArray<Category>
}

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	dialog: Schema.Literals(["none", "form", "delete"]),
	editingId: Schema.NullOr(Schema.String),
	deleteId: Schema.NullOr(Schema.String),
	form: Schema.Record(Schema.String, Schema.String),
	openMenu: Schema.NullOr(Schema.String),
	pending: Schema.Boolean,
	formError: Schema.NullOr(Schema.String),
	notice: Schema.NullOr(Schema.String),
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Loaded: { result: Schema.Unknown },
	Retry: {},
	OpenCreate: {},
	OpenEdit: { id: Schema.String },
	OpenDelete: { id: Schema.String },
	CloseDialog: {},
	FieldChanged: { name: Schema.String, value: Schema.String },
	Submit: {},
	Saved: {},
	SaveFailed: { error: Schema.String },
	LogFailed: { error: Schema.String },
	ConfirmDelete: {},
	Deleted: {},
	Log: { id: Schema.String },
	Logged: { name: Schema.String },
	MenuChanged: { id: Schema.NullOr(Schema.String) },
	MenuPicked: { id: Schema.String, action: Schema.String },
	DrawingReady: {},
})
type Message = typeof Message.Type

const loadData = async (): Promise<QuickAddData> => {
	const [templateResult, accountResult, categoryResult] = await Promise.all([
		quickAdd.list(),
		accounts.list(),
		categories.list(),
	])
	return {
		templates: templateResult.templates,
		accounts: accountResult.accounts,
		categories: categoryResult.categories,
	}
}

const Load = Command.make("LoadQuickAdd", {}, () =>
	attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
)

const Save = Command.make(
	"SaveQuickAdd",
	{
		args: {
			id: Schema.NullOr(Schema.String),
			form: Schema.Record(Schema.String, Schema.String),
			currency: Schema.String,
			sortOrder: Schema.Number,
		},
	},
	({ id, form, currency, sortOrder }) =>
		Effect.promise(async () => {
			try {
				const input = {
					name: (form.name ?? "").trim(),
					accountId: form.accountId ?? "",
					categoryId: form.categoryId ?? "",
					type: form.type === "income" ? ("income" as const) : ("expense" as const),
					amount: numberFrom(form.amount ?? ""),
					currency,
					note: (form.note ?? "").trim() || null,
					sortOrder,
				}
				if (id) await quickAdd.update(id, input)
				else await quickAdd.create(input)
				return Message.Saved()
			} catch (error) {
				rollbackCached("quick-add")
				return Message.SaveFailed({ error: errorMessage(error) })
			}
		}),
)

const Delete = Command.make("DeleteQuickAdd", { args: { id: Schema.String } }, ({ id }) =>
	Effect.promise(async () => {
		try {
			await quickAdd.delete(id)
			showToast("Template deleted", { resource: "quick-add", id })
			return Message.Deleted()
		} catch (error) {
			rollbackCached("quick-add")
			return Message.SaveFailed({ error: errorMessage(error) })
		}
	}),
)

const Log = Command.make("LogQuickAdd", { args: { id: Schema.String, name: Schema.String } }, ({ id, name }) =>
	Effect.promise(async () => {
		try {
			await quickAdd.log(id)
			return Message.Logged({ name })
		} catch (error) {
			return Message.LogFailed({ error: errorMessage(error) })
		}
	}),
)

const formFor = (template: QuickAddTemplate | undefined, data: QuickAddData | null): Record<string, string> => {
	if (template) {
		return {
			name: template.name,
			accountId: template.accountId,
			categoryId: template.categoryId,
			type: template.type,
			amount: String(template.amount),
			note: template.note ?? "",
		}
	}
	return {
		name: "",
		accountId: data?.accounts[0]?.id ?? "",
		categoryId: data?.categories.find((category) => category.type === "expense")?.id ?? "",
		type: "expense",
		amount: "",
		note: "",
	}
}

export const QuickAddPage = Html.component({
	name: "QuickAddPage",
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<QuickAddData>(),
		dialog: "none" as const,
		editingId: null,
		deleteId: null,
		form: {},
		openMenu: null,
		pending: false,
		formError: null,
		notice: null,
			drawingEpoch: 0,
	}),
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<QuickAddData>, pending: false }),
		Retry: ($) => $.evolve({ data: loading<QuickAddData>() }).run(Load.make()),
		OpenCreate: ($) =>
			$.evolve({
				dialog: "form",
				editingId: null,
				formError: null,
				form: formFor(undefined, valueOf($.model.data as Loaded<QuickAddData>)),
			}),
		OpenEdit: ($, { id }) => {
			const data = valueOf($.model.data as Loaded<QuickAddData>)
			const template = data?.templates.find((item) => item.id === id)
			if (!template || !data) return $.evolve({ openMenu: null })
			return $.evolve({ dialog: "form", editingId: id, openMenu: null, formError: null, form: formFor(template, data) })
		},
		OpenDelete: ($, { id }) => {
			if ($.model.pending) return $.model
			const data = valueOf($.model.data as Loaded<QuickAddData>)
			if (!data) return $.model
			rememberChange("quick-add", data)
			const next = { ...data, templates: data.templates.filter((item) => item.id !== id) }
			patchCached("quick-add", (key) => key.startsWith("GET /api/quick-add"), (value) => {
				const current = value as { templates?: QuickAddTemplate[] }
				if (!Array.isArray(current.templates)) return value
				return { ...current, templates: current.templates.filter((item) => item.id !== id) }
			})
			return $.evolve({ dialog: "none", deleteId: id, openMenu: null, pending: true, data: loaded(next) }).run(Delete.make({ id }))
		},
		CloseDialog: ($) => $.evolve({ dialog: "none", deleteId: null, formError: null }),
		FieldChanged: ($, { name, value }) => {
			const form = { ...$.model.form, [name]: value }
			if (name === "type") {
				const data = valueOf($.model.data as Loaded<QuickAddData>)
				const current = data?.categories.find((category) => category.id === form.categoryId)
				if (current && current.type !== value) {
					form.categoryId = data?.categories.find((category) => category.type === value)?.id ?? ""
				}
			}
			return $.evolve({ form })
		},
		Submit: ($) => {
			const form = $.model.form
			if (!(form.name ?? "").trim()) return $.evolve({ formError: "Template name is required" })
			if (!form.accountId) return $.evolve({ formError: "Select an account" })
			if (!form.categoryId) return $.evolve({ formError: "Select a category" })
			if (!(numberFrom(form.amount ?? "") > 0)) return $.evolve({ formError: "Enter an amount greater than zero" })
			const data = valueOf($.model.data as Loaded<QuickAddData>)
			const currency = data?.accounts.find((account) => account.id === form.accountId)?.currency ?? "KES"
			if ($.model.pending || !data) return $.model
			const existing = data.templates.find((template) => template.id === $.model.editingId)
			const template: QuickAddTemplate = {
				id: $.model.editingId ?? `optimistic-${Date.now()}`,
				name: (form.name ?? "").trim(),
				accountId: form.accountId ?? "",
				categoryId: form.categoryId ?? "",
				type: form.type === "income" ? "income" : "expense",
				amount: numberFrom(form.amount ?? ""),
				currency,
				note: (form.note ?? "").trim() || null,
				sortOrder: existing?.sortOrder ?? data.templates.length,
			}
			rememberChange("quick-add", data)
			const next = {
				...data,
				templates: $.model.editingId
					? data.templates.map((item) => (item.id === $.model.editingId ? template : item))
					: [...data.templates, template],
			}
			patchCached("quick-add", (key) => key.startsWith("GET /api/quick-add"), (value) => {
				const current = value as { templates?: QuickAddTemplate[] }
				if (!Array.isArray(current.templates)) return value
				return {
					...current,
					templates: $.model.editingId
						? current.templates.map((item) => (item.id === $.model.editingId ? template : item))
						: [...current.templates, template],
				}
			})
			return $.evolve({ data: loaded(next), pending: true, formError: null, dialog: "none" }).run(
				Save.make({
					id: $.model.editingId,
					form,
					currency,
					sortOrder: existing?.sortOrder ?? data.templates.length,
				}),
			)
		},
		Saved: ($) => {
			forgetCached("quick-add")
			takeChange("quick-add")
			return $.evolve({ pending: false, editingId: null }).run(Load.make())
		},
		SaveFailed: ($, { error }) => {
			const previous = takeChange<QuickAddData>("quick-add")
			rollbackCached("quick-add")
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
			if (!$.model.deleteId) return $.model
			return $.evolve({ pending: true }).run(Delete.make({ id: $.model.deleteId }))
		},
		Deleted: ($) => $.evolve({ pending: false, dialog: "none", deleteId: null }).run(Load.make()),
		Log: ($, { id }) => {
			const template = valueOf($.model.data as Loaded<QuickAddData>)?.templates.find((item) => item.id === id)
			if (!template) return $.model
			if ($.model.pending) return $.model
			return $.evolve({ pending: true, notice: `Logged ${template.name}`, formError: null }).run(
				Log.make({ id, name: template.name }),
			)
		},
		Logged: ($, { name }) => $.evolve({ pending: false, notice: `Logged ${name}` }),
		LogFailed: ($, { error }) => {
			showToast(error)
			return $.evolve({ pending: false, notice: null, formError: error })
		},
		MenuChanged: ($, { id }) => $.evolve({ openMenu: id }),
		MenuPicked: ($, { id, action }) => {
			if (action === "delete") {
				if ($.model.pending) return $.evolve({ openMenu: null })
				const data = valueOf($.model.data as Loaded<QuickAddData>)
				if (!data) return $.evolve({ openMenu: null })
				rememberChange("quick-add", data)
				const next = { ...data, templates: data.templates.filter((item) => item.id !== id) }
				patchCached("quick-add", (key) => key.startsWith("GET /api/quick-add"), (value) => {
					const current = value as { templates?: QuickAddTemplate[] }
					if (!Array.isArray(current.templates)) return value
					return { ...current, templates: current.templates.filter((item) => item.id !== id) }
				})
				return $.evolve({ dialog: "none", deleteId: id, openMenu: null, pending: true, data: loaded(next) }).run(Delete.make({ id }))
			}
			if (action === "log") {
				const template = valueOf($.model.data as Loaded<QuickAddData>)?.templates.find((item) => item.id === id)
				if (!template || $.model.pending) return $.evolve({ openMenu: null })
				return $.evolve({ openMenu: null, pending: true, notice: `Logged ${template.name}`, formError: null }).run(
					Log.make({ id, name: template.name }),
				)
			}
			const data = valueOf($.model.data as Loaded<QuickAddData>)
			const template = data?.templates.find((item) => item.id === id)
			if (!template || !data) return $.evolve({ openMenu: null })
			return $.evolve({ dialog: "form", editingId: id, openMenu: null, formError: null, form: formFor(template, data) })
		},
	},
	subscriptions: () => [
		drawingReadySubscription(Message.DrawingReady()),
		Subscription.make(
			"quick-add-data",
			loadStream(loadData, ["quick_add_templates", "accounts", "categories"]).pipe(
				Stream.map((result) => Message.Loaded({ result })),
			),
		),
	],
	view: (h, model) => {
		const data = valueOf(model.data as Loaded<QuickAddData>)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, { message: "We couldn't load your Quick Add templates.", onRetry: Message.Retry() })
			}
			return PageSkeleton(h, { page: "quick-add" })
		}
		const full = data.templates.length >= MAX_TEMPLATES
		const type = model.form.type === "income" ? "income" : "expense"

		return Page(h, [
			PageHeader(h, {
				title: "Quick Add",
				description: `Save up to ${MAX_TEMPLATES} templates and log them with one tap from the Dashboard`,
				action: Button(h, { disabled: full }, [Icon(h, { name: "plus" }), "New template"]).on(
					"click",
					Message.OpenCreate(),
				),
			}),
			model.notice ? Alert(h, { tone: "success", message: model.notice }) : null,
			model.dialog === "none" && model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
			full
				? h.p.class("text-muted-foreground text-sm").children("You've saved the maximum of 4 templates. Delete one to add another.")
				: null,
			data.templates.length === 0
				? Card(h, {}, [
						CardContent(h, { className: "flex flex-col items-center justify-center py-8" }, [
							EmptyState(h, { drawing: "mobile-banking", title: "No Quick Add templates yet" }),
							h.div
								.class("mt-4")
								.children(Button(h, { variant: "outline" }, ["Create your first template"]).on("click", Message.OpenCreate())),
						]),
					])
				: h.div.class("grid gap-4 sm:grid-cols-2").children(
						data.templates.map((template) => {
							const category = data.categories.find((item) => item.id === template.categoryId)
							const account = data.accounts.find((item) => item.id === template.accountId)
							return h.div.key(template.id).children(
								Card(h, {}, [
									CardHeader(h, { className: "flex flex-row items-start justify-between" }, [
										h.div.children(
											CardTitle(h, {}, [
												h.span.class("flex items-center gap-2").children(
													category ? CategoryGlyph(h, category.icon) : null,
													template.name,
												),
											]),
											CardDescription(h, {}, [
												`${template.type === "income" ? "Income" : "Expense"}, ${category?.name ?? "Category"}, ${account?.name ?? "Account"}`,
											]),
										),
										MenuView(h, {
											key: `quick-add-menu-${template.id}`,
											open: model.openMenu === template.id,
											trigger: [Icon(h, { name: "dots-three" })],
											triggerClassName: menuTriggerClass,
											triggerLabel: `Actions for ${template.name}`,
											items: [
												{ value: "log", label: "Log now", icon: "lightning" },
												{ value: "edit", label: "Edit", icon: "pencil-simple" },
												{ value: "delete", label: "Delete", icon: "trash", destructive: true },
											],
											onOpenChange: (open) => Message.MenuChanged({ id: open ? template.id : null }),
											onPick: (action) => Message.MenuPicked({ id: template.id, action }),
										}),
									]),
									CardContent(h, { className: "flex items-center justify-between gap-3" }, [
										h.span
											.class("text-kpi")
											.children(formatCurrency(template.amount, template.currency)),
										Button(h, { size: "sm", disabled: model.pending }, [Icon(h, { name: "lightning" }), "Log"]).on(
											"click",
											Message.Log({ id: template.id }),
										),
									]),
								]),
							)
						}),
					),
			DialogView(h, {
				key: "quick-add-form",
				open: model.dialog === "form",
				title: model.editingId ? "Edit template" : "New template",
				onClose: Message.CloseDialog(),
				content: h.form
					.class("flex flex-col gap-4")
					.on("submit", Message.Submit())
					.children(
						model.formError ? Alert(h, { tone: "error", message: model.formError }) : null,
						Field(h, { label: "Name", for: "name" }, Input(h, {
							name: "name",
							value: model.form.name ?? "",
							placeholder: "e.g., Coffee",
							onInput: (value) => Message.FieldChanged({ name: "name", value }),
						})),
						h.div.class("grid grid-cols-2 gap-4").children(
							Field(h, { label: "Type", for: "type" }, NativeSelect(h, {
								name: "type",
								value: type,
								options: [
									{ value: "expense", label: "Expense" },
									{ value: "income", label: "Income" },
								],
								onChange: (value) => Message.FieldChanged({ name: "type", value }),
							})),
							Field(h, { label: "Amount", for: "amount" }, Input(h, {
								name: "amount",
								type: "number",
								min: "0",
								step: "0.01",
								value: model.form.amount ?? "",
								onInput: (value) => Message.FieldChanged({ name: "amount", value }),
							})),
						),
						Field(h, { label: "Account", for: "accountId" }, NativeSelect(h, {
							name: "accountId",
							value: model.form.accountId ?? "",
							placeholder: "Select account",
							options: data.accounts.map((account) => ({ value: account.id, label: `${account.name} (${account.currency})` })),
							onChange: (value) => Message.FieldChanged({ name: "accountId", value }),
						})),
						Field(h, { label: "Category", for: "categoryId" }, NativeSelect(h, {
							name: "categoryId",
							value: model.form.categoryId ?? "",
							placeholder: "Select category",
							options: data.categories
								.filter((category) => category.type === type)
								.map((category) => ({ value: category.id, label: category.name })),
							onChange: (value) => Message.FieldChanged({ name: "categoryId", value }),
						})),
						Field(h, { label: "Note (optional)", for: "note" }, Input(h, {
							name: "note",
							value: model.form.note ?? "",
							onInput: (value) => Message.FieldChanged({ name: "note", value }),
						})),
						h.div
							.class(dialogFooterClass)
							.children(
								DialogFooterButtons(h, {
									onCancel: Message.CloseDialog(),
									submitLabel: model.editingId ? "Save changes" : "Create template",
									pendingLabel: "Saving…",
									pending: model.pending,
								}),
							),
					),
			}),
		])
	},
})
