/**
 * DataGrid Primitive
 * 
 * Full-featured data grid with:
 * - Sortable headers
 * - Search + per-column filter row
 * - Bulk row selection + floating action bar
 * - Pagination
 * - Optional totals/summary row
 * - Heat/delta numeric cells
 * - Row click -> detail Sheet support
 * 
 * Following ReUI Pro's data-grid-advanced-2 and solution-billing-1 patterns.
 */
import { cx, html, formatNumber, formatCurrency, uid } from "./html"
import { Badge, DeltaBadge } from "./Badge"
import { Checkbox } from "./Input"

/** Column definition */
export interface DataGridColumn<T = unknown> {
	readonly id: string
	readonly header: string
	readonly accessor: (row: T) => unknown
	readonly width?: string | number
	readonly minWidth?: number
	readonly align?: "left" | "center" | "right"
	readonly sortable?: boolean
	readonly filterable?: boolean
	readonly hidden?: boolean
	readonly format?: "text" | "number" | "currency" | "percent" | "date" | "badge" | "heat" | "delta"
	readonly formatOptions?: Intl.NumberFormatOptions
	readonly cellClass?: string | ((row: T, value: unknown) => string)
	readonly renderCell?: (value: unknown, row: T) => string
	readonly renderFilter?: () => string
}

/** Sort state */
export interface SortState {
	readonly columnId: string
	readonly direction: "asc" | "desc"
}

/** Pagination state */
export interface PaginationState {
	readonly pageIndex: number
	readonly pageSize: number
	readonly totalCount: number
}

/** Selection state */
export type SelectionState = Set<string>

/** Grid settings */
export interface DataGridSettings {
	readonly dense?: boolean
	readonly rowBorder?: boolean
	readonly headerSticky?: boolean
	readonly columnsResizable?: boolean
	readonly showFilterRow?: boolean
}

/** Grid props */
export interface DataGridProps<T> {
	readonly data: readonly T[]
	readonly columns: readonly DataGridColumn<T>[]
	readonly getRowId: (row: T) => string
	readonly sort?: SortState | null
	readonly pagination?: PaginationState
	readonly selection?: SelectionState
	readonly settings?: DataGridSettings
	readonly emptyMessage?: string
	readonly totals?: Record<string, unknown>
	readonly class?: string
	readonly id?: string
	readonly onRowClick?: boolean
}

/** Sort icon */
const SortIcon = (direction?: "asc" | "desc"): string => {
	if (!direction) {
		return `<svg class="size-4 text-muted-foreground/50" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7 15 5 5 5-5"/><path d="m7 9 5-5 5 5"/></svg>`
	}
	if (direction === "asc") {
		return `<svg class="size-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7 15 5 5 5-5"/></svg>`
	}
	return `<svg class="size-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m7 9 5-5 5 5"/></svg>`
}

/** Format cell value */
const formatCellValue = <T>(
	value: unknown,
	column: DataGridColumn<T>,
): string => {
	if (value === null || value === undefined) return "—"

	switch (column.format) {
		case "number":
			return formatNumber(Number(value), column.formatOptions)
		case "currency":
			return formatCurrency(Number(value), column.formatOptions?.currency as string)
		case "percent":
			return `${(Number(value) * 100).toFixed(1)}%`
		case "date":
			return value instanceof Date
				? value.toLocaleDateString()
				: String(value)
		case "badge":
			return Badge({ variant: "default" }, String(value))
		case "delta":
			return DeltaBadge(Number(value), { format: "percent" })
		case "heat":
			return formatHeatCell(Number(value))
		default:
			return String(value)
	}
}

/** Heat cell with background color based on value */
const formatHeatCell = (value: number): string => {
	const normalized = Math.min(1, Math.max(0, (value + 1) / 2))
	const hue = normalized * 120
	return html(
		"span",
		{
			class: "px-2 py-0.5 rounded tabular-nums",
			style: `background-color: oklch(0.95 0.05 ${hue})`,
		},
		formatNumber(value, { signDisplay: "always", minimumFractionDigits: 1, maximumFractionDigits: 1 }),
	)
}

/** Render header cell */
const renderHeaderCell = <T>(
	column: DataGridColumn<T>,
	sort: SortState | null | undefined,
	settings: DataGridSettings,
): string => {
	const isSorted = sort?.columnId === column.id
	const sortDir = isSorted ? sort.direction : undefined

	const content = column.sortable
		? html(
				"button",
				{
					type: "button",
					class: "inline-flex items-center gap-1 hover:text-foreground transition-colors",
					"data-sort": column.id,
				},
				column.header,
				SortIcon(sortDir),
			)
		: column.header

	return html(
		"th",
		{
			class: cx(
				"px-3 font-medium text-muted-foreground whitespace-nowrap",
				settings.dense ? "py-2 text-xs" : "py-3 text-sm",
				column.align === "right" && "text-right",
				column.align === "center" && "text-center",
			),
			style: column.width ? `width: ${typeof column.width === "number" ? `${column.width}px` : column.width}` : undefined,
			"data-column": column.id,
		},
		content,
	)
}

/** Render data cell */
const renderDataCell = <T>(
	column: DataGridColumn<T>,
	row: T,
	settings: DataGridSettings,
): string => {
	const value = column.accessor(row)
	const content = column.renderCell
		? column.renderCell(value, row)
		: formatCellValue(value, column)

	const cellClass = typeof column.cellClass === "function"
		? column.cellClass(row, value)
		: column.cellClass

	return html(
		"td",
		{
			class: cx(
				"px-3",
				settings.dense ? "py-2 text-sm" : "py-3",
				column.align === "right" && "text-right tabular-nums",
				column.align === "center" && "text-center",
				cellClass,
			),
			"data-column": column.id,
		},
		content,
	)
}

/** Render filter row */
const renderFilterRow = <T>(
	columns: readonly DataGridColumn<T>[],
	hasSelection: boolean,
	settings: DataGridSettings,
): string => {
	const cells = columns
		.filter((col) => !col.hidden)
		.map((column) => {
			const filterInput = column.filterable && column.renderFilter
				? column.renderFilter()
				: column.filterable
					? html("input", {
							type: "text",
							class: cx(
								"w-full rounded-md border border-input bg-background px-2 text-sm",
								settings.dense ? "h-7" : "h-8",
							),
							placeholder: `Filter ${column.header}...`,
							"data-filter": column.id,
						} as never)
					: ""

			return html(
				"td",
				{
					class: cx(
						"px-3",
						settings.dense ? "py-1.5" : "py-2",
					),
				},
				filterInput,
			)
		})
		.join("")

	const selectCell = hasSelection
		? html("td", { class: "px-3" })
		: ""

	return html(
		"tr",
		{ class: "bg-muted/30 border-y border-border" },
		selectCell,
		cells,
	)
}

/** Render totals row */
const renderTotalsRow = <T>(
	columns: readonly DataGridColumn<T>[],
	totals: Record<string, unknown>,
	hasSelection: boolean,
	settings: DataGridSettings,
): string => {
	const cells = columns
		.filter((col) => !col.hidden)
		.map((column) => {
			const value = totals[column.id]
			const content = value !== undefined
				? formatCellValue(value, column)
				: ""

			return html(
				"td",
				{
					class: cx(
						"px-3 font-semibold",
						settings.dense ? "py-2 text-sm" : "py-3",
						column.align === "right" && "text-right tabular-nums",
					),
				},
				content,
			)
		})
		.join("")

	const selectCell = hasSelection
		? html("td", { class: "px-3" })
		: ""

	return html(
		"tr",
		{ class: "bg-muted/50 border-t-2 border-border" },
		selectCell,
		cells,
	)
}

/** Main DataGrid component */
export const DataGrid = <T>(props: DataGridProps<T>): string => {
	const {
		data,
		columns,
		getRowId,
		sort,
		pagination,
		selection,
		settings = {},
		emptyMessage = "No data available",
		totals,
		class: className,
		id,
		onRowClick,
	} = props

	const gridId = id ?? uid("grid")
	const hasSelection = selection !== undefined
	const visibleColumns = columns.filter((col) => !col.hidden)

	// Header cells
	const headerCells = visibleColumns
		.map((col) => renderHeaderCell(col, sort, settings))
		.join("")

	const selectAllCell = hasSelection
		? html(
				"th",
				{ class: "w-12 px-3" },
				Checkbox({
					"aria-label": "Select all",
					"data-action": "select-all",
				}),
			)
		: ""

	const headerRow = html(
		"tr",
		{ class: settings.headerSticky ? "sticky top-0 z-10" : undefined },
		selectAllCell,
		headerCells,
	)

	// Filter row
	const filterRow = settings.showFilterRow
		? renderFilterRow(visibleColumns, hasSelection, settings)
		: ""

	// Data rows
	const dataRows = data.length > 0
		? data
				.map((row) => {
					const rowId = getRowId(row)
					const isSelected = selection?.has(rowId) ?? false

					const selectCell = hasSelection
						? html(
								"td",
								{ class: "w-12 px-3" },
								Checkbox({
									checked: isSelected,
									"aria-label": `Select row ${rowId}`,
									"data-row-select": rowId,
								}),
							)
						: ""

					const dataCells = visibleColumns
						.map((col) => renderDataCell(col, row, settings))
						.join("")

					return html(
						"tr",
						{
							class: cx(
								"border-b border-border",
								settings.rowBorder && "hover:bg-muted/50",
								isSelected && "bg-muted/30",
								onRowClick && "cursor-pointer",
							),
							"data-row-id": rowId,
							"data-selected": isSelected || undefined,
						},
						selectCell,
						dataCells,
					)
				})
				.join("")
		: html(
				"tr",
				null,
				html(
					"td",
					{
						colspan: (hasSelection ? 1 : 0) + visibleColumns.length,
						class: "py-8 text-center text-muted-foreground",
					},
					emptyMessage,
				),
			)

	// Totals row
	const totalsRow = totals
		? renderTotalsRow(visibleColumns, totals, hasSelection, settings)
		: ""

	// Table
	const table = html(
		"table",
		{
			class: "w-full border-collapse",
		},
		html("thead", { class: "bg-muted/50" }, headerRow, filterRow),
		html("tbody", null, dataRows, totalsRow),
	)

	// Pagination
	const paginationHtml = pagination
		? DataGridPagination(pagination)
		: ""

	return html(
		"div",
		{
			class: cx(
				"overflow-hidden rounded-lg border border-border",
				className,
			),
			id: gridId,
			"data-grid": gridId,
		},
		html(
			"div",
			{ class: "overflow-x-auto" },
			table,
		),
		paginationHtml,
	)
}

/** Pagination component */
export const DataGridPagination = (state: PaginationState): string => {
	const { pageIndex, pageSize, totalCount } = state
	const totalPages = Math.ceil(totalCount / pageSize)
	const from = pageIndex * pageSize + 1
	const to = Math.min((pageIndex + 1) * pageSize, totalCount)

	const prevDisabled = pageIndex === 0
	const nextDisabled = pageIndex >= totalPages - 1

	return html(
		"div",
		{
			class: "flex items-center justify-between gap-4 border-t border-border px-4 py-3",
		},
		html(
			"span",
			{ class: "text-sm text-muted-foreground tabular-nums" },
			`${from}–${to} of ${totalCount}`,
		),
		html(
			"div",
			{ class: "flex items-center gap-1" },
			html(
				"button",
				{
					type: "button",
					class: cx(
						"inline-flex items-center justify-center size-8 rounded-md border border-input",
						"hover:bg-accent disabled:opacity-50 disabled:pointer-events-none",
					),
					disabled: prevDisabled || undefined,
					"data-action": "prev-page",
					"aria-label": "Previous page",
				},
				`<svg class="size-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m15 18-6-6 6-6"/></svg>`,
			),
			html(
				"span",
				{ class: "px-2 text-sm tabular-nums" },
				`${pageIndex + 1} / ${totalPages}`,
			),
			html(
				"button",
				{
					type: "button",
					class: cx(
						"inline-flex items-center justify-center size-8 rounded-md border border-input",
						"hover:bg-accent disabled:opacity-50 disabled:pointer-events-none",
					),
					disabled: nextDisabled || undefined,
					"data-action": "next-page",
					"aria-label": "Next page",
				},
				`<svg class="size-4" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="m9 18 6-6-6-6"/></svg>`,
			),
		),
	)
}

/** Selection bar (floating action bar) */
export interface SelectionBarProps {
	readonly count: number
	readonly actions?: readonly { label: string; icon?: string; variant?: "default" | "destructive"; action: string }[]
	readonly class?: string
}

export const SelectionBar = (props: SelectionBarProps): string => {
	const { count, actions = [], class: className } = props

	const actionsHtml = actions
		.map((action) =>
			html(
				"button",
				{
					type: "button",
					class: cx(
						"inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium rounded-md",
						action.variant === "destructive"
							? "text-destructive hover:bg-destructive/10"
							: "text-foreground hover:bg-muted",
					),
					"data-action": action.action,
				},
				action.icon ?? "",
				action.label,
			),
		)
		.join("")

	return html(
		"div",
		{
			class: cx(
				"flex items-center gap-4 px-4 py-3 bg-muted/50 border-y border-border",
				className,
			),
		},
		Badge({ variant: "default", size: "sm" }, `${count} selected`),
		html("div", { class: "flex items-center gap-2" }, actionsHtml),
		html(
			"button",
			{
				type: "button",
				class: "ml-auto text-sm text-muted-foreground hover:text-foreground",
				"data-action": "clear-selection",
			},
			"Clear selection",
		),
	)
}

/** Grid toolbar with search */
export interface GridToolbarProps {
	readonly searchPlaceholder?: string
	readonly filterCount?: number
	readonly class?: string
}

export const GridToolbar = (props: GridToolbarProps): string => {
	const {
		searchPlaceholder = "Search...",
		filterCount,
		class: className,
	} = props

	return html(
		"div",
		{
			class: cx(
				"flex items-center gap-3 px-4 py-3",
				className,
			),
		},
		html(
			"div",
			{ class: "relative flex-1 max-w-sm" },
			`<svg class="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>`,
			html("input", {
				type: "search",
				class: "w-full h-9 pl-9 pr-3 rounded-md border border-input bg-background text-sm",
				placeholder: searchPlaceholder,
				"data-grid-search": true,
			} as never),
		),
		filterCount !== undefined && filterCount > 0
			? html(
					"button",
					{
						type: "button",
						class: "inline-flex items-center gap-1.5 px-3 py-2 text-sm border border-input rounded-md hover:bg-accent",
						"data-action": "clear-filters",
					},
					`Clear filters`,
					Badge({ variant: "default", size: "sm" }, String(filterCount)),
				)
			: "",
	)
}
