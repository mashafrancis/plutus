/**
 * LineItemForm Composite
 * 
 * Sectioned finance form with editable line items and live totals panel,
 * following ReUI Pro's form-3 (Invoice Creator) pattern.
 */
import { cx, html, formatCurrency } from "../primitives/html"
import { Button } from "../primitives/Button"
import { Frame, FrameHeader, FrameTitle, FrameDescription, FramePanel, FrameFooter } from "../primitives/Frame"
import { Input, InputGroup, InputGroupAddon, InputGroupInput, Select, type SelectOption } from "../primitives/Input"
import { Badge, type BadgeVariant } from "../primitives/Badge"
import { Separator } from "../primitives/Separator"

/** Form Section */
export interface FormSectionProps {
	readonly title: string
	readonly description?: string
	readonly columns?: 1 | 2 | 3
	readonly class?: string
}

export const FormSection = (
	props: FormSectionProps,
	...children: (string | null | undefined)[]
): string => {
	const { title, description, columns = 2, class: className } = props

	const colsClass = {
		1: "grid-cols-1",
		2: "grid-cols-1 sm:grid-cols-2",
		3: "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3",
	}[columns]

	return html(
		"div",
		{ class: cx("space-y-4", className) },
		html(
			"div",
			{ class: "space-y-1" },
			html("h2", { class: "text-base font-semibold" }, title),
			description ? html("p", { class: "text-sm text-muted-foreground" }, description) : "",
		),
		html(
			"div",
			{ class: cx("grid gap-4", colsClass) },
			...children,
		),
	)
}

/** Form Field */
export interface FormFieldProps {
	readonly label: string
	readonly required?: boolean
	readonly error?: string
	readonly class?: string
}

export const FormField = (
	props: FormFieldProps,
	input: string,
): string => {
	const { label, required, error, class: className } = props

	return html(
		"div",
		{ class: cx("space-y-1.5", className) },
		html(
			"label",
			{ class: "text-sm font-medium" },
			label,
			required ? html("span", { class: "text-destructive ml-0.5" }, "*") : "",
		),
		input,
		error ? html("p", { class: "text-xs text-destructive" }, error) : "",
	)
}

/** Line Item */
export interface LineItem {
	readonly id: string
	readonly productId: string
	readonly productName: string
	readonly quantity: number
	readonly unitPrice: number
	readonly taxRate: string
}

/** Line Items Table */
export interface LineItemsTableProps {
	readonly items: readonly LineItem[]
	readonly products: readonly SelectOption[]
	readonly taxRates: readonly SelectOption[]
	readonly currency?: string
	readonly class?: string
}

export const LineItemsTable = (props: LineItemsTableProps): string => {
	const {
		items,
		products,
		taxRates,
		currency = "USD",
		class: className,
	} = props

	const headerRow = html(
		"tr",
		null,
		html("th", { class: "w-[42%] py-3 px-4 text-left text-sm font-medium text-muted-foreground" }, "Item"),
		html("th", { class: "w-24 py-3 px-4 text-left text-sm font-medium text-muted-foreground" }, "Qty"),
		html("th", { class: "w-36 py-3 px-4 text-left text-sm font-medium text-muted-foreground" }, "Rate"),
		html("th", { class: "w-32 py-3 px-4 text-left text-sm font-medium text-muted-foreground" }, "Tax"),
		html("th", { class: "w-32 py-3 px-4 text-right text-sm font-medium text-muted-foreground" }, "Amount"),
		html("th", { class: "w-10 py-3 px-4" }),
	)

	const rows = items
		.map((item) => {
			const amount = item.quantity * item.unitPrice
			return html(
				"tr",
				{ class: "border-t border-border", "data-line-item": item.id },
				// Product select
				html(
					"td",
					{ class: "py-3 px-4" },
					html(
						"div",
						{ class: "flex items-center gap-2" },
						Select({
							options: products as SelectOption[],
							value: item.productId,
							class: "flex-1",
							"aria-label": "Select item",
						}),
						Button(
							{ variant: "ghost", size: "icon-xs", "aria-label": "Item details" },
							`<svg class="size-3.5 text-muted-foreground" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>`,
						),
					),
				),
				// Quantity
				html(
					"td",
					{ class: "py-3 px-4" },
					Input({ type: "number", value: String(item.quantity), min: 1, class: "w-20" }),
				),
				// Unit price
				html(
					"td",
					{ class: "py-3 px-4" },
					InputGroup(
						{ class: "min-w-28" },
						InputGroupAddon(null, "$"),
						InputGroupInput({ type: "number", value: String(item.unitPrice), min: 0, step: 50 }),
					),
				),
				// Tax rate
				html(
					"td",
					{ class: "py-3 px-4" },
					Select({ options: taxRates as SelectOption[], value: item.taxRate, class: "min-w-24" }),
				),
				// Amount
				html(
					"td",
					{ class: "py-3 px-4 text-right" },
					html("span", { class: "inline-flex min-h-9 items-center justify-end font-medium tabular-nums" }, formatCurrency(amount)),
				),
				// Remove button
				html(
					"td",
					{ class: "py-3 px-4" },
					Button(
						{
							variant: "ghost",
							size: "icon-sm",
							"aria-label": "Remove item",
							"data-action": "remove-line-item",
							disabled: items.length === 1,
						},
						`<svg class="size-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/></svg>`,
					),
				),
			)
		})
		.join("")

	return html(
		"div",
		{ class: cx("overflow-x-auto", className) },
		html(
			"table",
			{ class: "min-w-[820px] w-full", "aria-label": "Line items" },
			html("thead", null, headerRow),
			html("tbody", null, rows),
		),
		html(
			"div",
			{ class: "py-3 px-4" },
			Button(
				{ variant: "ghost", size: "sm", "data-action": "add-line-item" },
				`<svg class="size-4 mr-1.5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14"/><path d="M12 5v14"/></svg>Add line item`,
			),
		),
	)
}

/** Totals Panel */
export interface TotalsPanelProps {
	readonly subtotal: number
	readonly discount?: number
	readonly discountPercent?: number
	readonly taxAmount: number
	readonly total: number
	readonly currency?: string
	readonly class?: string
}

export const TotalsPanel = (props: TotalsPanelProps): string => {
	const {
		subtotal,
		discount = 0,
		discountPercent,
		taxAmount,
		total,
		currency = "USD",
		class: className,
	} = props

	const row = (label: string, value: number, isTotal = false): string =>
		html(
			"div",
			{ class: cx("flex items-center justify-between gap-4", isTotal && "pt-3 border-t border-border font-semibold") },
			html("dt", { class: isTotal ? "text-base" : "text-sm text-muted-foreground" }, label),
			html("dd", { class: cx("tabular-nums", isTotal && "text-lg") }, formatCurrency(value)),
		)

	return html(
		"div",
		{
			class: cx(
				"rounded-lg p-4",
				"bg-gradient-to-br from-muted/50 to-muted/30",
				"border border-dashed border-border",
				className,
			),
		},
		// Discount input
		discountPercent !== undefined
			? html(
					"div",
					{ class: "mb-4" },
					html("label", { class: "text-sm font-medium" }, "Discount (%)"),
					Input({ type: "number", value: String(discountPercent), min: 0, max: 100, class: "mt-1.5" }),
				)
			: "",
		// Totals
		html(
			"dl",
			{ class: "space-y-2" },
			row("Subtotal", subtotal),
			discount > 0 ? row("Discount", -discount) : "",
			row("Tax", taxAmount),
			row("Total", total, true),
		),
	)
}

/** Invoice Form (complete form) */
export interface InvoiceFormProps {
	readonly title?: string
	readonly status?: { label: string; variant: BadgeVariant }
	readonly items: readonly LineItem[]
	readonly products: readonly SelectOption[]
	readonly taxRates: readonly SelectOption[]
	readonly totals: TotalsPanelProps
	readonly class?: string
}

export const InvoiceForm = (props: InvoiceFormProps): string => {
	const {
		title = "New Invoice",
		status,
		items,
		products,
		taxRates,
		totals,
		class: className,
	} = props

	// Toolbar
	const toolbar = html(
		"div",
		{ class: "sticky top-0 z-10 flex items-center gap-3 min-h-14 px-4 border-b border-border bg-background" },
		Button(
			{ variant: "ghost", size: "icon", "aria-label": "Back", "data-action": "back" },
			`<svg class="size-5" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m12 19-7-7 7-7"/><path d="M19 12H5"/></svg>`,
		),
		Separator({ orientation: "vertical", class: "h-6" }),
		html("h1", { class: "text-lg font-semibold" }, title),
		status ? Badge({ variant: status.variant, class: "ml-2" }, status.label) : "",
		html("div", { class: "flex-1" }),
		Button({ variant: "ghost", size: "sm", "data-action": "preview" }, "Preview"),
		Button({ variant: "outline", size: "sm", "data-action": "save-draft" }, "Save draft"),
		Button({ variant: "default", size: "sm", "data-action": "send" }, "Send invoice"),
	)

	return html(
		"div",
		{ class: className },
		toolbar,
		html(
			"div",
			{ class: "px-4 py-7 sm:px-8 sm:py-9" },
			Frame(
				{ class: "max-w-5xl mx-auto gap-0 p-0" },
				// Header
				FrameHeader({ class: "px-5 py-5 sm:px-6", border: true }, FrameTitle(null, "Invoice Details")),
				// Content
				FramePanel(
					{ class: "px-5 py-5 sm:px-6 space-y-7" },
					// Customer section
					FormSection(
						{ title: "Customer", columns: 2 },
						FormField(
							{ label: "Customer", required: true },
							Select({
								options: [
									{ value: "", label: "Select customer..." },
									{ value: "1", label: "Acme Corp" },
									{ value: "2", label: "Globex Inc" },
								],
								placeholder: "Select customer...",
							}),
						),
						FormField(
							{ label: "Invoice Date", required: true },
							Input({ type: "date" }),
						),
					),
					Separator(),
					// Line items
					html(
						"div",
						{ class: "space-y-4" },
						html("h2", { class: "text-base font-semibold" }, "Line Items"),
						LineItemsTable({ items, products, taxRates }),
					),
					Separator(),
					// Summary
					html(
						"div",
						{ class: "grid gap-6 lg:grid-cols-[1fr_21rem]" },
						html(
							"div",
							{ class: "space-y-4" },
							html("h2", { class: "text-base font-semibold" }, "Notes"),
							html(
								"textarea",
								{
									class: "w-full min-h-20 rounded-md border border-input bg-background px-3 py-2 text-sm",
									placeholder: "Add notes for the customer...",
								} as never,
							),
						),
						TotalsPanel(totals),
					),
				),
			),
		),
	)
}
