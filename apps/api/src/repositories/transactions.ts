/**
 * Transactions Repository
 *
 * CRUD operations for user transactions with tenant scoping.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, TransactionId, AccountId, CategoryId, SubscriptionId, Transaction } from "@plutus/db/schema"
import { NotFoundError, DatabaseError, ValidationError } from "../lib/errors.js"
import { createActivity } from "../lib/activity.js"
import type { CreateTransactionInput, UpdateTransactionInput, TransactionFilters } from "../lib/schemas.js"
import { requireOwned, updateRecord } from "../lib/ownership.js"
import { convertAmount } from "./exchange-rates.js"

const mapRow = (row: object): Transaction & { categoryName?: string } => {
	const r = row as Record<string, unknown>
	return {
		id: r.id as TransactionId,
		userId: r.user_id as UserId,
		accountId: r.account_id as AccountId,
		categoryId: r.category_id as CategoryId,
		type: r.type as Transaction["type"],
		amount: Number(r.amount),
		currency: r.currency as string,
		convertedAmount: Number(r.converted_amount),
		description: r.description as string,
		date: new Date(r.date as string),
		subscriptionId: r.subscription_id as SubscriptionId | null,
		toAccountId: r.to_account_id as AccountId | null,
		notes: r.notes as string | null,
		createdAt: new Date(r.created_at as string),
		updatedAt: new Date(r.updated_at as string),
		...(r.category_name ? { categoryName: String(r.category_name) } : {}),
	}
}

interface BalanceEffect {
	readonly accountId: string
	readonly type: Transaction["type"]
	readonly amount: number
	readonly currency: string
	readonly toAccountId: string | null
	readonly direction: 1 | -1
}

const sourceSign = (type: Transaction["type"]): number => (type === "income" ? 1 : -1)

/** Applies a transaction's effect on account balances, or reverses it. */
export const applyBalanceEffects = (userId: UserId, effect: BalanceEffect) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const now = new Date().toISOString()

		const adjust = (accountId: string, signedAmount: number) =>
			Effect.gen(function* () {
				const accounts = yield* sql`
					SELECT currency FROM accounts WHERE id = ${accountId} AND user_id = ${userId}
				`
				const account = accounts[0]
				if (!account) {
					return yield* Effect.fail(new NotFoundError({ resource: "Account", id: accountId }))
				}
				const converted = yield* convertAmount(
					Math.abs(signedAmount),
					effect.currency,
					String(account.currency),
				)
				const delta = Math.sign(signedAmount) * converted * effect.direction
				yield* sql`
					UPDATE accounts
					SET balance = balance + ${delta}, updated_at = ${now}
					WHERE id = ${accountId} AND user_id = ${userId}
				`
			})

		yield* adjust(effect.accountId, sourceSign(effect.type) * effect.amount)
		if (effect.type === "transfer" && effect.toAccountId) {
			yield* adjust(effect.toAccountId, effect.amount)
		}
	}).pipe(
		Effect.mapError((e) =>
			e instanceof NotFoundError
				? e
				: new DatabaseError({ operation: "applyBalanceEffects", message: String(e) }),
		),
	)

const checkReferences = (
	userId: UserId,
	refs: {
		readonly accountId?: string
		readonly categoryId?: string
		readonly toAccountId?: string | null
		readonly subscriptionId?: string | null
	},
) =>
	Effect.gen(function* () {
		yield* requireOwned(userId, "accounts", refs.accountId)
		yield* requireOwned(userId, "categories", refs.categoryId)
		yield* requireOwned(userId, "accounts", refs.toAccountId)
		yield* requireOwned(userId, "subscriptions", refs.subscriptionId)
	})

const checkTransfer = (type: Transaction["type"], accountId: string, toAccountId: string | null) =>
	type === "transfer" && (!toAccountId || toAccountId === accountId)
		? Effect.fail(
				new ValidationError({
					field: "toAccountId",
					message: "A transfer needs a destination account that differs from the source account",
				}),
			)
		: Effect.void

export const listTransactions = (
	userId: UserId,
	filters: TransactionFilters = {},
	limit = 50,
	offset = 0,
) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const params: unknown[] = [userId]
		const whereClauses: string[] = ["transactions.user_id = $1", "transactions.deleted_at IS NULL"]
		const bind = (clause: string, value: unknown) => {
			params.push(value)
			whereClauses.push(clause.replace("?", `$${params.length}`))
		}

		if (filters.accountId) bind("transactions.account_id = ?", filters.accountId)
		if (filters.categoryId) bind("transactions.category_id = ?", filters.categoryId)
		if (filters.type) bind("transactions.type = ?", filters.type)
		if (filters.startDate) bind("transactions.date >= ?", filters.startDate)
		if (filters.endDate) bind("transactions.date <= ?", filters.endDate)
		if (filters.minAmount !== undefined) bind("transactions.amount >= ?", filters.minAmount)
		if (filters.maxAmount !== undefined) bind("transactions.amount <= ?", filters.maxAmount)
		if (filters.search) {
			const escaped = filters.search.replace(/[\\%_]/g, (match) => `\\${match}`)
			bind("transactions.description ILIKE ?", `%${escaped}%`)
		}

		const whereClause = whereClauses.join(" AND ")
		const safeLimit = Math.max(1, Math.min(500, Math.trunc(Number(limit)) || 50))
		const safeOffset = Math.max(0, Math.trunc(Number(offset)) || 0)

		const rows = yield* sql
			.unsafe(
				`
			SELECT transactions.*, categories.name AS category_name
			FROM transactions
			LEFT JOIN categories ON categories.id = transactions.category_id AND categories.user_id = transactions.user_id
			WHERE ${whereClause}
			ORDER BY transactions.date DESC, transactions.created_at DESC
			LIMIT $${params.length + 1} OFFSET $${params.length + 2}
		`,
				[...params, safeLimit, safeOffset],
			)
			.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listTransactions", message: String(e) })))

		const countRows = yield* sql
			.unsafe(
				`
			SELECT COUNT(*) as total FROM transactions
			WHERE ${whereClause.replaceAll("transactions.", "")}
		`,
				params,
			)
			.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listTransactions", message: String(e) })))

		const countRow = countRows[0] as Record<string, unknown>
		return {
			transactions: rows.map((r) => mapRow(r)),
			total: Number(countRow.total),
			limit: safeLimit,
			offset: safeOffset,
		}
	})

export const getTransaction = (userId: UserId, transactionId: TransactionId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM transactions
			WHERE id = ${transactionId} AND user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getTransaction", message: String(e) })))

		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Transaction", id: transactionId }))
		}

		return mapRow(rows[0])
	})

export const createTransaction = (userId: UserId, input: CreateTransactionInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const id = crypto.randomUUID() as TransactionId
		const now = new Date().toISOString()

		yield* checkReferences(userId, input)
		const toAccountId = input.type === "transfer" ? (input.toAccountId ?? null) : null
		yield* checkTransfer(input.type, input.accountId, toAccountId)

		const rows = yield* sql.withTransaction(
			Effect.gen(function* () {
				const inserted = yield* sql`
					INSERT INTO transactions (
						id, user_id, account_id, category_id, type, amount, currency,
						converted_amount, description, date, subscription_id, to_account_id, notes, created_at, updated_at
					)
					VALUES (
						${id}, ${userId}, ${input.accountId}, ${input.categoryId}, ${input.type}, ${input.amount}, ${input.currency},
						${input.convertedAmount}, ${input.description}, ${input.date}, ${input.subscriptionId ?? null}, ${toAccountId}, ${input.notes ?? null}, ${now}, ${now}
					)
					RETURNING *
				`
				yield* applyBalanceEffects(userId, {
					accountId: input.accountId,
					type: input.type,
					amount: input.amount,
					currency: input.currency,
					toAccountId,
					direction: 1,
				})
				return inserted
			}),
		).pipe(
			Effect.mapError((e) =>
				e instanceof NotFoundError
					? e
					: new DatabaseError({ operation: "createTransaction", message: String(e) }),
			),
		)

		yield* createActivity({
			userId,
			type: "transaction.created",
			entityId: id,
			entityType: "transaction",
			description: `${input.type === "income" ? "Received" : "Spent"} ${input.currency} ${input.amount.toFixed(2)} - ${input.description}`,
			metadata: { type: input.type, amount: input.amount, currency: input.currency },
		})

		return mapRow(rows[0])
	})

export const updateTransaction = (userId: UserId, transactionId: TransactionId, input: UpdateTransactionInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getTransaction(userId, transactionId)

		yield* checkReferences(userId, {
			accountId: input.accountId,
			categoryId: input.categoryId,
			toAccountId: input.toAccountId,
		})

		const changes = updateRecord(input, {
			accountId: "account_id",
			categoryId: "category_id",
			type: "type",
			amount: "amount",
			currency: "currency",
			convertedAmount: "converted_amount",
			description: "description",
			date: "date",
			notes: "notes",
			toAccountId: "to_account_id",
		})

		if (Object.keys(changes).length === 0) {
			return existing
		}

		const nextType = input.type ?? existing.type
		const nextAccountId = input.accountId ?? existing.accountId
		const nextToAccountId =
			nextType === "transfer"
				? input.toAccountId !== undefined
					? input.toAccountId
					: existing.toAccountId
				: null
		yield* checkTransfer(nextType, nextAccountId, nextToAccountId)

		changes.to_account_id = nextToAccountId
		changes.updated_at = new Date().toISOString()

		const nextAmount = input.amount ?? existing.amount
		const nextCurrency = input.currency ?? existing.currency

		if (
			input.convertedAmount === undefined &&
			(nextAmount !== existing.amount || nextCurrency !== existing.currency)
		) {
			const settings = yield* sql`
				SELECT base_currency FROM user_settings WHERE user_id = ${userId}
			`
			const base = settings[0]?.base_currency ? String(settings[0].base_currency) : nextCurrency
			changes.converted_amount = yield* convertAmount(nextAmount, nextCurrency, base).pipe(
				Effect.catch(() =>
					Effect.succeed(
						existing.amount !== 0 ? (existing.convertedAmount / existing.amount) * nextAmount : nextAmount,
					),
				),
			)
		}

		const rows = yield* sql.withTransaction(
			Effect.gen(function* () {
				const updated = yield* sql`
					UPDATE transactions
					SET ${sql.update(changes)}
					WHERE id = ${transactionId} AND user_id = ${userId} AND deleted_at IS NULL
					RETURNING *
				`
				yield* applyBalanceEffects(userId, {
					accountId: existing.accountId,
					type: existing.type,
					amount: existing.amount,
					currency: existing.currency,
					toAccountId: existing.toAccountId,
					direction: -1,
				})
				yield* applyBalanceEffects(userId, {
					accountId: nextAccountId,
					type: nextType,
					amount: nextAmount,
					currency: nextCurrency,
					toAccountId: nextToAccountId,
					direction: 1,
				})
				return updated
			}),
		).pipe(
			Effect.mapError((e) =>
				e instanceof NotFoundError || e instanceof ValidationError
					? e
					: new DatabaseError({ operation: "updateTransaction", message: String(e) }),
			),
		)

		yield* createActivity({
			userId,
			type: "transaction.updated",
			entityId: transactionId,
			entityType: "transaction",
			description: `Updated transaction "${input.description ?? existing.description}"`,
		})

		return mapRow(rows[0])
	})

export const deleteTransaction = (userId: UserId, transactionId: TransactionId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getTransaction(userId, transactionId)

		yield* sql.withTransaction(
			Effect.gen(function* () {
				yield* sql`
					UPDATE transactions
					SET deleted_at = NOW(), updated_at = NOW()
					WHERE id = ${transactionId} AND user_id = ${userId} AND deleted_at IS NULL
				`
				yield* applyBalanceEffects(userId, {
					accountId: existing.accountId,
					type: existing.type,
					amount: existing.amount,
					currency: existing.currency,
					toAccountId: existing.toAccountId,
					direction: -1,
				})
			}),
		).pipe(
			Effect.mapError((e) =>
				e instanceof NotFoundError
					? e
					: new DatabaseError({ operation: "deleteTransaction", message: String(e) }),
			),
		)

		yield* createActivity({
			userId,
			type: "transaction.deleted",
			entityId: transactionId,
			entityType: "transaction",
			description: `Deleted transaction "${existing.description}"`,
		})

		return { success: true }
	})

export const restoreTransaction = (userId: UserId, transactionId: TransactionId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM transactions
			WHERE id = ${transactionId} AND user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "restoreTransaction", message: String(e) })))

		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Transaction", id: transactionId }))
		}
		const existing = mapRow(rows[0])
		if (!rows[0] || (rows[0] as { deleted_at?: unknown }).deleted_at == null) {
			return { success: true }
		}

		const liveAccounts = yield* sql`
			SELECT id FROM accounts
			WHERE user_id = ${userId} AND deleted_at IS NULL
				AND id IN (${existing.accountId}, ${existing.toAccountId ?? existing.accountId})
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "restoreTransaction", message: String(e) })))
		const needed = existing.toAccountId && existing.toAccountId !== existing.accountId ? 2 : 1
		if (liveAccounts.length < needed) {
			return yield* Effect.fail(new NotFoundError({ resource: "Account", id: existing.accountId }))
		}

		yield* sql.withTransaction(
			Effect.gen(function* () {
				const restored = yield* sql`
					UPDATE transactions
					SET deleted_at = NULL, updated_at = NOW()
					WHERE id = ${transactionId} AND user_id = ${userId} AND deleted_at IS NOT NULL
					RETURNING id
				`
				if (restored.length === 0) return
				yield* applyBalanceEffects(userId, {
					accountId: existing.accountId,
					type: existing.type,
					amount: existing.amount,
					currency: existing.currency,
					toAccountId: existing.toAccountId,
					direction: 1,
				})
			}),
		).pipe(
			Effect.mapError((e) =>
				e instanceof NotFoundError
					? e
					: new DatabaseError({ operation: "restoreTransaction", message: String(e) }),
			),
		)

		return { success: true }
	})

export const getTransactionsSummary = (userId: UserId, startDate: string, endDate: string) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT
				type,
				SUM(converted_amount) as total,
				COUNT(*) as count
			FROM transactions
			WHERE user_id = ${userId} AND deleted_at IS NULL AND date >= ${startDate} AND date <= ${endDate}
			GROUP BY type
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getTransactionsSummary", message: String(e) })))

		const result = { income: 0, expense: 0, transfer: 0, incomeCount: 0, expenseCount: 0, transferCount: 0 }
		for (const row of rows) {
			const type = row.type as string
			const total = Number(row.total)
			const count = Number(row.count)
			if (type === "income") {
				result.income = total
				result.incomeCount = count
			} else if (type === "expense") {
				result.expense = total
				result.expenseCount = count
			} else if (type === "transfer") {
				result.transfer = total
				result.transferCount = count
			}
		}

		return result
	})

export const getSpendingByCategory = (userId: UserId, startDate: string, endDate: string) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT
				t.category_id,
				c.name as category_name,
				c.color as category_color,
				SUM(t.converted_amount) as total,
				COUNT(*) as count
			FROM transactions t
			JOIN categories c ON t.category_id = c.id AND c.user_id = t.user_id
			WHERE t.user_id = ${userId}
				AND t.deleted_at IS NULL
				AND t.type = 'expense'
				AND t.date >= ${startDate}
				AND t.date <= ${endDate}
			GROUP BY t.category_id, c.name, c.color
			ORDER BY total DESC
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getSpendingByCategory", message: String(e) })))

		const totalSpending = rows.reduce((sum, r) => sum + Number(r.total), 0)

		return rows.map((r) => ({
			categoryId: r.category_id as string,
			categoryName: r.category_name as string,
			categoryColor: r.category_color as string,
			amount: Number(r.total),
			percentage: totalSpending > 0 ? (Number(r.total) / totalSpending) * 100 : 0,
			transactionCount: Number(r.count),
		}))
	})

export const getCashflow = (
	userId: UserId,
	startDate: string,
	endDate: string,
	groupBy: "day" | "week" | "month" = "month",
) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const dateFormat = groupBy === "day" ? "YYYY-MM-DD" : groupBy === "week" ? "IYYY-IW" : "YYYY-MM"

		const rows = yield* sql`
			SELECT
				TO_CHAR(date, ${dateFormat}) as period,
				SUM(CASE WHEN type = 'income' THEN converted_amount ELSE 0 END) as income,
				SUM(CASE WHEN type = 'expense' THEN converted_amount ELSE 0 END) as expenses
			FROM transactions
			WHERE user_id = ${userId} AND deleted_at IS NULL AND date >= ${startDate} AND date <= ${endDate}
			GROUP BY period
			ORDER BY period ASC
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getCashflow", message: String(e) })))

		return rows.map((row) => {
			const r = row as Record<string, unknown>
			return {
				period: r.period as string,
				income: Number(r.income),
				expenses: Number(r.expenses),
				net: Number(r.income) - Number(r.expenses),
			}
		})
	})
