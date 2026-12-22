/**
 * Transactions Page
 * 
 * Full interactive DataGrid with search, filters, totals, and CRUD.
 */
import { html, cx, formatCurrency, formatDate } from "../kit/primitives/html"
import { Card, CardContent } from "../kit/primitives/Frame"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Input, Select, type SelectOption } from "../kit/primitives/Input"
import { Skeleton, SkeletonTableRow } from "../kit/primitives/Skeleton"
import { EmptyData } from "../kit/primitives/EmptyState"
import { Dialog, DialogBackdrop, DialogHeader, DialogTitle, DialogContent, DialogFooter } from "../kit/primitives/Dialog"
import { DataGridPagination, type DataGridColumn, type SortState } from "../kit/primitives/DataGrid"
import {
	transactionsStore,
	accountsStore,
	categoriesStore,
	loadTransactions,
	loadAccounts,
	loadCategories,
	client,
	type Transaction,
	type Account,
	type Category,
	type TransactionFilters,
	type LoadingState,
} from "../data"

interface MutablePaginationState {
	pageIndex: number
	pageSize: number
	totalCount: number
}

interface TransactionsModel {
	transactions: Transaction[]
	total: number
	accounts: Account[]
	categories: Category[]
	loading: LoadingState
	error: string | null
	filters: TransactionFilters
	sort: SortState | null
	pagination: MutablePaginationState
	dialogOpen: boolean
	editingTransaction: Transaction | null
	selectedIds: Set<string>
}

let model: TransactionsModel = {
	transactions: [],
	total: 0,
	accounts: [],
	categories: [],
	loading: "idle",
	error: null,
	filters: {},
	sort: null,
	pagination: { pageIndex: 0, pageSize: 25, totalCount: 0 },
	dialogOpen: false,
	editingTransaction: null,
	selectedIds: new Set(),
}

const typeOptions: SelectOption[] = [
	{ value: "", label: "All Types" },
	{ value: "expense", label: "Expense" },
	{ value: "income", label: "Income" },
	{ value: "transfer", label: "Transfer" },
]

const columns: DataGridColumn<Transaction>[] = [
	{ id: "date", header: "Date", sortable: true, width: "120px", accessor: (row) => row.date },
	{ id: "description", header: "Description", sortable: true, accessor: (row) => row.description },
	{ id: "category", header: "Category", width: "140px", accessor: (row) => row.categoryId },
	{ id: "account", header: "Account", width: "140px", accessor: (row) => row.accountId },
	{ id: "type", header: "Type", width: "100px", accessor: (row) => row.type },
	{ id: "amount", header: "Amount", sortable: true, align: "right", width: "120px", accessor: (row) => row.amount },
]

const renderFilters = (): string => {
	const accountOptions: SelectOption[] = [
		{ value: "", label: "All Accounts" },
		...model.accounts.map((a) => ({ value: a.id, label: a.name })),
	]

	const categoryOptions: SelectOption[] = [
		{ value: "", label: "All Categories" },
		...model.categories.map((c) => ({ value: c.id, label: c.name })),
	]

	return html(
		"div",
		{ class: "flex flex-wrap items-center gap-3 p-4 bg-muted/30 rounded-lg" },
		html(
			"div",
			{ class: "flex-1 min-w-[200px] max-w-[300px]" },
			Input({
				name: "filter-search",
				placeholder: "Search transactions...",
				value: model.filters.search ?? "",
			}),
		),
		html(
			"div",
			{ class: "w-[150px]" },
			Select({ name: "filter-type", options: typeOptions, value: model.filters.type ?? "" }),
		),
		html(
			"div",
			{ class: "w-[150px]" },
			Select({ name: "filter-account", options: accountOptions, value: model.filters.accountId ?? "" }),
		),
		html(
			"div",
			{ class: "w-[150px]" },
			Select({ name: "filter-category", options: categoryOptions, value: model.filters.categoryId ?? "" }),
		),
		html(
			"div",
			{ class: "flex items-center gap-2" },
			Input({ name: "filter-startDate", type: "date", value: model.filters.startDate ?? "", class: "w-[140px]" }),
			html("span", { class: "text-muted-foreground" }, "to"),
			Input({ name: "filter-endDate", type: "date", value: model.filters.endDate ?? "", class: "w-[140px]" }),
		),
		Button({ variant: "ghost", size: "sm", "data-action": "clear-filters" }, "Clear"),
	)
}

const renderTransactionRow = (tx: Transaction): string => {
	const account = model.accounts.find((a) => a.id === tx.accountId)
	const category = model.categories.find((c) => c.id === tx.categoryId)

	const typeColors: Record<Transaction["type"], string> = {
		expense: "destructive",
		income: "success",
		transfer: "info",
	}

	const isSelected = model.selectedIds.has(tx.id)

	return html(
		"tr",
		{
			class: cx(
				"border-b border-border hover:bg-muted/50 cursor-pointer",
				isSelected && "bg-primary/10",
			),
			"data-row-id": tx.id,
		},
		html(
			"td",
			{ class: "py-3 px-4" },
			html("input", {
				type: "checkbox",
				checked: isSelected,
				class: "rounded border-muted-foreground",
				"data-action": "toggle-select",
				"data-id": tx.id,
			}),
		),
		html("td", { class: "py-3 px-4 text-sm" }, formatDate(new Date(tx.date))),
		html(
			"td",
			{ class: "py-3 px-4" },
			html("div", { class: "font-medium" }, tx.description),
			tx.notes ? html("div", { class: "text-xs text-muted-foreground truncate max-w-[200px]" }, tx.notes) : "",
		),
		html(
			"td",
			{ class: "py-3 px-4" },
			category
				? html(
						"div",
						{ class: "flex items-center gap-2" },
						html("span", { style: `color: ${category.color}` }, category.icon),
						html("span", { class: "text-sm" }, category.name),
					)
				: "—",
		),
		html("td", { class: "py-3 px-4 text-sm" }, account?.name ?? "—"),
		html(
			"td",
			{ class: "py-3 px-4" },
			Badge({ variant: `${typeColors[tx.type]}-light` as never, size: "sm" }, tx.type),
		),
		html(
			"td",
			{
				class: cx(
					"py-3 px-4 text-right font-semibold tabular-nums",
					tx.type === "expense" ? "text-destructive" : tx.type === "income" ? "text-success" : "",
				),
			},
			`${tx.type === "expense" ? "-" : tx.type === "income" ? "+" : ""}${formatCurrency(tx.amount, tx.currency)}`,
		),
		html(
			"td",
			{ class: "py-3 px-4" },
			html(
				"div",
				{ class: "flex items-center gap-1" },
				Button({ variant: "ghost", size: "icon-xs", "data-action": "edit", "data-id": tx.id, "aria-label": "Edit" }, "✏️"),
				Button({ variant: "ghost", size: "icon-xs", "data-action": "delete", "data-id": tx.id, "aria-label": "Delete" }, "🗑️"),
			),
		),
	)
}

const renderTable = (): string => {
	if (model.transactions.length === 0) {
		return EmptyData({
			title: "No transactions found",
			description: model.filters.search ? "Try adjusting your filters." : "Add your first transaction to get started.",
		})
	}

	const totals = model.transactions.reduce(
		(acc, tx) => {
			if (tx.type === "income") acc.income += tx.amount
			if (tx.type === "expense") acc.expense += tx.amount
			return acc
		},
		{ income: 0, expense: 0 },
	)

	return html(
		"div",
		{ class: "overflow-x-auto" },
		html(
			"table",
			{ class: "w-full" },
			html(
				"thead",
				null,
				html(
					"tr",
					{ class: "border-b border-border bg-muted/50" },
					html("th", { class: "py-2 px-4 w-10" }),
					...columns.map((col) =>
						html(
							"th",
							{
								class: cx(
									"py-2 px-4 text-xs font-medium text-muted-foreground text-left",
									col.align === "right" && "text-right",
								),
								style: col.width ? `width: ${col.width}` : undefined,
							},
							col.sortable
								? html(
										"button",
										{
											class: "flex items-center gap-1 hover:text-foreground",
											"data-action": "sort",
											"data-column": col.id,
										},
										col.header,
										model.sort?.columnId === col.id
											? html("span", {}, model.sort.direction === "asc" ? "↑" : "↓")
											: "",
									)
								: col.header,
						),
					),
					html("th", { class: "py-2 px-4 w-20" }),
				),
			),
			html("tbody", {}, ...model.transactions.map(renderTransactionRow)),
			html(
				"tfoot",
				{},
				html(
					"tr",
					{ class: "bg-muted/30 font-medium" },
					html("td", { colspan: 5, class: "py-3 px-4" }, `${model.transactions.length} transactions`),
					html("td", { class: "py-3 px-4 text-right text-success" }, `+${formatCurrency(totals.income)}`),
					html("td", { class: "py-3 px-4 text-right text-destructive" }, `-${formatCurrency(totals.expense)}`),
					html("td", {}),
				),
			),
		),
	)
}

const renderTransactionForm = (transaction: Transaction | null): string => {
	const accountOptions: SelectOption[] = model.accounts.map((a) => ({ value: a.id, label: a.name }))
	const categoryOptions: SelectOption[] = model.categories.map((c) => ({ value: c.id, label: `${c.icon} ${c.name}` }))

	return html(
		"form",
		{ class: "space-y-4", "data-form": "transaction" },
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Description"),
			Input({ name: "description", placeholder: "Coffee at Starbucks", value: transaction?.description ?? "" }),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Type"),
				Select({ name: "type", options: typeOptions.slice(1), value: transaction?.type ?? "expense" }),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Amount"),
				Input({ name: "amount", type: "number", step: "0.01", placeholder: "0.00", value: transaction?.amount?.toString() ?? "" }),
			),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Account"),
				Select({ name: "accountId", options: accountOptions, value: transaction?.accountId ?? "" }),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Category"),
				Select({ name: "categoryId", options: categoryOptions, value: transaction?.categoryId ?? "" }),
			),
		),
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Date"),
			Input({ name: "date", type: "date", value: transaction?.date?.split("T")[0] ?? new Date().toISOString().split("T")[0] }),
		),
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Notes (optional)"),
			Input({ name: "notes", placeholder: "Additional details...", value: transaction?.notes ?? "" }),
		),
	)
}

const renderDialog = (): string => {
	if (!model.dialogOpen) return ""

	const isEdit = model.editingTransaction !== null
	const title = isEdit ? "Edit Transaction" : "Add Transaction"

	return Dialog(
		{ open: true },
		DialogBackdrop(),
		DialogHeader({}, DialogTitle({}, title)),
		DialogContent({}, renderTransactionForm(model.editingTransaction)),
		DialogFooter(
			null,
			Button({ variant: "outline", "data-action": "close-dialog" }, "Cancel"),
			Button({ variant: "default", "data-action": "save-transaction" }, isEdit ? "Save Changes" : "Add Transaction"),
		),
	)
}

const renderLoadingSkeleton = (): string => {
	return html(
		"div",
		{ class: "space-y-4" },
		Skeleton({ class: "h-16 w-full" }),
		...Array(10).fill(null).map(() => SkeletonTableRow({ columns: 7 })),
	)
}

export const renderTransactionsPage = (): string => {
	if (model.loading === "loading" || model.loading === "idle") {
		return html(
			"div",
			null,
			html("h1", { class: "text-2xl font-bold mb-6" }, "Transactions"),
			renderLoadingSkeleton(),
		)
	}

	return html(
		"div",
		{ class: "space-y-6" },
		html(
			"div",
			{ class: "flex items-center justify-between" },
			html("h1", { class: "text-2xl font-bold" }, "Transactions"),
			html(
				"div",
				{ class: "flex items-center gap-2" },
				model.selectedIds.size > 0
					? html(
							"span",
							{ class: "text-sm text-muted-foreground" },
							`${model.selectedIds.size} selected`,
						)
					: "",
				Button({ variant: "outline", size: "sm" }, "Export"),
				Button({ variant: "default", size: "sm", "data-action": "add-transaction" }, "+ Transaction"),
			),
		),
		renderFilters(),
		Card(
			{},
			CardContent({ class: "p-0" }, renderTable()),
		),
		DataGridPagination(model.pagination),
		renderDialog(),
	)
}

export const initTransactions = async (): Promise<void> => {
	model.loading = "loading"

	await Promise.all([loadAccounts(), loadCategories()])

	accountsStore.subscribe((state) => {
		model.accounts = state.data ?? []
	})

	categoriesStore.subscribe((state) => {
		model.categories = state.data ?? []
	})

	transactionsStore.subscribe((state) => {
		model.transactions = state.data?.transactions ?? []
		model.total = state.data?.total ?? 0
		model.loading = state.loading
		model.error = state.error
		model.pagination.totalCount = state.data?.total ?? 0
	})

	await loadTransactions({
		limit: model.pagination.pageSize,
		offset: model.pagination.pageIndex * model.pagination.pageSize,
	})
}

export const handleTransactionsAction = async (action: string, id?: string): Promise<void> => {
	if (action === "add-transaction") {
		model.editingTransaction = null
		model.dialogOpen = true
	}
	if (action === "close-dialog") {
		model.dialogOpen = false
		model.editingTransaction = null
	}
	if (action === "edit" && id) {
		const tx = model.transactions.find((t) => t.id === id)
		if (tx) {
			model.editingTransaction = tx
			model.dialogOpen = true
		}
	}
	if (action === "delete" && id) {
		if (confirm("Delete this transaction?")) {
			await client.transactions.delete(id)
			loadTransactions(model.filters)
		}
	}
	if (action === "toggle-select" && id) {
		if (model.selectedIds.has(id)) {
			model.selectedIds.delete(id)
		} else {
			model.selectedIds.add(id)
		}
	}
	if (action === "clear-filters") {
		model.filters = {}
		loadTransactions({})
	}
	if (action === "save-transaction") {
		const form = document.querySelector('[data-form="transaction"]') as HTMLFormElement
		if (form) {
			const formData = new FormData(form)
			const account = model.accounts.find((a) => a.id === formData.get("accountId"))
			const data = {
				description: formData.get("description") as string,
				type: formData.get("type") as Transaction["type"],
				amount: parseFloat(formData.get("amount") as string) || 0,
				accountId: formData.get("accountId") as string,
				categoryId: formData.get("categoryId") as string,
				currency: account?.currency ?? "USD",
				convertedAmount: parseFloat(formData.get("amount") as string) || 0,
				date: formData.get("date") as string,
				notes: (formData.get("notes") as string) || null,
				subscriptionId: null,
				toAccountId: null,
			}

			if (model.editingTransaction) {
				await client.transactions.update(model.editingTransaction.id, data)
			} else {
				await client.transactions.create(data)
			}

			model.dialogOpen = false
			model.editingTransaction = null
			loadTransactions(model.filters)
		}
	}
}

export const handleTransactionsFilter = (filterKey: string, value: string): void => {
	if (value === "") {
		delete (model.filters as Record<string, unknown>)[filterKey]
	} else {
		(model.filters as Record<string, unknown>)[filterKey] = value
	}
	loadTransactions({
		...model.filters,
		limit: model.pagination.pageSize,
		offset: 0,
	})
}
