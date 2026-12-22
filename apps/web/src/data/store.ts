/**
 * Data Store
 * 
 * Reactive data store with optimistic updates.
 * When VITE_ELECTRIC_URL is configured, collections stream live Postgres
 * changes via ElectricSQL. Falls back to the HTTP API when Electric is
 * unavailable or unreachable.
 */
import * as client from "./client.js"
import { isElectricAvailable, startShapeSync, getShapeData, type SupportedTable } from "./electric.js"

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

const tryElectricSync = <T>(
	table: SupportedTable,
	store: ReactiveStore<T>,
	transform?: (data: Record<string, unknown>[]) => T,
): boolean => {
	if (!isElectricAvailable()) {
		return false
	}

	const existingData = getShapeData(table)
	if (existingData && existingData.length > 0) {
		const data = transform 
			? transform(existingData as Record<string, unknown>[])
			: (existingData as T)
		store.setState({ data, loading: "success", lastFetched: Date.now() })
		return true
	}

	startShapeSync(table, (newData) => {
		if (newData && newData.length > 0) {
			const data = transform 
				? transform(newData as Record<string, unknown>[])
				: (newData as T)
			store.setState({ data, loading: "success", lastFetched: Date.now() })
		}
	})

	return false
}

export const loadCategories = async (preferElectric = true): Promise<client.Category[] | null> => {
	if (preferElectric && tryElectricSync<client.Category[]>("categories", categoriesStore)) {
		return categoriesStore.getState().data
	}
	return categoriesStore.fetch(async () => {
		const result = await client.categories.list()
		return result.categories
	})
}

export const loadAccounts = async (includeArchived = false, preferElectric = true): Promise<client.Account[] | null> => {
	if (preferElectric && !includeArchived) {
		const synced = tryElectricSync<client.Account[]>(
			"accounts",
			accountsStore,
			(data) => (data as unknown as client.Account[]).filter((a) => !a.isArchived),
		)
		if (synced) {
			return accountsStore.getState().data
		}
	}
	return accountsStore.fetch(async () => {
		const result = await client.accounts.list(includeArchived)
		return result.accounts
	})
}

export const loadTransactions = async (filters?: client.TransactionFilters, preferElectric = true): Promise<{ transactions: client.Transaction[]; total: number } | null> => {
	if (preferElectric && !filters) {
		const synced = tryElectricSync<{ transactions: client.Transaction[]; total: number }>(
			"transactions",
			transactionsStore,
			(data) => {
				const transactions = data as unknown as client.Transaction[]
				return { transactions, total: transactions.length }
			},
		)
		if (synced) {
			return transactionsStore.getState().data
		}
	}
	return transactionsStore.fetch(async () => {
		const result = await client.transactions.list(filters)
		return { transactions: result.transactions, total: result.total }
	})
}

export const loadSubscriptions = async (status?: client.Subscription["status"], preferElectric = true): Promise<client.Subscription[] | null> => {
	if (preferElectric && !status) {
		const synced = tryElectricSync<client.Subscription[]>("subscriptions", subscriptionsStore)
		if (synced) {
			return subscriptionsStore.getState().data
		}
	}
	return subscriptionsStore.fetch(async () => {
		const result = await client.subscriptions.list(status)
		return result.subscriptions
	})
}

export const loadInvestments = async (preferElectric = true): Promise<client.Investment[] | null> => {
	if (preferElectric) {
		const synced = tryElectricSync<client.Investment[]>("investments", investmentsStore)
		if (synced) {
			return investmentsStore.getState().data
		}
	}
	return investmentsStore.fetch(async () => {
		const result = await client.investments.list()
		return result.investments
	})
}

export const loadGoals = async (includeCompleted = false, preferElectric = true): Promise<client.Goal[] | null> => {
	if (preferElectric) {
		const synced = tryElectricSync<client.Goal[]>(
			"goals",
			goalsStore,
			includeCompleted
				? undefined
				: (data) => (data as unknown as client.Goal[]).filter((g) => !g.isCompleted),
		)
		if (synced) {
			return goalsStore.getState().data
		}
	}
	return goalsStore.fetch(async () => {
		const result = await client.goals.list(includeCompleted)
		return result.goals
	})
}

export const loadNotifications = async (unreadOnly = false, preferElectric = true): Promise<client.Notification[] | null> => {
	if (preferElectric) {
		const synced = tryElectricSync<client.Notification[]>(
			"notifications",
			notificationsStore,
			unreadOnly
				? (data) => (data as unknown as client.Notification[]).filter((n) => !n.isRead)
				: undefined,
		)
		if (synced) {
			return notificationsStore.getState().data
		}
	}
	return notificationsStore.fetch(async () => {
		const result = await client.notifications.list(unreadOnly)
		return result.notifications
	})
}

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
