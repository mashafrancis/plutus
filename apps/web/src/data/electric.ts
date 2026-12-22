/**
 * ElectricSQL Live Sync
 * 
 * Integrates @electric-sql/client ShapeStream for real-time
 * Postgres sync. Falls back gracefully to HTTP API when Electric
 * is unavailable or not configured.
 * 
 * Tables supported (from electric_publication):
 * - categories, accounts, transactions, subscriptions
 * - investments, investment_snapshots, goals
 * - notifications, activities, user_profiles, user_settings
 * - exchange_rates (shared read, no user_id scoping)
 */
import { ShapeStream, type Message, type Row } from "@electric-sql/client"

const ELECTRIC_URL = import.meta.env.VITE_ELECTRIC_URL

export type SyncState = "idle" | "connecting" | "syncing" | "synced" | "error"

interface SyncStatus {
	state: SyncState
	error: string | null
	lastSync: number | null
}

const syncStatuses = new Map<string, SyncStatus>()
const shapeStreams = new Map<string, ShapeStream<Row>>()
const shapeData = new Map<string, Row[]>()
type ShapeSubscriber<T> = (data: T[]) => void
const subscribers = new Map<string, Set<ShapeSubscriber<Row>>>()

export const isElectricAvailable = (): boolean => {
	return Boolean(ELECTRIC_URL)
}

export const getSyncStatus = (table: string): SyncStatus => {
	return syncStatuses.get(table) ?? { state: "idle", error: null, lastSync: null }
}

const updateSyncStatus = (table: string, partial: Partial<SyncStatus>): void => {
	const current = getSyncStatus(table)
	syncStatuses.set(table, { ...current, ...partial })
}

export type SupportedTable =
	| "categories"
	| "accounts"
	| "transactions"
	| "subscriptions"
	| "investments"
	| "investment_snapshots"
	| "goals"
	| "notifications"
	| "activities"
	| "user_profiles"
	| "user_settings"
	| "exchange_rates"

export const startShapeSync = <T extends Row>(
	table: SupportedTable,
	onData?: (data: T[]) => void,
): (() => void) => {
	if (!ELECTRIC_URL) {
		return () => {}
	}

	if (shapeStreams.has(table)) {
		if (onData) {
			const tableSubscribers = subscribers.get(table) ?? new Set()
			tableSubscribers.add(onData as ShapeSubscriber<Row>)
			subscribers.set(table, tableSubscribers)
			const existingData = shapeData.get(table)
			if (existingData) {
				onData(existingData as T[])
			}
		}
		return () => {
			if (onData) {
				const tableSubscribers = subscribers.get(table)
				if (tableSubscribers) {
					tableSubscribers.delete(onData as ShapeSubscriber<Row>)
				}
			}
		}
	}

	const url = new URL(`${ELECTRIC_URL}/v1/shape`)
	url.searchParams.set("table", table)

	updateSyncStatus(table, { state: "connecting", error: null })

	const stream = new ShapeStream<T>({
		url: url.toString(),
		fetchClient: (input, init) => fetch(input, { ...init, credentials: "include" }),
	})

	const dataMap = new Map<string, T>()
	
	stream.subscribe((messages: Message<T>[]) => {
		let hasChanges = false

		for (const message of messages) {
			if ("key" in message && "value" in message) {
				const key = message.key
				if (message.headers?.operation === "delete") {
					dataMap.delete(key)
				} else if (message.value) {
					dataMap.set(key, message.value)
				}
				hasChanges = true
			}
		}

		if (hasChanges) {
			const data = Array.from(dataMap.values())
			shapeData.set(table, data as Row[])
			updateSyncStatus(table, { state: "synced", lastSync: Date.now() })

			const tableSubscribers = subscribers.get(table)
			if (tableSubscribers) {
				for (const subscriber of tableSubscribers) {
					subscriber(data as Row[])
				}
			}
		}
	})

	shapeStreams.set(table, stream as ShapeStream<Row>)

	if (onData) {
		const tableSubscribers = subscribers.get(table) ?? new Set()
		tableSubscribers.add(onData as ShapeSubscriber<Row>)
		subscribers.set(table, tableSubscribers)
	}

	return () => {
		if (onData) {
			const tableSubscribers = subscribers.get(table)
			if (tableSubscribers) {
				tableSubscribers.delete(onData as ShapeSubscriber<Row>)
			}
		}
	}
}

export const stopShapeSync = (table: SupportedTable): void => {
	const stream = shapeStreams.get(table)
	if (stream) {
		shapeStreams.delete(table)
		shapeData.delete(table)
		subscribers.delete(table)
		updateSyncStatus(table, { state: "idle" })
	}
}

export const getShapeData = <T extends Row>(table: SupportedTable): T[] | null => {
	const data = shapeData.get(table)
	return data ? (data as T[]) : null
}

export const stopAllSync = (): void => {
	for (const table of shapeStreams.keys()) {
		stopShapeSync(table as SupportedTable)
	}
}
