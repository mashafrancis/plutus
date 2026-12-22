/**
 * Data Store
 * 
 * Reactive data store with optimistic updates.
 * Uses direct API calls, with ElectricSQL fallback when configured.
 */
import * as client from "./client.js"

export type LoadingState = "idle" | "loading" | "success" | "error"

export interface DataState<T> {
	data: T | null
	loading: LoadingState
	error: string | null
	lastFetched: number | null
}

const createDataState = <T>(): DataState<T> => ({
	data: null,
	loading: "idle",
	error: null,
	lastFetched: null,
})

type Subscriber<T> = (state: DataState<T>) => void

class ReactiveStore<T> {
	private state: DataState<T> = createDataState()
	private subscribers: Set<Subscriber<T>> = new Set()

	subscribe(subscriber: Subscriber<T>): () => void {
		this.subscribers.add(subscriber)
		subscriber(this.state)
		return () => this.subscribers.delete(subscriber)
	}

	getState(): DataState<T> {
		return this.state
	}

	setState(partial: Partial<DataState<T>>): void {
		this.state = { ...this.state, ...partial }
		this.notify()
	}

	private notify(): void {
		for (const subscriber of this.subscribers) {
			subscriber(this.state)
		}
	}

	async fetch(fetcher: () => Promise<T>): Promise<T | null> {
		this.setState({ loading: "loading", error: null })
		try {
			const data = await fetcher()
			this.setState({ data, loading: "success", lastFetched: Date.now() })
			return data
		} catch (e) {
			const error = e instanceof Error ? e.message : "Unknown error"
			this.setState({ loading: "error", error })
			return null
		}
	}
}

export const dashboardStore = new ReactiveStore<client.DashboardSummary>()
export const dashboardChartsStore = new ReactiveStore<client.DashboardCharts>()
export const recentTransactionsStore = new ReactiveStore<client.RecentTransaction[]>()

export const categoriesStore = new ReactiveStore<client.Category[]>()
export const accountsStore = new ReactiveStore<client.Account[]>()
export const transactionsStore = new ReactiveStore<{ transactions: client.Transaction[]; total: number }>()
export const subscriptionsStore = new ReactiveStore<client.Subscription[]>()
export const investmentsStore = new ReactiveStore<client.Investment[]>()
export const goalsStore = new ReactiveStore<client.Goal[]>()
export const notificationsStore = new ReactiveStore<client.Notification[]>()
export const userProfileStore = new ReactiveStore<client.UserProfile>()
export const userSettingsStore = new ReactiveStore<client.UserSettings>()

export interface UserState {
	profile: client.UserProfile | null
	settings: client.UserSettings | null
}

export const userStore = new ReactiveStore<UserState>()

export const loadDashboard = async (dateRange = 30) => {
	await Promise.all([
		dashboardStore.fetch(async () => {
			const result = await client.dashboard.summary(dateRange)
			return result.summary
		}),
		dashboardChartsStore.fetch(async () => {
			const result = await client.dashboard.charts(dateRange)
			return result.charts
		}),
		recentTransactionsStore.fetch(async () => {
			const result = await client.dashboard.recentTransactions()
			return result.transactions
		}),
	])
}

export const loadCategories = () =>
	categoriesStore.fetch(async () => {
		const result = await client.categories.list()
		return result.categories
	})

export const loadAccounts = (includeArchived = false) =>
	accountsStore.fetch(async () => {
		const result = await client.accounts.list(includeArchived)
		return result.accounts
	})

export const loadTransactions = (filters?: client.TransactionFilters) =>
	transactionsStore.fetch(async () => {
		const result = await client.transactions.list(filters)
		return { transactions: result.transactions, total: result.total }
	})

export const loadSubscriptions = (status?: client.Subscription["status"]) =>
	subscriptionsStore.fetch(async () => {
		const result = await client.subscriptions.list(status)
		return result.subscriptions
	})

export const loadInvestments = () =>
	investmentsStore.fetch(async () => {
		const result = await client.investments.list()
		return result.investments
	})

export const loadGoals = (includeCompleted = false) =>
	goalsStore.fetch(async () => {
		const result = await client.goals.list(includeCompleted)
		return result.goals
	})

export const loadNotifications = (unreadOnly = false) =>
	notificationsStore.fetch(async () => {
		const result = await client.notifications.list(unreadOnly)
		return result.notifications
	})

export const loadUserProfile = () =>
	userProfileStore.fetch(async () => {
		const result = await client.user.profile()
		return result.profile
	})

export const loadUserSettings = () =>
	userSettingsStore.fetch(async () => {
		const result = await client.user.settings()
		return result.settings
	})

export const loadUser = () =>
	userStore.fetch(async () => {
		const [profileResult, settingsResult] = await Promise.all([
			client.user.profile(),
			client.user.settings(),
		])
		return {
			profile: profileResult.profile,
			settings: settingsResult.settings,
		}
	})

export type {
	Category,
	Account,
	Transaction,
	Subscription,
	Investment,
	Goal,
	Notification,
	UserProfile,
	UserSettings,
	DashboardSummary,
	DashboardCharts,
	RecentTransaction,
	InvestmentsSummary,
	PortfolioHistoryPoint,
} from "./client.js"

export { client }
