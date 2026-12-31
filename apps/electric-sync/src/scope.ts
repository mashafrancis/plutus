const SOFT_DELETE_TABLES = new Set([
	"transactions",
	"accounts",
	"categories",
	"budgets",
	"goals",
	"subscriptions",
	"investments",
	"quick_add_templates",
])

export function enforceUserScope(url: URL, userId: string, table: string): URL {
	const enforcedUrl = new URL(url.toString())
	const userIdCondition = `"user_id" = '${userId}'`
	const liveCondition = SOFT_DELETE_TABLES.has(table) ? `"deleted_at" IS NULL` : null
	const scope = liveCondition ? `${userIdCondition} AND ${liveCondition}` : userIdCondition
	const existingWhere = enforcedUrl.searchParams.get("where")

	enforcedUrl.searchParams.set(
		"where",
		existingWhere ? `(${existingWhere}) AND (${scope})` : scope,
	)

	return enforcedUrl
}
