/**
 * Soft-delete tables and the 30-day purge window.
 * Reads, balances, and aggregates ignore rows whose deleted_at is set.
 */
export const SOFT_DELETE_TABLES = [
	"transactions",
	"accounts",
	"categories",
	"budgets",
	"goals",
	"subscriptions",
	"investments",
	"quick_add_templates",
] as const

export type SoftDeleteTable = (typeof SOFT_DELETE_TABLES)[number]

export const PURGE_AFTER_DAYS = 30

export const isSoftDeleteTable = (table: string): table is SoftDeleteTable =>
	(SOFT_DELETE_TABLES as ReadonlyArray<string>).includes(table)

export const purgeCutoff = (now: Date = new Date()): Date => {
	const cutoff = new Date(now.getTime())
	cutoff.setUTCDate(cutoff.getUTCDate() - PURGE_AFTER_DAYS)
	return cutoff
}

export const electricLivePredicate = (table: string): string | null =>
	isSoftDeleteTable(table) ? `"deleted_at" IS NULL` : null
