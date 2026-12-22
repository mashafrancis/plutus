/**
 * Data Store
 *
 * Reactive data store with optimistic updates.
 * When ElectricSQL is configured, collections stream live Postgres
 * changes. The HTTP API supplies the first result and remains the
 * fallback when Electric is unavailable or unreachable.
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
	private version = 0

	subscribe(subscriber: Subscriber<T>): () => void {
		this.subscribers.add(subscriber)
		subscriber(this.state)
		return () => this.subscribers.delete(subscriber)
	}

	getState(): DataState<T> {
		return this.state
	}

	nextVersion(): number {
		this.version += 1
		return this.version
	}

	currentVersion(): number {
		return this.version
	}

	/** Records a newer live update so an older HTTP response cannot replace it. */
	markLiveUpdate(): void {
		this.version += 1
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
		const version = this.nextVersion()
		this.setState({ loading: "loading", error: null })
		try {
			const data = await fetcher()
			if (version === this.version) {
				this.setState({ data, loading: "success", lastFetched: Date.now() })
			}
			return this.state.data
		} catch (e) {
			if (version === this.version) {
				const error = e instanceof Error ? e.message : "Unknown error"
				this.setState({ loading: "error", error })
			}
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

const liveStops = new Map<string, () => void>()

const followElectric = <T>(
	key: string,
	table: SupportedTable,
	store: ReactiveStore<T>,
	transform: (data: Record<string, unknown>[]) => T,
): void => {
	if (!isElectricAvailable() || liveStops.has(key)) return
	const stop = startShapeSync(table, (newData) => {
		store.markLiveUpdate()
		store.setState({
			data: transform(newData as Record<string, unknown>[]),
			loading: "success",
			error: null,
			lastFetched: Date.now(),
		})
	})
	liveStops.set(key, stop)
}

const readElectric = <T>(
	table: SupportedTable,
	store: ReactiveStore<T>,
	transform: (data: Record<string, unknown>[]) => T,
): boolean => {
	const existingData = getShapeData(table)
	if (existingData === null) return false
	store.setState({
		data: transform(existingData as Record<string, unknown>[]),
		loading: "success",
		lastFetched: Date.now(),
	})
	return true
}

const asList = <T>(data: Record<string, unknown>[]): T => data as unknown as T

export const loadCategories = async (preferElectric = true): Promise<client.Category[] | null> => {
	if (preferElectric && isElectricAvailable()) {
		followElectric("categories", "categories", categoriesStore, asList<client.Category[]>)
		if (readElectric("categories", categoriesStore, asList<client.Category[]>)) {
			return categoriesStore.getState().data
		}
	}
	return categoriesStore.fetch(async () => (await client.categories.list()).categories)
}

export const loadAccounts = async (
	includeArchived = false,
	preferElectric = true,
): Promise<client.Account[] | null> => {
	if (preferElectric && isElectricAvailable()) {
		const transform = (data: Record<string, unknown>[]) => {
			const accounts = data as unknown as client.Account[]
			return includeArchived ? accounts : accounts.filter((account) => !account.isArchived)
		}
		followElectric(`accounts:${includeArchived}`, "accounts", accountsStore, transform)
		if (readElectric("accounts", accountsStore, transform)) return accountsStore.getState().data
	}
	return accountsStore.fetch(async () => (await client.accounts.list(includeArchived)).accounts)
}

export const loadTransactions = async (
	filters?: client.TransactionFilters,
	preferElectric = true,
): Promise<{ transactions: client.Transaction[]; total: number } | null> => {
	const hasFilters =
		filters !== undefined &&
		Object.values(filters).some((value) => value !== undefined && value !== "" && value !== null)
	if (preferElectric && !hasFilters && isElectricAvailable()) {
		const transform = (data: Record<string, unknown>[]) => {
			const transactions = [...(data as unknown as client.Transaction[])].sort(
				(a, b) => new Date(b.date).getTime() - new Date(a.date).getTime(),
			)
			return { transactions, total: transactions.length }
		}
		followElectric("transactions", "transactions", transactionsStore, transform)
		if (readElectric("transactions", transactionsStore, transform)) {
			return transactionsStore.getState().data
		}
	}
	return transactionsStore.fetch(async () => {
		const result = await client.transactions.list(filters)
		return { transactions: result.transactions, total: result.total }
	})
}

export const loadSubscriptions = async (
	status?: client.Subscription["status"],
	preferElectric = true,
): Promise<client.Subscription[] | null> => {
	if (preferElectric && !status && isElectricAvailable()) {
		followElectric("subscriptions", "subscriptions", subscriptionsStore, asList<client.Subscription[]>)
		if (readElectric("subscriptions", subscriptionsStore, asList<client.Subscription[]>)) {
			return subscriptionsStore.getState().data
		}
	}
	return subscriptionsStore.fetch(async () => (await client.subscriptions.list(status)).subscriptions)
}

export const loadInvestments = async (preferElectric = true): Promise<client.Investment[] | null> => {
	if (preferElectric && isElectricAvailable()) {
		followElectric("investments", "investments", investmentsStore, asList<client.Investment[]>)
		if (readElectric("investments", investmentsStore, asList<client.Investment[]>)) {
			return investmentsStore.getState().data
		}
	}
	return investmentsStore.fetch(async () => (await client.investments.list()).investments)
}

export const loadGoals = async (
	includeCompleted = false,
	preferElectric = true,
): Promise<client.Goal[] | null> => {
	if (preferElectric && isElectricAvailable()) {
		const transform = (data: Record<string, unknown>[]) => {
			const goals = data as unknown as client.Goal[]
			return includeCompleted ? goals : goals.filter((goal) => !goal.isCompleted)
		}
		followElectric(`goals:${includeCompleted}`, "goals", goalsStore, transform)
		if (readElectric("goals", goalsStore, transform)) return goalsStore.getState().data
	}
	return goalsStore.fetch(async () => (await client.goals.list(includeCompleted)).goals)
}

export const loadNotifications = async (
	unreadOnly = false,
	preferElectric = true,
): Promise<client.Notification[] | null> => {
	if (preferElectric && isElectricAvailable()) {
		const transform = (data: Record<string, unknown>[]) => {
			const notifications = data as unknown as client.Notification[]
			return unreadOnly ? notifications.filter((notification) => !notification.isRead) : notifications
		}
		followElectric(`notifications:${unreadOnly}`, "notifications", notificationsStore, transform)
		if (readElectric("notifications", notificationsStore, transform)) {
			return notificationsStore.getState().data
		}
	}
	return notificationsStore.fetch(async () => (await client.notifications.list(unreadOnly)).notifications)
}

export const loadUserProfile = () =>
	userProfileStore.fetch(async () => (await client.user.profile()).profile)

export const loadUserSettings = () =>
	userSettingsStore.fetch(async () => (await client.user.settings()).settings)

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

/** Stops every live shape subscription started by the loaders. */
export const stopLiveSync = (): void => {
	for (const stop of liveStops.values()) stop()
	liveStops.clear()
}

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
