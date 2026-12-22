/**
 * Accounts Page
 * 
 * Multi-currency accounts overview with net liquidity KPIs,
 * accounts list/cards, and create/edit/archive flows.
 */
import { html, cx, formatCurrency } from "../kit/primitives/html"
import { Card, CardHeader, CardTitle, CardContent, CardFooter } from "../kit/primitives/Frame"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Skeleton, SkeletonCard } from "../kit/primitives/Skeleton"
import { EmptyState, EmptyStateHeader, EmptyStateTitle, EmptyStateDescription, EmptyStateContent, EmptyData } from "../kit/primitives/EmptyState"
import { Dialog, DialogBackdrop, DialogHeader, DialogTitle, DialogContent, DialogFooter, DialogClose } from "../kit/primitives/Dialog"
import { Input, Select, type SelectOption } from "../kit/primitives/Input"
import { KpiTile } from "../kit/composites/KpiTile"
import { SparklineChart } from "../kit/charts"
import {
	accountsStore,
	loadAccounts,
	client,
	type Account,
	type LoadingState,
} from "../data"

const accountTypeIcons: Record<Account["type"], string> = {
	checking: "🏦",
	savings: "💰",
	credit: "💳",
	cash: "💵",
	investment: "📈",
}

const accountTypeLabels: Record<Account["type"], string> = {
	checking: "Checking",
	savings: "Savings",
	credit: "Credit Card",
	cash: "Cash",
	investment: "Investment",
}

const accountTypeOptions: SelectOption[] = [
	{ value: "checking", label: "Checking" },
	{ value: "savings", label: "Savings" },
	{ value: "credit", label: "Credit Card" },
	{ value: "cash", label: "Cash" },
	{ value: "investment", label: "Investment" },
]

const currencyOptions: SelectOption[] = [
	{ value: "USD", label: "USD - US Dollar" },
	{ value: "EUR", label: "EUR - Euro" },
	{ value: "GBP", label: "GBP - British Pound" },
	{ value: "JPY", label: "JPY - Japanese Yen" },
	{ value: "CAD", label: "CAD - Canadian Dollar" },
	{ value: "AUD", label: "AUD - Australian Dollar" },
	{ value: "CHF", label: "CHF - Swiss Franc" },
	{ value: "KES", label: "KES - Kenyan Shilling" },
]

interface AccountsModel {
	accounts: Account[]
	loading: LoadingState
	error: string | null
	showArchived: boolean
	dialogOpen: boolean
	editingAccount: Account | null
}

let model: AccountsModel = {
	accounts: [],
	loading: "idle",
	error: null,
	showArchived: false,
	dialogOpen: false,
	editingAccount: null,
}

const renderKpiBand = (accounts: Account[]): string => {
	const activeAccounts = accounts.filter((a) => !a.isArchived)
	const totalBalance = activeAccounts.reduce((sum, a) => sum + a.balance, 0)
	const positiveBalance = activeAccounts.filter((a) => a.balance > 0).reduce((sum, a) => sum + a.balance, 0)
	const negativeBalance = activeAccounts.filter((a) => a.balance < 0).reduce((sum, a) => sum + a.balance, 0)
	const accountCount = activeAccounts.length

	return html(
		"div",
		{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-4" },
		KpiTile({
			label: "Total Balance",
			value: formatCurrency(totalBalance),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="20" height="14" x="2" y="5" rx="2"/><path d="M2 10h20"/></svg>`,
		}),
		KpiTile({
			label: "Assets",
			value: formatCurrency(positiveBalance),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
		}),
		KpiTile({
			label: "Liabilities",
			value: formatCurrency(Math.abs(negativeBalance)),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>`,
		}),
		KpiTile({
			label: "Accounts",
			value: String(accountCount),
			icon: `<svg class="size-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="M3 9h18M9 21V9"/></svg>`,
		}),
	)
}

const renderAccountCard = (account: Account): string => {
	const icon = accountTypeIcons[account.type]
	const typeLabel = accountTypeLabels[account.type]
	const isNegative = account.balance < 0

	return Card(
		{
			class: cx(
				"hover:border-primary/50 transition-colors cursor-pointer",
				account.isArchived && "opacity-60",
			),
			"data-account-id": account.id,
		},
		CardContent(
			{ class: "pt-6" },
			html(
				"div",
				{ class: "flex items-start justify-between mb-4" },
				html(
					"div",
					{
						class: "size-12 rounded-lg flex items-center justify-center text-2xl",
						style: account.color ? `background: ${account.color}20` : "background: var(--color-muted)",
					},
					account.icon || icon,
				),
				account.isArchived ? Badge({ variant: "secondary", size: "sm" }, "Archived") : "",
			),
			html("h3", { class: "font-semibold text-lg mb-1" }, account.name),
			html(
				"div",
				{ class: "flex items-center gap-2 text-sm text-muted-foreground mb-4" },
				Badge({ variant: "secondary", size: "sm" }, typeLabel),
				html("span", null, account.currency),
			),
			html(
				"div",
				{ class: cx("text-2xl font-bold tabular-nums", isNegative ? "text-destructive" : "") },
				formatCurrency(account.balance, account.currency),
			),
		),
		CardFooter(
			{ class: "gap-2" },
			Button(
				{ variant: "ghost", size: "sm", "data-action": "edit", "data-account-id": account.id },
				"Edit",
			),
			Button(
				{ variant: "ghost", size: "sm", "data-action": account.isArchived ? "unarchive" : "archive", "data-account-id": account.id },
				account.isArchived ? "Restore" : "Archive",
			),
		),
	)
}

const renderAccountForm = (account: Account | null): string => {
	const isEdit = account !== null

	return html(
		"form",
		{ class: "space-y-4", "data-form": "account" },
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Account Name"),
			Input({ name: "name", placeholder: "My Checking Account", value: account?.name ?? "" }),
		),
		html(
			"div",
			{ class: "grid grid-cols-2 gap-4" },
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Account Type"),
				Select({ name: "type", options: accountTypeOptions, value: account?.type ?? "checking" }),
			),
			html(
				"div",
				{ class: "space-y-2" },
				html("label", { class: "text-sm font-medium" }, "Currency"),
				Select({ name: "currency", options: currencyOptions, value: account?.currency ?? "USD" }),
			),
		),
		html(
			"div",
			{ class: "space-y-2" },
			html("label", { class: "text-sm font-medium" }, "Current Balance"),
			Input({ name: "balance", type: "number", step: "0.01", placeholder: "0.00", value: account?.balance?.toString() ?? "" }),
		),
	)
}

const renderDialog = (): string => {
	if (!model.dialogOpen) return ""

	const isEdit = model.editingAccount !== null
	const title = isEdit ? "Edit Account" : "Add Account"

	return Dialog(
		{ open: true },
		DialogBackdrop({ "data-action": "close-dialog" }),
		DialogHeader(null, DialogTitle(null, title)),
		DialogContent(null, renderAccountForm(model.editingAccount)),
		DialogFooter(
			null,
			Button({ variant: "outline", "data-action": "close-dialog" }, "Cancel"),
			Button({ variant: "default", "data-action": "save-account" }, isEdit ? "Save Changes" : "Create Account"),
		),
	)
}

const renderLoadingSkeleton = (): string => {
	return html(
		"div",
		{ class: "space-y-6" },
		html(
			"div",
			{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-4" },
			...Array(4).fill(null).map(() => SkeletonCard({ class: "h-24" })),
		),
		html(
			"div",
			{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-3" },
			...Array(6).fill(null).map(() => SkeletonCard({ class: "h-48" })),
		),
	)
}

const renderEmptyState = (): string => {
	return EmptyState(
		{ class: "py-16" },
		EmptyStateHeader(
			null,
			html("div", { class: "text-6xl mb-4" }, "🏦"),
			EmptyStateTitle(null, "No accounts yet"),
			EmptyStateDescription(null, "Add your first account to start tracking your finances."),
		),
		EmptyStateContent(
			null,
			Button({ variant: "default", "data-action": "add-account" }, "Add Account"),
		),
	)
}

export const renderAccountsPage = (): string => {
	if (model.loading === "loading" || model.loading === "idle") {
		return html(
			"div",
			null,
			html("h1", { class: "text-2xl font-bold mb-6" }, "Accounts"),
			renderLoadingSkeleton(),
		)
	}

	const accounts = model.showArchived ? model.accounts : model.accounts.filter((a) => !a.isArchived)

	if (accounts.length === 0 && !model.showArchived) {
		return html(
			"div",
			null,
			html("h1", { class: "text-2xl font-bold mb-6" }, "Accounts"),
			renderEmptyState(),
			renderDialog(),
		)
	}

	return html(
		"div",
		{ class: "space-y-6" },
		html(
			"div",
			{ class: "flex items-center justify-between" },
			html("h1", { class: "text-2xl font-bold" }, "Accounts"),
			html(
				"div",
				{ class: "flex items-center gap-2" },
				Button(
					{
						variant: model.showArchived ? "secondary" : "ghost",
						size: "sm",
						"data-action": "toggle-archived",
					},
					model.showArchived ? "Hide Archived" : "Show Archived",
				),
				Button({ variant: "default", size: "sm", "data-action": "add-account" }, "+ Account"),
			),
		),
		renderKpiBand(model.accounts),
		html(
			"div",
			{ class: "grid gap-4 md:grid-cols-2 lg:grid-cols-3" },
			...accounts.map(renderAccountCard),
		),
		renderDialog(),
	)
}

export const initAccounts = (): void => {
	model.loading = "loading"

	accountsStore.subscribe((state) => {
		model.accounts = state.data ?? []
		model.loading = state.loading
		model.error = state.error
	})

	loadAccounts(true)
}

export const handleAccountsAction = async (action: string, accountId?: string): Promise<void> => {
	if (action === "add-account") {
		model.editingAccount = null
		model.dialogOpen = true
	}
	if (action === "close-dialog") {
		model.dialogOpen = false
		model.editingAccount = null
	}
	if (action === "toggle-archived") {
		model.showArchived = !model.showArchived
	}
	if (action === "edit" && accountId) {
		const account = model.accounts.find((a) => a.id === accountId)
		if (account) {
			model.editingAccount = account
			model.dialogOpen = true
		}
	}
	if (action === "archive" && accountId) {
		await client.accounts.update(accountId, { isArchived: true })
		loadAccounts(true)
	}
	if (action === "unarchive" && accountId) {
		await client.accounts.update(accountId, { isArchived: false })
		loadAccounts(true)
	}
	if (action === "save-account") {
		const form = document.querySelector('[data-form="account"]') as HTMLFormElement
		if (form) {
			const formData = new FormData(form)
			const data = {
				name: formData.get("name") as string,
				type: formData.get("type") as Account["type"],
				currency: formData.get("currency") as string,
				balance: parseFloat(formData.get("balance") as string) || 0,
			}

			if (model.editingAccount) {
				await client.accounts.update(model.editingAccount.id, data)
			} else {
				await client.accounts.create(data)
			}

			model.dialogOpen = false
			model.editingAccount = null
			loadAccounts(true)
		}
	}
}
