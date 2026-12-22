/**
 * Data Repository
 *
 * Bulk import, export, and erase of a user's financial data.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId } from "@plutus/db/schema"
import { DatabaseError, NotFoundError, ValidationError } from "../lib/errors.js"
import { createActivity } from "../lib/activity.js"
import { requireOwned } from "../lib/ownership.js"
import { convertAmount } from "./exchange-rates.js"
import { listCategories } from "./categories.js"
import type { ImportDataInput } from "../lib/schemas.js"

export interface ImportResult {
	readonly imported: number
	readonly skipped: number
	readonly categoriesCreated: number
	readonly subscriptionsCreated: number
	readonly subscriptionsMatched: number
	readonly subscriptionsLinked: number
}

export interface ExportTransaction {
	readonly date: string
	readonly description: string
	readonly amount: number
	readonly currency: string
	readonly category: string
	readonly type: "expense" | "income" | "transfer"
	readonly account: string
	readonly notes: string | null
}

const INSERT_CHUNK = 500

const CATEGORY_ICONS: Readonly<Record<string, string>> = {
	"airtime & data": "📱",
	"bank transfers": "🏦",
	"cash withdrawal": "🏧",
	donations: "🙏",
	entertainment: "🎮",
	fashion: "👕",
	fees: "🧾",
	food: "🍔",
	"food delivery": "🛵",
	"government services": "🏛️",
	groceries: "🛒",
	healthcare: "💊",
	investments: "📈",
	loans: "💳",
	"personal care": "💈",
	savings: "🐷",
	shopping: "🛍️",
	subscriptions: "🔁",
	transfers: "↔️",
	transport: "🚗",
	utilities: "💡",
}

const categoryKey = (name: string, type: "expense" | "income") => `${type}:${name.trim().toLowerCase()}`

const rowKey = (date: string, amount: number, description: string, type: string) =>
	`${new Date(date).toISOString()}|${amount.toFixed(4)}|${description}|${type}`

type Frequency = ImportDataInput["subscriptions"][number]["frequency"]

const addPeriod = (iso: string, frequency: Frequency): string => {
	const date = new Date(iso)
	if (frequency === "daily") date.setUTCDate(date.getUTCDate() + 1)
	else if (frequency === "weekly") date.setUTCDate(date.getUTCDate() + 7)
	else if (frequency === "monthly") date.setUTCMonth(date.getUTCMonth() + 1)
	else if (frequency === "quarterly") date.setUTCMonth(date.getUTCMonth() + 3)
	else date.setUTCFullYear(date.getUTCFullYear() + 1)
	return date.toISOString()
}

const asDatabaseError = (operation: string) => (e: unknown) =>
	e instanceof NotFoundError || e instanceof ValidationError
		? e
		: new DatabaseError({ operation, message: String(e) })

export const importData = (userId: UserId, input: ImportDataInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		yield* requireOwned(userId, "accounts", input.accountId)
		yield* listCategories(userId)

		for (const subscription of input.subscriptions) {
			if (subscription.rowIndexes.some((index) => index >= input.rows.length)) {
				return yield* Effect.fail(
					new ValidationError({
						field: "subscriptions",
						message: `Subscription "${subscription.name}" points at a row that is not in the import`,
					}),
				)
			}
		}

		const result = yield* sql
			.withTransaction(
				Effect.gen(function* () {
					yield* sql`SELECT pg_advisory_xact_lock(hashtext(${userId}))`
					const accounts = yield* sql`
						SELECT currency FROM accounts
						WHERE id = ${input.accountId} AND user_id = ${userId}
						FOR UPDATE
					`
					const currency = String(accounts[0]?.currency ?? "KES")

					const settings = yield* sql`SELECT base_currency FROM user_settings WHERE user_id = ${userId}`
					const baseCurrency = String(settings[0]?.base_currency ?? currency)
					const rate = yield* convertAmount(1, currency, baseCurrency)

					// Categories: match by name and type, create the missing ones.
					const categoryRows = yield* sql`
						SELECT id, name, type FROM categories WHERE user_id = ${userId}
					`
					const categoryIds = new Map<string, string>()
					for (const row of categoryRows) {
						categoryIds.set(categoryKey(String(row.name), row.type as "expense" | "income"), String(row.id))
					}
					let categoriesCreated = 0
					const now = new Date().toISOString()
					for (const row of input.rows) {
						const key = categoryKey(row.category, row.type)
						if (categoryIds.has(key)) continue
						const id = crypto.randomUUID()
						const name = row.category.trim().slice(0, 255)
						yield* sql`
							INSERT INTO categories (id, user_id, name, icon, color, type, is_default, created_at, updated_at)
							VALUES (
								${id}, ${userId}, ${name},
								${CATEGORY_ICONS[name.toLowerCase()] ?? (row.type === "income" ? "💰" : "🏷️")},
								${row.type === "income" ? "#10b981" : "#64748b"},
								${row.type}, false, ${now}, ${now}
							)
						`
						categoryIds.set(key, id)
						categoriesCreated++
					}

					// Duplicates: rows already stored for this account with the same date,
					// amount, description and type. Counts are compared so repeated
					// identical rows inside one file are all kept on the first import.
					const dates = input.rows.map((row) => Date.parse(row.date))
					const minDate = new Date(Math.min(...dates)).toISOString()
					const maxDate = new Date(Math.max(...dates)).toISOString()
					const existing = yield* sql`
						SELECT id, date, amount, description, type, subscription_id
						FROM transactions
						WHERE user_id = ${userId} AND account_id = ${input.accountId}
							AND date >= ${minDate} AND date <= ${maxDate}
						ORDER BY created_at ASC
					`
					const stored = new Map<string, Array<{ id: string; subscriptionId: string | null }>>()
					for (const row of existing) {
						const key = rowKey(
							new Date(row.date as string).toISOString(),
							Number(row.amount),
							String(row.description),
							String(row.type),
						)
						const list = stored.get(key) ?? []
						list.push({
							id: String(row.id),
							subscriptionId: row.subscription_id === null ? null : String(row.subscription_id),
						})
						stored.set(key, list)
					}

					const transactionIds: Array<string> = []
					const toInsert: Array<{ index: number; id: string }> = []
					const seen = new Map<string, number>()
					let skipped = 0
					input.rows.forEach((row, index) => {
						const key = rowKey(row.date, row.amount, row.note, row.type)
						const occurrence = seen.get(key) ?? 0
						seen.set(key, occurrence + 1)
						const match = stored.get(key)?.[occurrence]
						if (match) {
							transactionIds[index] = match.id
							skipped++
						} else {
							const id = crypto.randomUUID()
							transactionIds[index] = id
							toInsert.push({ index, id })
						}
					})

					// Subscriptions: match by name or create, then remember which rows link to them.
					const existingSubscriptions = yield* sql`
						SELECT id, name FROM subscriptions WHERE user_id = ${userId}
					`
					const subscriptionIds = new Map<string, string>()
					for (const row of existingSubscriptions) {
						subscriptionIds.set(String(row.name).trim().toLowerCase(), String(row.id))
					}
					const rowSubscription = new Map<number, string>()
					let subscriptionsCreated = 0
					let subscriptionsMatched = 0
					for (const subscription of input.subscriptions) {
						if (subscription.rowIndexes.length === 0) continue
						const nameKey = subscription.name.trim().toLowerCase()
						let id = subscriptionIds.get(nameKey)
						if (id) {
							subscriptionsMatched++
						} else {
							const charges = subscription.rowIndexes
								.map((index) => input.rows[index])
								.filter((row): row is ImportDataInput["rows"][number] => row !== undefined)
								.sort((a, b) => Date.parse(a.date) - Date.parse(b.date))
							const first = charges[0]
							const latest = charges.at(-1)
							if (!first || !latest) continue
							const categoryId = categoryIds.get(categoryKey(latest.category, latest.type))
							if (!categoryId) continue
							id = crypto.randomUUID()
							yield* sql`
								INSERT INTO subscriptions (
									id, user_id, name, account_id, category_id, amount, currency,
									frequency, start_date, next_renewal_date, status, description,
									notify_days_before, auto_renew, created_at, updated_at
								)
								VALUES (
									${id}, ${userId}, ${subscription.name.trim().slice(0, 255)}, ${input.accountId}, ${categoryId},
									${subscription.amount}, ${currency}, ${subscription.frequency},
									${first.date}, ${addPeriod(latest.date, subscription.frequency)}, 'active',
									${"Detected from imported transactions"}, 3, true, ${now}, ${now}
								)
							`
							subscriptionIds.set(nameKey, id)
							subscriptionsCreated++
						}
						for (const index of subscription.rowIndexes) rowSubscription.set(index, id)
					}

					for (let start = 0; start < toInsert.length; start += INSERT_CHUNK) {
						const chunk = toInsert.slice(start, start + INSERT_CHUNK)
						const values = chunk.map(({ index, id }) => {
							const row = input.rows[index]
							if (!row) throw new Error("Import row missing")
							return {
								id,
								category_id: categoryIds.get(categoryKey(row.category, row.type)) ?? "",
								type: row.type,
								amount: row.amount,
								converted_amount: row.amount * rate,
								description: row.note,
								date: row.date,
								subscription_id: rowSubscription.get(index) ?? null,
							}
						})
						yield* sql`
							INSERT INTO transactions (
								id, user_id, account_id, category_id, type, amount, currency,
								converted_amount, description, date, subscription_id, created_at, updated_at
							)
							SELECT v.id, ${userId}::uuid, ${input.accountId}::uuid, v.category_id, v.type::transaction_type,
								v.amount, ${currency}, v.converted_amount, v.description, v.date, v.subscription_id,
								${now}::timestamptz, ${now}::timestamptz
							FROM jsonb_to_recordset(${JSON.stringify(values)}::text::jsonb) AS v(
								id uuid, category_id uuid, type text, amount numeric, converted_amount numeric,
								description text, date timestamptz, subscription_id uuid
							)
						`
					}

					// Link rows that were already stored to their subscription when unlinked.
					let subscriptionsLinked = 0
					const storedById = new Map<string, string | null>()
					for (const list of stored.values()) {
						for (const item of list) storedById.set(item.id, item.subscriptionId)
					}
					const insertedIds = new Set(toInsert.map((item) => item.id))
					for (const [index, subscriptionId] of rowSubscription) {
						const id = transactionIds[index]
						if (!id) continue
						if (insertedIds.has(id)) {
							subscriptionsLinked++
							continue
						}
						if (storedById.get(id) === null) {
							yield* sql`
								UPDATE transactions SET subscription_id = ${subscriptionId}, updated_at = ${now}
								WHERE id = ${id} AND user_id = ${userId} AND subscription_id IS NULL
							`
							subscriptionsLinked++
						}
					}

					let delta = 0
					for (const { index } of toInsert) {
						const row = input.rows[index]
						if (row) delta += row.type === "income" ? row.amount : -row.amount
					}
					if (toInsert.length > 0) {
						yield* sql`
							UPDATE accounts
							SET balance = balance + ${delta}, updated_at = ${now}
							WHERE id = ${input.accountId} AND user_id = ${userId}
						`
					}

					return {
						imported: toInsert.length,
						skipped,
						categoriesCreated,
						subscriptionsCreated,
						subscriptionsMatched,
						subscriptionsLinked,
					} satisfies ImportResult
				}),
			)
			.pipe(Effect.mapError(asDatabaseError("importData")))

		if (result.imported > 0 || result.subscriptionsLinked > 0) {
			yield* createActivity({
				userId,
				type: "data.imported",
				entityId: input.accountId,
				entityType: "account",
				description: `Imported ${result.imported} transaction${result.imported === 1 ? "" : "s"}`,
				metadata: { ...result },
			}).pipe(Effect.ignore)
		}

		return result
	})

export const exportTransactions = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT t.date, t.description, t.amount, t.currency, t.type, t.notes,
				c.name AS category_name, a.name AS account_name
			FROM transactions t
			JOIN categories c ON c.id = t.category_id
			JOIN accounts a ON a.id = t.account_id
			WHERE t.user_id = ${userId}
			ORDER BY t.date DESC, t.created_at DESC
		`.pipe(Effect.mapError(asDatabaseError("exportTransactions")))

		return rows.map(
			(row): ExportTransaction => ({
				date: new Date(row.date as string).toISOString(),
				description: String(row.description),
				amount: Number(row.amount),
				currency: String(row.currency),
				category: String(row.category_name),
				type: row.type as ExportTransaction["type"],
				account: String(row.account_name),
				notes: row.notes === null ? null : String(row.notes),
			}),
		)
	})

export const eraseAllData = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		yield* sql
			.withTransaction(
				Effect.gen(function* () {
					yield* sql`DELETE FROM transactions WHERE user_id = ${userId}`
					yield* sql`DELETE FROM subscriptions WHERE user_id = ${userId}`
					yield* sql`DELETE FROM investment_snapshots WHERE user_id = ${userId}`
					yield* sql`DELETE FROM investments WHERE user_id = ${userId}`
					yield* sql`DELETE FROM goals WHERE user_id = ${userId}`
					yield* sql`DELETE FROM notifications WHERE user_id = ${userId}`
					yield* sql`DELETE FROM activities WHERE user_id = ${userId}`
					yield* sql`
						UPDATE user_settings
						SET default_account_id = NULL, base_currency = 'USD', notifications_enabled = true,
							email_notifications = true, dashboard_date_range = 30, updated_at = ${new Date().toISOString()}
						WHERE user_id = ${userId}
					`
					yield* sql`DELETE FROM accounts WHERE user_id = ${userId}`
					yield* sql`DELETE FROM categories WHERE user_id = ${userId}`
				}),
			)
			.pipe(Effect.mapError(asDatabaseError("eraseAllData")))
		return { success: true }
	})
