/**
 * Transactions Repository
 * 
 * CRUD operations for user transactions with tenant scoping.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, TransactionId, AccountId, CategoryId, SubscriptionId, Transaction } from "@plutus/db/schema"
import { NotFoundError, DatabaseError } from "../lib/errors.js"
import { createActivity } from "../lib/activity.js"
import type { CreateTransactionInput, UpdateTransactionInput, TransactionFilters } from "../lib/schemas.js"
import { updateAccountBalance } from "./accounts.js"

const mapRow = (row: object): Transaction => {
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
	}
}

export const listTransactions = (
	userId: UserId,
	filters: TransactionFilters = {},
	limit = 50,
	offset = 0,
) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const whereClauses: string[] = [`user_id = '${userId}'`]

		if (filters.accountId) whereClauses.push(`account_id = '${filters.accountId}'`)
		if (filters.categoryId) whereClauses.push(`category_id = '${filters.categoryId}'`)
		if (filters.type) whereClauses.push(`type = '${filters.type}'`)
		if (filters.startDate) whereClauses.push(`date >= '${filters.startDate}'`)
		if (filters.endDate) whereClauses.push(`date <= '${filters.endDate}'`)
		if (filters.minAmount) whereClauses.push(`amount >= ${filters.minAmount}`)
		if (filters.maxAmount) whereClauses.push(`amount <= ${filters.maxAmount}`)
		if (filters.search) whereClauses.push(`description ILIKE '%${filters.search.replace(/'/g, "''")}%'`)

		const whereClause = whereClauses.join(" AND ")

		const rows = yield* sql.unsafe(`
			SELECT * FROM transactions
			WHERE ${whereClause}
			ORDER BY date DESC, created_at DESC
			LIMIT ${limit} OFFSET ${offset}
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "listTransactions", message: String(e) })))

		const countRows = yield* sql.unsafe(`
			SELECT COUNT(*) as total FROM transactions
			WHERE ${whereClause}
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "listTransactions", message: String(e) })))

		const countRow = countRows[0] as Record<string, unknown>
		return {
			transactions: rows.map((r) => mapRow(r)),
			total: Number(countRow.total),
			limit,
			offset,
		}
	})

export const getTransaction = (userId: UserId, transactionId: TransactionId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM transactions
			WHERE id = ${transactionId} AND user_id = ${userId}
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

		const rows = yield* sql`
			INSERT INTO transactions (
				id, user_id, account_id, category_id, type, amount, currency, 
				converted_amount, description, date, subscription_id, to_account_id, notes, created_at, updated_at
			)
			VALUES (
				${id}, ${userId}, ${input.accountId}, ${input.categoryId}, ${input.type}, ${input.amount}, ${input.currency},
				${input.convertedAmount}, ${input.description}, ${input.date}, ${input.subscriptionId}, ${input.toAccountId}, ${input.notes}, ${now}, ${now}
			)
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "createTransaction", message: String(e) })))

		const balanceDelta = input.type === "income" ? input.amount : -input.amount
		yield* updateAccountBalance(userId, input.accountId as AccountId, balanceDelta)

		if (input.type === "transfer" && input.toAccountId) {
			yield* updateAccountBalance(userId, input.toAccountId as AccountId, input.amount)
		}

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

		const setClauses: string[] = []
		if (input.accountId !== undefined) setClauses.push(`account_id = '${input.accountId}'`)
		if (input.categoryId !== undefined) setClauses.push(`category_id = '${input.categoryId}'`)
		if (input.type !== undefined) setClauses.push(`type = '${input.type}'`)
		if (input.amount !== undefined) setClauses.push(`amount = ${input.amount}`)
		if (input.currency !== undefined) setClauses.push(`currency = '${input.currency}'`)
		if (input.convertedAmount !== undefined) setClauses.push(`converted_amount = ${input.convertedAmount}`)
		if (input.description !== undefined) setClauses.push(`description = '${input.description.replace(/'/g, "''")}'`)
		if (input.date !== undefined) setClauses.push(`date = '${input.date}'`)
		if (input.notes !== undefined) setClauses.push(`notes = ${input.notes === null ? "NULL" : `'${input.notes.replace(/'/g, "''")}'`}`)

		if (setClauses.length === 0) {
			return existing
		}

		setClauses.push(`updated_at = '${new Date().toISOString()}'`)

		const rows = yield* sql.unsafe(`
			UPDATE transactions
			SET ${setClauses.join(", ")}
			WHERE id = '${transactionId}' AND user_id = '${userId}'
			RETURNING *
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateTransaction", message: String(e) })))

		if (input.amount !== undefined && input.amount !== existing.amount) {
			const oldDelta = existing.type === "income" ? existing.amount : -existing.amount
			const newType = input.type ?? existing.type
			const newDelta = newType === "income" ? input.amount : -input.amount
			const accountId = (input.accountId ?? existing.accountId) as AccountId
			yield* updateAccountBalance(userId, accountId, newDelta - oldDelta)
		}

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

		yield* sql`
			DELETE FROM transactions
			WHERE id = ${transactionId} AND user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "deleteTransaction", message: String(e) })))

		const balanceDelta = existing.type === "income" ? -existing.amount : existing.amount
		yield* updateAccountBalance(userId, existing.accountId, balanceDelta)

		if (existing.type === "transfer" && existing.toAccountId) {
			yield* updateAccountBalance(userId, existing.toAccountId, -existing.amount)
		}

		yield* createActivity({
			userId,
			type: "transaction.deleted",
			entityId: transactionId,
			entityType: "transaction",
			description: `Deleted transaction "${existing.description}"`,
		})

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
			WHERE user_id = ${userId} AND date >= ${startDate} AND date <= ${endDate}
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
			JOIN categories c ON t.category_id = c.id
			WHERE t.user_id = ${userId} 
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

export const getCashflow = (userId: UserId, startDate: string, endDate: string, groupBy: "day" | "week" | "month" = "month") =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const dateFormat = groupBy === "day" ? "YYYY-MM-DD" : groupBy === "week" ? "IYYY-IW" : "YYYY-MM"

		const rows = yield* sql.unsafe(`
			SELECT 
				TO_CHAR(date, '${dateFormat}') as period,
				SUM(CASE WHEN type = 'income' THEN converted_amount ELSE 0 END) as income,
				SUM(CASE WHEN type = 'expense' THEN converted_amount ELSE 0 END) as expenses
			FROM transactions
			WHERE user_id = '${userId}' AND date >= '${startDate}' AND date <= '${endDate}'
			GROUP BY TO_CHAR(date, '${dateFormat}')
			ORDER BY period ASC
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "getCashflow", message: String(e) })))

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
