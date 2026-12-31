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
	readonly accountId: string
	readonly accountName: string
	readonly accountCreated: boolean
	readonly openingBalanceApplied: boolean
	/** Deposit and withdrawal rows matched to an existing row in the funding account and turned into transfers. */
	readonly transfersMatched: number
	/** Deposit and withdrawal rows stored as new transfers because no funding-account row matched. */
	readonly transfersCreated: number
	readonly holdingUpdated: boolean
	readonly balance: number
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
	e instanceof NotFoundError || e instanceof ValidationError ? e : new DatabaseError({ operation, message: String(e) })

const DAY_MS = 24 * 60 * 60 * 1000
/** Funding-account rows may be dated up to this long before the statement row. */
const MATCH_BEFORE_MS = 4 * DAY_MS
/** Funding-account rows may be dated up to this long after the statement row. */
const MATCH_AFTER_MS = DAY_MS

type ImportRowInput = ImportDataInput["rows"][number]

/** The transaction type a row is stored as when it is not a transfer. */
const storedType = (type: ImportRowInput["type"]): "income" | "expense" =>
	type === "income" || type === "deposit" ? "income" : "expense"

const roundMoney = (value: number) => Math.round(value * 100) / 100

export const importData = (userId: UserId, input: ImportDataInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const target = input.account ?? (input.accountId ? ({ _tag: "existing", id: input.accountId } as const) : null)
		if (!target) {
			return yield* Effect.fail(new ValidationError({ field: "account", message: "Choose the account to import into" }))
		}
		if (target._tag === "existing") yield* requireOwned(userId, "accounts", target.id)
		const fundingAccountId = input.fundingAccountId || null
		if (fundingAccountId) {
			yield* requireOwned(userId, "accounts", fundingAccountId)
			if (target._tag === "existing" && target.id === fundingAccountId) {
				return yield* Effect.fail(
					new ValidationError({
						field: "fundingAccountId",
						message: "The funding account must differ from the account you import into",
					}),
				)
			}
		}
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
					const now = new Date().toISOString()

					// Target account: reuse an account with the same name before creating one,
					// so importing the same file again never creates a second account.
					let accountId: string
					let accountCreated = false
					if (target._tag === "existing") {
						accountId = target.id
					} else {
						const sameName = yield* sql`
							SELECT id FROM accounts
							WHERE user_id = ${userId} AND deleted_at IS NULL AND lower(trim(name)) = lower(trim(${target.name}))
							ORDER BY is_archived ASC, created_at ASC
							LIMIT 1
						`
						if (sameName[0]) {
							accountId = String(sameName[0].id)
						} else {
							accountId = crypto.randomUUID()
							yield* sql`
								INSERT INTO accounts (id, user_id, name, type, currency, balance, is_archived, created_at, updated_at)
								VALUES (${accountId}, ${userId}, ${target.name.trim()}, ${target.type}, ${target.currency.toUpperCase()}, 0, false, ${now}, ${now})
							`
							accountCreated = true
						}
					}
					if (fundingAccountId && fundingAccountId === accountId) {
						return yield* Effect.fail(
							new ValidationError({
								field: "fundingAccountId",
								message: "The funding account must differ from the account you import into",
							}),
						)
					}
					const accounts = yield* sql`
						SELECT name, type, currency, balance FROM accounts
						WHERE id = ${accountId} AND user_id = ${userId} AND deleted_at IS NULL
						FOR UPDATE
					`
					const account = accounts[0]
					if (!account) return yield* Effect.fail(new NotFoundError({ resource: "Account", id: accountId }))
					const currency = String(account.currency ?? "KES")
					const accountName = String(account.name)
					const accountType = String(account.type)
					if (fundingAccountId) {
						const funding = yield* sql`
							SELECT id FROM accounts WHERE id = ${fundingAccountId} AND user_id = ${userId} AND deleted_at IS NULL FOR UPDATE
						`
						if (!funding[0]) return yield* Effect.fail(new NotFoundError({ resource: "Account", id: fundingAccountId }))
					}

					// Opening balance applies only to an account that has no transactions yet.
					const countRows = yield* sql`
						SELECT count(*)::int AS count FROM transactions
						WHERE user_id = ${userId} AND deleted_at IS NULL AND (account_id = ${accountId} OR to_account_id = ${accountId})
					`
					const hadTransactions = Number(countRows[0]?.count ?? 0) > 0
					let openingBalanceApplied = false
					let balanceBefore = Number(account.balance)
					if (
						input.openingBalance !== undefined &&
						input.openingBalance !== null &&
						!hadTransactions &&
						roundMoney(balanceBefore) !== roundMoney(input.openingBalance)
					) {
						balanceBefore = input.openingBalance
						yield* sql`
							UPDATE accounts SET balance = ${input.openingBalance}, updated_at = ${now}
							WHERE id = ${accountId} AND user_id = ${userId}
						`
						openingBalanceApplied = true
					}
					const openingForCost = input.openingBalance ?? (hadTransactions ? null : balanceBefore)

					const settings = yield* sql`SELECT base_currency FROM user_settings WHERE user_id = ${userId}`
					const baseCurrency = String(settings[0]?.base_currency ?? currency)
					const rate = yield* convertAmount(1, currency, baseCurrency)

					// Categories: match by name and type, create the missing ones.
					const categoryRows = yield* sql`
						SELECT id, name, type FROM categories WHERE user_id = ${userId} AND deleted_at IS NULL
					`
					const categoryIds = new Map<string, string>()
					for (const row of categoryRows) {
						categoryIds.set(categoryKey(String(row.name), row.type as "expense" | "income"), String(row.id))
					}
					let categoriesCreated = 0
					for (const row of input.rows) {
						const type = storedType(row.type)
						const key = categoryKey(row.category, type)
						if (categoryIds.has(key)) continue
						const id = crypto.randomUUID()
						const name = row.category.trim().slice(0, 255)
						yield* sql`
							INSERT INTO categories (id, user_id, name, icon, color, type, is_default, created_at, updated_at)
							VALUES (
								${id}, ${userId}, ${name},
								${CATEGORY_ICONS[name.toLowerCase()] ?? (type === "income" ? "💰" : "🏷️")},
								${type === "income" ? "#10b981" : "#64748b"},
								${type}, false, ${now}, ${now}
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
						WHERE user_id = ${userId} AND deleted_at IS NULL AND account_id = ${accountId} AND type <> 'transfer'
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

					// Principal movements: with a funding account, deposits and withdrawals
					// are transfers between that account and the target.
					const transferIndexes = new Set<number>()
					const newTransfers: Array<{
						index: number
						id: string
						from: string
						to: string
					}> = []
					let transfersMatched = 0
					let transfersCreated = 0
					let transferDelta = 0
					let fundingDelta = 0
					let principalChange = 0
					if (fundingAccountId) {
						input.rows.forEach((row, index) => {
							if (row.type === "deposit" || row.type === "withdrawal") transferIndexes.add(index)
						})
					}
					if (fundingAccountId && transferIndexes.size > 0) {
						const windowStart = new Date(Math.min(...dates) - MATCH_BEFORE_MS).toISOString()
						const windowEnd = new Date(Math.max(...dates) + MATCH_AFTER_MS).toISOString()
						const transfers = yield* sql`
							SELECT id, date, amount, account_id, to_account_id
							FROM transactions
							WHERE user_id = ${userId} AND deleted_at IS NULL AND type = 'transfer'
								AND (
									(account_id = ${fundingAccountId} AND to_account_id = ${accountId})
									OR (account_id = ${accountId} AND to_account_id = ${fundingAccountId})
								)
								AND date >= ${windowStart} AND date <= ${windowEnd}
							ORDER BY date ASC
						`
						const fundingRows = yield* sql`
							SELECT id, date, amount, description, type
							FROM transactions
							WHERE user_id = ${userId} AND deleted_at IS NULL AND account_id = ${fundingAccountId}
								AND type IN ('income', 'expense')
								AND date >= ${windowStart} AND date <= ${windowEnd}
							ORDER BY date ASC
						`
						const usedTransfers = new Set<string>()
						const usedFunding = new Set<string>()
						const institutionWord = (input.institution ?? accountName)
							.toLowerCase()
							.split(/[^a-z0-9]+/)
							.find(
								(word) =>
									word.length >= 3 && !["money", "market", "fund", "sacco", "limited", "capital"].includes(word),
							)

						const inWindow = (candidate: number, statement: number) =>
							candidate >= statement - MATCH_BEFORE_MS && candidate <= statement + MATCH_AFTER_MS

						const ordered = [...transferIndexes].sort(
							(a, b) => Date.parse(input.rows[a]?.date ?? "") - Date.parse(input.rows[b]?.date ?? ""),
						)
						for (const index of ordered) {
							const row = input.rows[index]
							if (!row) continue
							const statementTime = Date.parse(row.date)
							const deposit = row.type === "deposit"
							const amount = roundMoney(row.amount)

							const duplicate = transfers.find(
								(item) =>
									!usedTransfers.has(String(item.id)) &&
									roundMoney(Number(item.amount)) === amount &&
									(deposit
										? String(item.account_id) === fundingAccountId && String(item.to_account_id) === accountId
										: String(item.account_id) === accountId && String(item.to_account_id) === fundingAccountId) &&
									inWindow(new Date(item.date as string).getTime(), statementTime),
							)
							if (duplicate) {
								usedTransfers.add(String(duplicate.id))
								transactionIds[index] = String(duplicate.id)
								skipped++
								continue
							}

							const wantedType = deposit ? "expense" : "income"
							const candidates = fundingRows
								.filter(
									(item) =>
										!usedFunding.has(String(item.id)) &&
										String(item.type) === wantedType &&
										roundMoney(Number(item.amount)) === amount &&
										inWindow(new Date(item.date as string).getTime(), statementTime) &&
										(!institutionWord || String(item.description).toLowerCase().includes(institutionWord)),
								)
								.sort(
									(a, b) =>
										Math.abs(new Date(a.date as string).getTime() - statementTime) -
										Math.abs(new Date(b.date as string).getTime() - statementTime),
								)
							const candidate = candidates[0]
							if (candidate) {
								usedFunding.add(String(candidate.id))
								const from = deposit ? fundingAccountId : accountId
								const to = deposit ? accountId : fundingAccountId
								yield* sql`
									UPDATE transactions
									SET type = 'transfer', account_id = ${from}, to_account_id = ${to}, updated_at = ${now}
									WHERE id = ${String(candidate.id)} AND user_id = ${userId}
								`
								transactionIds[index] = String(candidate.id)
								transfersMatched++
								transferDelta += deposit ? amount : -amount
								principalChange += deposit ? amount : -amount
								continue
							}

							const id = crypto.randomUUID()
							newTransfers.push({
								index,
								id,
								from: deposit ? fundingAccountId : accountId,
								to: deposit ? accountId : fundingAccountId,
							})
							transactionIds[index] = id
							transfersCreated++
							transferDelta += deposit ? amount : -amount
							fundingDelta += deposit ? -amount : amount
							principalChange += deposit ? amount : -amount
						}
					}

					input.rows.forEach((row, index) => {
						if (transferIndexes.has(index)) return
						const key = rowKey(row.date, row.amount, row.note, storedType(row.type))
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
						SELECT id, name FROM subscriptions WHERE user_id = ${userId} AND deleted_at IS NULL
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
							const categoryId = categoryIds.get(categoryKey(latest.category, storedType(latest.type)))
							if (!categoryId) continue
							id = crypto.randomUUID()
							yield* sql`
								INSERT INTO subscriptions (
									id, user_id, name, account_id, category_id, amount, currency,
									frequency, start_date, next_renewal_date, status, description,
									notify_days_before, auto_renew, created_at, updated_at
								)
								VALUES (
									${id}, ${userId}, ${subscription.name.trim().slice(0, 255)}, ${accountId}, ${categoryId},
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
								category_id: categoryIds.get(categoryKey(row.category, storedType(row.type))) ?? "",
								type: storedType(row.type),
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
							SELECT v.id, ${userId}::uuid, ${accountId}::uuid, v.category_id, v.type::transaction_type,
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

					for (const transfer of newTransfers) {
						const row = input.rows[transfer.index]
						if (!row) continue
						const categoryId = categoryIds.get(categoryKey(row.category, storedType(row.type))) ?? ""
						yield* sql`
							INSERT INTO transactions (
								id, user_id, account_id, category_id, type, amount, currency,
								converted_amount, description, date, to_account_id, created_at, updated_at
							)
							VALUES (
								${transfer.id}, ${userId}, ${transfer.from}, ${categoryId}, 'transfer', ${row.amount}, ${currency},
								${row.amount * rate}, ${row.note}, ${row.date}, ${transfer.to}, ${now}, ${now}
							)
						`
					}

					let delta = transferDelta
					for (const { index } of toInsert) {
						const row = input.rows[index]
						if (row) delta += storedType(row.type) === "income" ? row.amount : -row.amount
					}
					if (delta !== 0) {
						yield* sql`
							UPDATE accounts
							SET balance = balance + ${delta}, updated_at = ${now}
							WHERE id = ${accountId} AND user_id = ${userId}
						`
					}
					if (fundingAccountId && fundingDelta !== 0) {
						yield* sql`
							UPDATE accounts
							SET balance = balance + ${fundingDelta}, updated_at = ${now}
							WHERE id = ${fundingAccountId} AND user_id = ${userId}
						`
					}

					const balanceRows = yield* sql`
						SELECT balance FROM accounts WHERE id = ${accountId} AND user_id = ${userId}
					`
					const balance = roundMoney(Number(balanceRows[0]?.balance ?? 0))

					// Investment holding: one holding per investment account, valued at the account balance.
					let holdingUpdated = false
					if (input.holding && accountType === "investment") {
						// Cost basis is the money put in: principal movements change it, interest and fees do not
						// change it except that fees reduce it, so the gain equals the net return.
						let costChange = principalChange
						for (const { index } of toInsert) {
							const row = input.rows[index]
							if (!row) continue
							if (!fundingAccountId && (row.type === "deposit" || row.type === "withdrawal")) {
								costChange += row.type === "deposit" ? row.amount : -row.amount
							} else if (row.type === "expense" && row.category.trim().toLowerCase() === "fees") {
								costChange -= row.amount
							}
						}
						const existingHolding = yield* sql`
							SELECT id, purchase_price, quantity FROM investments
							WHERE user_id = ${userId} AND deleted_at IS NULL AND account_id = ${accountId}
							ORDER BY created_at ASC
							LIMIT 1
						`
						let investmentId: string
						const changed = toInsert.length > 0 || transfersMatched > 0 || transfersCreated > 0 || openingBalanceApplied
						if (existingHolding[0]) {
							investmentId = String(existingHolding[0].id)
							const previousCost = Number(existingHolding[0].purchase_price) * Number(existingHolding[0].quantity)
							if (changed) {
								const cost = roundMoney(previousCost + costChange)
								yield* sql`
									UPDATE investments
									SET quantity = 1, purchase_price = ${cost}, current_price = ${balance}, updated_at = ${now}
									WHERE id = ${investmentId} AND user_id = ${userId}
								`
								holdingUpdated = true
							}
						} else {
							investmentId = crypto.randomUUID()
							const base = openingForCost ?? 0
							const firstDate = [...input.rows].map((row) => row.date).sort()[0] ?? input.holding.asOf
							yield* sql`
								INSERT INTO investments (
									id, user_id, name, type, symbol, quantity, purchase_price, current_price,
									currency, purchase_date, account_id, notes, created_at, updated_at
								)
								VALUES (
									${investmentId}, ${userId}, ${input.holding.name.trim()}, ${input.holding.type}, NULL, 1,
									${roundMoney(base + costChange)}, ${balance}, ${currency}, ${firstDate}, ${accountId},
									${"Updated from imported statements"}, ${now}, ${now}
								)
							`
							holdingUpdated = true
						}
						if (holdingUpdated) {
							const snapshot = yield* sql`
								SELECT id FROM investment_snapshots
								WHERE investment_id = ${investmentId} AND user_id = ${userId} AND date = ${input.holding.asOf}
								LIMIT 1
							`
							if (snapshot[0]) {
								yield* sql`
									UPDATE investment_snapshots SET price = ${balance}, total_value = ${balance}
									WHERE id = ${String(snapshot[0].id)}
								`
							} else {
								yield* sql`
									INSERT INTO investment_snapshots (id, investment_id, user_id, price, total_value, date, created_at)
									VALUES (${crypto.randomUUID()}, ${investmentId}, ${userId}, ${balance}, ${balance}, ${input.holding.asOf}, ${now})
								`
							}
						}
					}

					return {
						imported: toInsert.length + transfersMatched + transfersCreated,
						skipped,
						categoriesCreated,
						subscriptionsCreated,
						subscriptionsMatched,
						subscriptionsLinked,
						accountId,
						accountName,
						accountCreated,
						openingBalanceApplied,
						transfersMatched,
						transfersCreated,
						holdingUpdated,
						balance,
					} satisfies ImportResult
				}),
			)
			.pipe(Effect.mapError(asDatabaseError("importData")))

		if (result.imported > 0 || result.subscriptionsLinked > 0 || result.accountCreated || result.holdingUpdated) {
			yield* createActivity({
				userId,
				type: "data.imported",
				entityId: result.accountId,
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
			WHERE t.user_id = ${userId} AND t.deleted_at IS NULL
			ORDER BY t.date DESC, t.created_at DESC
		`.pipe(Effect.mapError(asDatabaseError("exportTransactions")))

		return rows.map((row): ExportTransaction => ({
			date: new Date(row.date as string).toISOString(),
			description: String(row.description),
			amount: Number(row.amount),
			currency: String(row.currency),
			category: String(row.category_name),
			type: row.type as ExportTransaction["type"],
			account: String(row.account_name),
			notes: row.notes === null ? null : String(row.notes),
		}))
	})

export const eraseAllData = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		yield* sql
			.withTransaction(
				Effect.gen(function* () {
					yield* sql`DELETE FROM quick_add_templates WHERE user_id = ${userId}`
					yield* sql`DELETE FROM budgets WHERE user_id = ${userId}`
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
