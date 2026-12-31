/**
 * API Client
 * 
 * Effect-based HTTP client for the Plutus API.
 * Falls back to direct API calls when ElectricSQL is unavailable.
 */
import { cachedQuery, invalidateQueries } from "./query-cache.js"

// Requests stay on the page origin. In development the Vite server proxies
// `/api` to the API worker, so the session cookie travels with each request.
const API_BASE = ""

interface ApiOptions {
	method?: "GET" | "POST" | "PUT" | "DELETE"
	body?: unknown
	params?: Record<string, string | number | boolean | undefined>
}

export class ApiError extends Error {
	constructor(
		public status: number,
		public data: unknown,
	) {
		super(`API Error: ${status}`)
		this.name = "ApiError"
	}
}

const request = async <T>(url: string, method: string, body: unknown): Promise<T> => {
	const response = await fetch(url, {
		method,
		headers: body ? { "Content-Type": "application/json" } : undefined,
		body: body ? JSON.stringify(body) : undefined,
		credentials: "include",
	})

	const text = await response.text()
	let data: unknown = null
	if (text) {
		try {
			data = JSON.parse(text)
		} catch {
			data = text
		}
	}

	if (!response.ok) {
		const message =
			typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
				? data.error
				: typeof data === "object" && data !== null && "message" in data && typeof data.message === "string"
					? data.message
					: `Request failed with status ${response.status}`
		const error = new ApiError(response.status, data)
		error.message = message
		throw error
	}

	return data as T
}

export const api = async <T>(path: string, options: ApiOptions = {}): Promise<T> => {
	const { method = "GET", body, params } = options

	let url = `${API_BASE}/api${path}`
	if (params) {
		const searchParams = new URLSearchParams()
		for (const [key, value] of Object.entries(params)) {
			if (value !== undefined) {
				searchParams.set(key, String(value))
			}
		}
		const queryString = searchParams.toString()
		if (queryString) {
			url += `?${queryString}`
		}
	}

	if (method === "GET") {
		return cachedQuery(`GET ${url}`, () => request<T>(url, method, body))
	}

	const result = await request<T>(url, method, body)
	invalidateQueries()
	return result
}

export const categories = {
	list: (type?: "expense" | "income") =>
		api<{ categories: Category[] }>("/categories", { params: { type } }),
	get: (id: string) => api<{ category: Category }>(`/categories/${id}`),
	create: (input: CreateCategoryInput) =>
		api<{ category: Category }>("/categories", { method: "POST", body: input }),
	update: (id: string, input: UpdateCategoryInput) =>
		api<{ category: Category }>(`/categories/${id}`, { method: "PUT", body: input }),
	delete: (id: string, reassignTo?: string) =>
		api<{ success: boolean }>(`/categories/${id}`, { method: "DELETE", params: { reassignTo } }),
	restore: (id: string) => api<{ success: boolean }>(`/categories/${id}/restore`, { method: "POST" }),
	reorder: (ids: string[]) =>
		api<{ categories: Category[] }>("/categories/order", { method: "PUT", body: { ids } }),
}

export const accounts = {
	list: (includeArchived = false) =>
		api<{ accounts: Account[] }>("/accounts", { params: { includeArchived } }),
	get: (id: string) => api<{ account: Account }>(`/accounts/${id}`),
	create: (input: CreateAccountInput) =>
		api<{ account: Account }>("/accounts", { method: "POST", body: input }),
	update: (id: string, input: UpdateAccountInput) =>
		api<{ account: Account }>(`/accounts/${id}`, { method: "PUT", body: input }),
	delete: (id: string) => api<{ success: boolean }>(`/accounts/${id}`, { method: "DELETE" }),
	restore: (id: string) => api<{ success: boolean }>(`/accounts/${id}/restore`, { method: "POST" }),
	summary: () => api<{ summary: AccountsSummary }>("/accounts/summary"),
}

export const transactions = {
	list: (filters?: TransactionFilters) =>
		api<{ transactions: Transaction[]; total: number }>("/transactions", { params: filters as Record<string, string | number | boolean | undefined> }),
	/** Every matching row. The API returns at most 500 rows per request, so this pages by offset. */
	listAll: async (filters?: Omit<TransactionFilters, "limit" | "offset">) => {
		const pageSize = 500
		const first = await transactions.list({ ...filters, limit: pageSize, offset: 0 })
		const rows = [...first.transactions]
		const offsets: number[] = []
		for (let offset = pageSize; offset < first.total && offset < 20_000; offset += pageSize) offsets.push(offset)
		const pages = await Promise.all(offsets.map((offset) => transactions.list({ ...filters, limit: pageSize, offset })))
		for (const page of pages) rows.push(...page.transactions)
		return { transactions: rows, total: first.total }
	},
	get: (id: string) => api<{ transaction: Transaction }>(`/transactions/${id}`),
	create: (input: CreateTransactionInput) =>
		api<{ transaction: Transaction }>("/transactions", { method: "POST", body: input }),
	update: (id: string, input: UpdateTransactionInput) =>
		api<{ transaction: Transaction }>(`/transactions/${id}`, { method: "PUT", body: input }),
	delete: (id: string) => api<{ success: boolean }>(`/transactions/${id}`, { method: "DELETE" }),
	restore: (id: string) => api<{ success: boolean }>(`/transactions/${id}/restore`, { method: "POST" }),
	summary: (startDate?: string, endDate?: string) =>
		api<{ summary: TransactionsSummary }>("/transactions/summary", { params: { startDate, endDate } }),
	spending: (startDate?: string, endDate?: string) =>
		api<{ spending: SpendingByCategory[] }>("/transactions/spending", { params: { startDate, endDate } }),
	cashflow: (startDate?: string, endDate?: string, groupBy?: "day" | "week" | "month") =>
		api<{ cashflow: CashflowPeriod[] }>("/transactions/cashflow", { params: { startDate, endDate, groupBy } }),
}

export const subscriptions = {
	list: (status?: "active" | "paused" | "cancelled") =>
		api<{ subscriptions: Subscription[] }>("/subscriptions", { params: { status } }),
	get: (id: string) => api<{ subscription: Subscription }>(`/subscriptions/${id}`),
	create: (input: CreateSubscriptionInput) =>
		api<{ subscription: Subscription }>("/subscriptions", { method: "POST", body: input }),
	update: (id: string, input: UpdateSubscriptionInput) =>
		api<{ subscription: Subscription }>(`/subscriptions/${id}`, { method: "PUT", body: input }),
	delete: (id: string) => api<{ success: boolean }>(`/subscriptions/${id}`, { method: "DELETE" }),
	restore: (id: string) => api<{ success: boolean }>(`/subscriptions/${id}/restore`, { method: "POST" }),
	upcoming: (days?: number) => api<{ renewals: Subscription[] }>("/subscriptions/upcoming", { params: { days } }),
	summary: () => api<{ summary: SubscriptionsSummary }>("/subscriptions/summary"),
}

export const investments = {
	list: () => api<{ investments: Investment[] }>("/investments"),
	get: (id: string) => api<{ investment: Investment }>(`/investments/${id}`),
	create: (input: CreateInvestmentInput) =>
		api<{ investment: Investment }>("/investments", { method: "POST", body: input }),
	update: (id: string, input: UpdateInvestmentInput) =>
		api<{ investment: Investment }>(`/investments/${id}`, { method: "PUT", body: input }),
	delete: (id: string) => api<{ success: boolean }>(`/investments/${id}`, { method: "DELETE" }),
	restore: (id: string) => api<{ success: boolean }>(`/investments/${id}/restore`, { method: "POST" }),
	summary: () => api<{ summary: InvestmentsSummary }>("/investments/summary"),
	history: (days?: number) => api<{ history: PortfolioHistoryPoint[] }>("/investments/history", { params: { days } }),
	snapshots: (id: string, limit?: number) =>
		api<{ snapshots: InvestmentSnapshot[] }>(`/investments/${id}/snapshots`, { params: { limit } }),
}

export const goals = {
	list: (includeCompleted = false) =>
		api<{ goals: Goal[] }>("/goals", { params: { includeCompleted } }),
	get: (id: string) => api<{ goal: Goal }>(`/goals/${id}`),
	create: (input: CreateGoalInput) =>
		api<{ goal: Goal }>("/goals", { method: "POST", body: input }),
	update: (id: string, input: UpdateGoalInput) =>
		api<{ goal: Goal }>(`/goals/${id}`, { method: "PUT", body: input }),
	contribute: (id: string, amount: number) =>
		api<{ goal: Goal }>(`/goals/${id}/contribute`, { method: "POST", body: { amount } }),
	delete: (id: string) => api<{ success: boolean }>(`/goals/${id}`, { method: "DELETE" }),
	restore: (id: string) => api<{ success: boolean }>(`/goals/${id}/restore`, { method: "POST" }),
	summary: () => api<{ summary: GoalsSummary }>("/goals/summary"),
}

export const user = {
	profile: () => api<{ profile: UserProfile }>("/user/profile"),
	updateProfile: (input: UpdateUserProfileInput) =>
		api<{ profile: UserProfile }>("/user/profile", { method: "PUT", body: input }),
	settings: () => api<{ settings: UserSettings }>("/user/settings"),
	updateSettings: (input: UpdateUserSettingsInput) =>
		api<{ settings: UserSettings }>("/user/settings", { method: "PUT", body: input }),
}

export const data = {
	import: (input: ImportDataRequest) =>
		api<{ result: ImportDataResult }>("/data/import", { method: "POST", body: input }),
	export: () => api<{ transactions: ExportTransaction[] }>("/data/export"),
	erase: () => api<{ success: boolean }>("/data", { method: "DELETE" }),
}

export interface ImportDataRequest {
	accountId?: string
	account?: { _tag: "existing"; id: string } | { _tag: "new"; name: string; type: Account["type"]; currency: string }
	fundingAccountId?: string | null
	openingBalance?: number | null
	institution?: string | null
	holding?: { name: string; type: Investment["type"]; asOf: string } | null
	rows: {
		date: string
		note: string
		amount: number
		category: string
		type: "income" | "expense" | "deposit" | "withdrawal"
	}[]
	subscriptions: {
		name: string
		amount: number
		frequency: Subscription["frequency"]
		rowIndexes: number[]
	}[]
}

export interface ImportDataResult {
	imported: number
	skipped: number
	categoriesCreated: number
	subscriptionsCreated: number
	subscriptionsMatched: number
	subscriptionsLinked: number
	accountId: string
	accountName: string
	accountCreated: boolean
	openingBalanceApplied: boolean
	transfersMatched: number
	transfersCreated: number
	holdingUpdated: boolean
	balance: number
}

export interface ExportTransaction {
	date: string
	description: string
	amount: number
	currency: string
	category: string
	type: "expense" | "income" | "transfer"
	account: string
	notes: string | null
}

export const notifications = {
	list: (unreadOnly = false, limit = 50) =>
		api<{ notifications: Notification[] }>("/notifications", { params: { unreadOnly, limit } }),
	markRead: (notificationIds: string[]) =>
		api<{ count: number }>("/notifications/mark-read", { method: "POST", body: { notificationIds } }),
	markAllRead: () => api<{ success: boolean }>("/notifications/mark-all-read", { method: "POST" }),
	delete: (id: string) => api<{ success: boolean }>(`/notifications/${id}`, { method: "DELETE" }),
	unreadCount: () => api<{ count: number }>("/notifications/unread-count"),
}

export const exchangeRates = {
	list: (base?: string) => api<{ rates: ExchangeRate[] }>("/exchange-rates", { params: { base } }),
	convert: (amount: number, from: string, to: string) =>
		api<{ converted: number }>("/exchange-rates/convert", { params: { amount, from, to } }),
	history: (base: string, target: string, days?: number) =>
		api<{ history: ExchangeRateHistory[] }>("/exchange-rates/history", { params: { base, target, days } }),
}

export const activities = {
	list: (limit = 50, offset = 0) =>
		api<{ activities: Activity[] }>("/activities", { params: { limit, offset } }),
	recent: (hours = 24) => api<{ activities: Activity[] }>("/activities/recent", { params: { hours } }),
	summary: (days = 7) => api<{ summary: ActivitySummary[] }>("/activities/summary", { params: { days } }),
}

export interface InsightsBucket {
	start: string
	end: string
	label: string
	unit: "day" | "week" | "month" | "year"
	value: number
}

export interface InsightsTotals {
	spent: number
	income: number
	transfers: number
	transfersIn: number
	transfersOut: number
	net: number
}

export interface InsightsCategory {
	categoryId: string
	name: string
	icon: string
	color: string
	amount: number
	percentage: number
	count: number
	previousAmount: number
	changePercent: number | null
	buckets: InsightsBucket[]
}

export interface GoalPace {
	id: string
	name: string
	kind: "savings" | "debt"
	status: "On track" | "Behind" | "Not started" | "Paused" | "Overdue" | "Reached" | "Paid off"
	progress: number
	monthlyNeeded: number | null
	monthsDifference: number | null
	targetAmount: number
	currentAmount: number
}

export interface Insights {
	currency: string
	period: { kind: PeriodKind; start: string; end: string; title: string; isCurrent: boolean }
	previousPeriod: { start: string; end: string; title: string }
	view: "expense" | "income" | "transfer"
	accountId: string | null
	totals: InsightsTotals
	previousTotals: InsightsTotals
	comparison: {
		compares: boolean
		current: number
		previous: number
		percent: number | null
		previousLabel: string
	}
	buckets: InsightsBucket[]
	average: number
	averageUnit: string
	forecast: number | null
	categories: InsightsCategory[]
	byAccount: { accountId: string; name: string; amount: number; percentage: number; count: number }[]
	largest: {
		id: string
		description: string
		amount: number
		date: string
		categoryName: string
		categoryIcon: string
		accountName: string
	}[]
	recurring: {
		items: {
			id: string
			name: string
			amount: number
			frequency: string
			intervalCount: number
			monthly: number
			yearly: number
			nextRenewalDate: string
		}[]
		monthly: number
		yearly: number
	}
	transfers: {
		buckets: { start: string; end: string; label: string; incoming: number; outgoing: number }[]
		list: { id: string; description: string; amount: number; date: string; from: string; to: string | null }[]
	}
	netWorth: { current: number; start: number; change: number; series: number[]; previousSeries: number[] }
	savingsRate: number | null
	setAside: { amount: number; percentOfIncome: number | null }
	pace: GoalPace[]
}

export type PeriodKind = "day" | "week" | "month" | "quarter" | "year" | "custom"

export interface InsightsParams {
	kind: PeriodKind
	anchor?: string
	end?: string
	accountId?: string
	view?: "expense" | "income" | "transfer"
}

const localToday = (): string => {
	const now = new Date()
	return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

export const insights = {
	get: (params: InsightsParams) =>
		api<{ insights: Insights }>("/insights", {
			params: {
				...params,
				today: localToday(),
				tzOffset: new Date().getTimezoneOffset(),
			},
		}),
	cashflow: (params: { kind: PeriodKind; anchor?: string; accountId?: string; periods?: number }) =>
		api<{
			cashflow: {
				currency: string
				points: { start: string; end: string; label: string; income: number; spent: number; net: number }[]
			}
		}>("/insights/cashflow", {
			params: { ...params, today: localToday(), tzOffset: new Date().getTimezoneOffset() },
		}),
}

export type BudgetPeriod = "day" | "week" | "month" | "year"

export interface Budget {
	id: string
	categoryId: string | null
	amount: number
	currency: string
	period: BudgetPeriod
	resetAnchor: string
	accountIds: string[] | null
	rolloverEnabled: boolean
	rolloverBalance: number
	rolloverAnchor: string | null
	sortOrder: number
}

export interface BudgetInput {
	categoryId?: string | null
	amount?: number
	currency?: string
	period?: BudgetPeriod
	resetAnchor?: string
	accountIds?: string[] | null
	rolloverEnabled?: boolean
	sortOrder?: number
}

export interface BudgetStatus {
	budget: Budget
	category: { id: string; name: string; icon: string; color: string } | null
	currency: string
	periodStart: string
	periodEnd: string
	limit: number
	baseAmount: number
	carryIn: number | null
	spent: number
	remaining: number
	share: number
	elapsed: number
	daysLeft: number
	dailyAllowance: number
	forecast: number
	status: "onTrack" | "abovePace" | "nearLimit" | "over" | "ended" | "fresh"
	daily: { date: string; spent: number; cumulative: number }[]
	history: { start: string; end: string; limit: number; spent: number; over: boolean }[]
}

const tzParams = () => {
	const now = new Date()
	return {
		today: new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10),
		tzOffset: now.getTimezoneOffset(),
	}
}

export const budgets = {
	list: () => api<{ budgets: Budget[] }>("/budgets"),
	status: (anchor?: string) =>
		api<{ currency: string; budgets: BudgetStatus[] }>("/budgets/status", {
			params: { ...tzParams(), anchor },
		}),
	create: (input: BudgetInput) =>
		api<{ budget: Budget }>(`/budgets?tzOffset=${new Date().getTimezoneOffset()}&today=${tzParams().today}`, {
			method: "POST",
			body: input,
		}),
	update: (id: string, input: BudgetInput) =>
		api<{ budget: Budget }>(`/budgets/${id}?tzOffset=${new Date().getTimezoneOffset()}&today=${tzParams().today}`, {
			method: "PUT",
			body: input,
		}),
	delete: (id: string) => api<{ success: boolean }>(`/budgets/${id}`, { method: "DELETE" }),
	restore: (id: string) => api<{ success: boolean }>(`/budgets/${id}/restore`, { method: "POST" }),
	reorder: (ids: string[]) => api<{ budgets: Budget[] }>("/budgets/order", { method: "PUT", body: { ids } }),
}

export interface QuickAddTemplate {
	id: string
	name: string
	accountId: string
	categoryId: string
	type: "expense" | "income" | "transfer"
	amount: number
	currency: string
	note: string | null
	sortOrder: number
}

export interface QuickAddInput {
	name?: string
	accountId?: string
	categoryId?: string
	type?: "expense" | "income"
	amount?: number
	currency?: string
	note?: string | null
	sortOrder?: number
}

export const quickAdd = {
	list: () => api<{ templates: QuickAddTemplate[] }>("/quick-add"),
	create: (input: QuickAddInput) =>
		api<{ template: QuickAddTemplate }>("/quick-add", { method: "POST", body: input }),
	update: (id: string, input: QuickAddInput) =>
		api<{ template: QuickAddTemplate }>(`/quick-add/${id}`, { method: "PUT", body: input }),
	delete: (id: string) => api<{ success: boolean }>(`/quick-add/${id}`, { method: "DELETE" }),
	restore: (id: string) => api<{ success: boolean }>(`/quick-add/${id}/restore`, { method: "POST" }),
	log: (id: string) => api<{ transaction: Transaction }>(`/quick-add/${id}/log`, { method: "POST" }),
}

export const ai = {
	categorize: (description: string, type: "expense" | "income") =>
		api<{ categoryId: string | null; source: string }>("/ai/categorize", {
			method: "POST",
			body: { description, type },
		}),
	receipt: (image: string, type: "expense" | "income") =>
		api<{
			available: boolean
			merchant: string
			amount: number | null
			date: string | null
			categoryId: string | null
		}>("/ai/receipt", { method: "POST", body: { image, type } }),
}

export const dashboard = {
	summary: (dateRange = 30) => api<{ summary: DashboardSummary }>("/dashboard/summary", { params: { dateRange } }),
	charts: (dateRange = 30) => api<{ charts: DashboardCharts }>("/dashboard/charts", { params: { dateRange } }),
	recentTransactions: (limit = 10) =>
		api<{ transactions: RecentTransaction[] }>("/dashboard/transactions", { params: { limit } }),
}

export interface Category {
	id: string
	name: string
	icon: string
	color: string
	type: "expense" | "income"
	isDefault: boolean
	sortOrder?: number
}

export interface CreateCategoryInput {
	name: string
	icon: string
	color: string
	type: "expense" | "income"
	isDefault?: boolean
}

export interface UpdateCategoryInput {
	name?: string
	icon?: string
	color?: string
	type?: "expense" | "income"
	isDefault?: boolean
}

export interface Account {
	id: string
	name: string
	type: "checking" | "savings" | "credit" | "cash" | "investment"
	currency: string
	balance: number
	isArchived: boolean
	icon: string | null
	color: string | null
}

export interface CreateAccountInput {
	name: string
	type: Account["type"]
	currency: string
	balance?: number
	icon?: string | null
	color?: string | null
}

export interface UpdateAccountInput {
	name?: string
	type?: Account["type"]
	currency?: string
	balance?: number
	icon?: string | null
	color?: string | null
	isArchived?: boolean
}

export interface AccountsSummary {
	byType: { type: string; totalBalance: number; count: number }[]
	total: { totalBalance: number; count: number }
}

export interface Transaction {
	id: string
	accountId: string
	categoryId: string
	type: "expense" | "income" | "transfer"
	amount: number
	currency: string
	convertedAmount: number
	description: string
	date: string
	subscriptionId: string | null
	toAccountId: string | null
	notes: string | null
	categoryName?: string
}

export interface TransactionFilters {
	accountId?: string
	categoryId?: string
	type?: "expense" | "income" | "transfer"
	startDate?: string
	endDate?: string
	minAmount?: number
	maxAmount?: number
	search?: string
	limit?: number
	offset?: number
}

export interface CreateTransactionInput {
	accountId: string
	categoryId: string
	type: Transaction["type"]
	amount: number
	currency: string
	convertedAmount: number
	description: string
	date: string
	subscriptionId?: string | null
	toAccountId?: string | null
	notes?: string | null
}

export interface UpdateTransactionInput {
	accountId?: string
	categoryId?: string
	type?: Transaction["type"]
	amount?: number
	currency?: string
	convertedAmount?: number
	description?: string
	date?: string
	notes?: string | null
	toAccountId?: string | null
}

export interface TransactionsSummary {
	income: number
	expense: number
	transfer: number
	incomeCount: number
	expenseCount: number
	transferCount: number
}

export interface SpendingByCategory {
	categoryId: string
	categoryName: string
	categoryColor: string
	amount: number
	percentage: number
	transactionCount: number
}

export interface CashflowPeriod {
	period: string
	income: number
	expenses: number
	net: number
}

export interface Subscription {
	id: string
	name: string
	accountId: string
	categoryId: string
	amount: number
	currency: string
	frequency: "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "once"
	startDate: string
	nextRenewalDate: string
	status: "active" | "paused" | "cancelled"
	description: string | null
	notifyDaysBefore: number
	autoRenew: boolean
	intervalCount?: number
}

export interface CreateSubscriptionInput {
	name: string
	accountId: string
	categoryId: string
	amount: number
	currency: string
	frequency: Subscription["frequency"]
	startDate: string
	nextRenewalDate: string
	status?: Subscription["status"]
	description?: string | null
	notifyDaysBefore?: number
	autoRenew?: boolean
	intervalCount?: number
}

export interface UpdateSubscriptionInput {
	name?: string
	accountId?: string
	categoryId?: string
	amount?: number
	currency?: string
	frequency?: Subscription["frequency"]
	nextRenewalDate?: string
	status?: Subscription["status"]
	description?: string | null
	notifyDaysBefore?: number
	autoRenew?: boolean
	intervalCount?: number
}

export interface SubscriptionsSummary {
	byStatusAndFrequency: { status: string; frequency: string; count: number; total: number }[]
	monthlyBurn: number
	yearlyBurn: number
}

export interface Investment {
	id: string
	name: string
	type: "stock" | "etf" | "crypto" | "mutual_fund" | "bond" | "real_estate" | "other"
	symbol: string | null
	quantity: number
	purchasePrice: number
	currentPrice: number
	currency: string
	purchaseDate: string
	accountId: string | null
	notes: string | null
}

export interface CreateInvestmentInput {
	name: string
	type: Investment["type"]
	symbol?: string | null
	quantity: number
	purchasePrice: number
	currentPrice: number
	currency: string
	purchaseDate: string
	accountId?: string | null
	notes?: string | null
}

export interface UpdateInvestmentInput {
	name?: string
	type?: Investment["type"]
	symbol?: string | null
	quantity?: number
	purchasePrice?: number
	currentPrice?: number
	currency?: string
	accountId?: string | null
	notes?: string | null
}

export interface InvestmentsSummary {
	byType: {
		type: string
		count: number
		currentValue: number
		costBasis: number
		gainLoss: number
		percentage: number
	}[]
	total: {
		currentValue: number
		costBasis: number
		gainLoss: number
		gainLossPercent: number
		count: number
	}
}

export interface InvestmentSnapshot {
	id: string
	investmentId: string
	price: number
	totalValue: number
	date: string
}

export interface PortfolioHistoryPoint {
	date: string
	value: number
}

export interface Goal {
	id: string
	name: string
	targetAmount: number
	currentAmount: number
	currency: string
	targetDate: string | null
	accountId: string | null
	icon: string | null
	color: string | null
	isCompleted: boolean
	kind?: "savings" | "debt"
	interestRate?: number | null
	monthlyAmount?: number | null
	paused?: boolean
	createdAt?: string
}

export interface CreateGoalInput {
	name: string
	targetAmount: number
	currentAmount?: number
	currency: string
	targetDate?: string | null
	accountId?: string | null
	icon?: string | null
	color?: string | null
	kind?: "savings" | "debt"
	interestRate?: number | null
	monthlyAmount?: number | null
	paused?: boolean
}

export interface UpdateGoalInput {
	name?: string
	targetAmount?: number
	currentAmount?: number
	currency?: string
	targetDate?: string | null
	accountId?: string | null
	icon?: string | null
	color?: string | null
	isCompleted?: boolean
	kind?: "savings" | "debt"
	interestRate?: number | null
	monthlyAmount?: number | null
	paused?: boolean
}

export interface GoalsSummary {
	activeCount: number
	completedCount: number
	totalTarget: number
	totalCurrent: number
	overallProgress: number
}

export interface UserProfile {
	id: string
	name: string | null
	avatar: string | null
}

export interface UpdateUserProfileInput {
	name?: string | null
	avatar?: string | null
}

export interface UserSettings {
	id: string
	baseCurrency: string
	defaultAccountId: string | null
	notificationsEnabled: boolean
	emailNotifications: boolean
	dashboardDateRange: number
	onboardingCompleted: boolean
	onboardingStep: number
	firstWeekday?: number
	firstDayOfMonth?: number
	showCents?: boolean
	showSign?: boolean
	privacyMode?: boolean
	numberEntry?: "standard" | "pre-dotted"
	calculatorEnabled?: boolean
	incomeTracking?: boolean
	noteSuggestions?: boolean
	dailyCheckIn?: boolean
	dailyCheckInHour?: number
	upcomingChargeDays?: number
	goalReminderDay?: number | null
}

export interface UpdateUserSettingsInput {
	baseCurrency?: string
	defaultAccountId?: string | null
	notificationsEnabled?: boolean
	emailNotifications?: boolean
	dashboardDateRange?: number
	onboardingCompleted?: boolean
	onboardingStep?: number
	firstWeekday?: number
	firstDayOfMonth?: number
	showCents?: boolean
	showSign?: boolean
	privacyMode?: boolean
	numberEntry?: "standard" | "pre-dotted"
	calculatorEnabled?: boolean
	incomeTracking?: boolean
	noteSuggestions?: boolean
	dailyCheckIn?: boolean
	dailyCheckInHour?: number
	upcomingChargeDays?: number
	goalReminderDay?: number | null
}

export interface Notification {
	id: string
	type: "subscription_renewal" | "goal_reached" | "budget_exceeded" | "general"
	title: string
	message: string
	isRead: boolean
	relatedId: string | null
	createdAt: string
}

export interface ExchangeRate {
	id: string
	baseCurrency: string
	targetCurrency: string
	rate: number
	timestamp: string
}

export interface ExchangeRateHistory {
	date: string
	rate: number
}

export interface Activity {
	id: string
	type: string
	entityId: string
	entityType: string
	description: string
	timestamp: string
	metadata: unknown
}

export interface ActivitySummary {
	date: string
	entityType: string
	count: number
}

export interface DashboardSummary {
	netWorth: number
	netWorthChange: number
	netWorthChangePercent: number
	totalIncome: number
	totalExpenses: number
	previousIncome?: number
	previousExpenses?: number
	incomeChangePercent?: number | null
	expenseChangePercent?: number | null
	totalSavings: number
	totalInvestments: number
	upcomingSubscriptions: number
	activeGoals: number
	accountsCount: number
	goalsProgress: number
	investmentGainLoss: number
	investmentGainLossPercent: number
}

export interface DashboardCharts {
	cashflow: CashflowPeriod[]
	spendingByCategory: SpendingByCategory[]
	portfolioHistory: PortfolioHistoryPoint[]
	upcomingRenewals: Subscription[]
}

export interface RecentTransaction {
	id: string
	type: string
	amount: number
	currency: string
	description: string
	date: string
	categoryName: string
	categoryIcon: string
	categoryColor: string
	accountName: string
}
