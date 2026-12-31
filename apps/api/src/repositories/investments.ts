/**
 * Investments Repository
 * 
 * CRUD operations for user investments with tenant scoping.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, InvestmentId, AccountId, Investment, InvestmentSnapshot } from "@plutus/db/schema"
import { NotFoundError, DatabaseError } from "../lib/errors.js"
import { createActivity } from "../lib/activity.js"
import type { CreateInvestmentInput, UpdateInvestmentInput } from "../lib/schemas.js"
import { requireOwned, updateRecord } from "../lib/ownership.js"

const mapRow = (row: object): Investment => {
	const r = row as Record<string, unknown>
	return {
		id: r.id as InvestmentId,
		userId: r.user_id as UserId,
		name: r.name as string,
		type: r.type as Investment["type"],
		symbol: r.symbol as string | null,
		quantity: Number(r.quantity),
		purchasePrice: Number(r.purchase_price),
		currentPrice: Number(r.current_price),
		currency: r.currency as string,
		purchaseDate: new Date(r.purchase_date as string),
		accountId: r.account_id as AccountId | null,
		notes: r.notes as string | null,
		createdAt: new Date(r.created_at as string),
		updatedAt: new Date(r.updated_at as string),
	}
}

const mapSnapshotRow = (row: object): InvestmentSnapshot => {
	const r = row as Record<string, unknown>
	return {
		id: r.id as string,
		investmentId: r.investment_id as InvestmentId,
		userId: r.user_id as UserId,
		price: Number(r.price),
		totalValue: Number(r.total_value),
		date: new Date(r.date as string),
		createdAt: new Date(r.created_at as string),
	}
}

export const listInvestments = (userId: UserId, limit = 100, offset = 0) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM investments
			WHERE user_id = ${userId} AND deleted_at IS NULL
			ORDER BY current_price * quantity DESC
			LIMIT ${limit} OFFSET ${offset}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listInvestments", message: String(e) })))

		return rows.map(mapRow)
	})

export const getInvestment = (userId: UserId, investmentId: InvestmentId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM investments
			WHERE id = ${investmentId} AND user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getInvestment", message: String(e) })))

		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Investment", id: investmentId }))
		}

		return mapRow(rows[0])
	})

export const createInvestment = (userId: UserId, input: CreateInvestmentInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const id = crypto.randomUUID() as InvestmentId
		const now = new Date().toISOString()
		yield* requireOwned(userId, "accounts", input.accountId)

		const rows = yield* sql`
			INSERT INTO investments (
				id, user_id, name, type, symbol, quantity, purchase_price, current_price,
				currency, purchase_date, account_id, notes, created_at, updated_at
			)
			VALUES (
				${id}, ${userId}, ${input.name}, ${input.type}, ${input.symbol ?? null}, ${input.quantity}, ${input.purchasePrice}, ${input.currentPrice},
				${input.currency}, ${input.purchaseDate}, ${input.accountId ?? null}, ${input.notes ?? null}, ${now}, ${now}
			)
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "createInvestment", message: String(e) })))

		yield* createActivity({
			userId,
			type: "investment.created",
			entityId: id,
			entityType: "investment",
			description: `Added investment "${input.name}" (${input.quantity} @ ${input.currency} ${input.purchasePrice.toFixed(2)})`,
			metadata: { type: input.type, symbol: input.symbol, quantity: input.quantity },
		})

		return mapRow(rows[0])
	})

export const updateInvestment = (userId: UserId, investmentId: InvestmentId, input: UpdateInvestmentInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getInvestment(userId, investmentId)

		yield* requireOwned(userId, "accounts", input.accountId)

		const changes = updateRecord(input, {
			name: "name",
			type: "type",
			symbol: "symbol",
			quantity: "quantity",
			purchasePrice: "purchase_price",
			currentPrice: "current_price",
			currency: "currency",
			accountId: "account_id",
			notes: "notes",
		})

		if (Object.keys(changes).length === 0) {
			return existing
		}

		changes.updated_at = new Date().toISOString()

		const rows = yield* sql`
			UPDATE investments
			SET ${sql.update(changes)}
			WHERE id = ${investmentId} AND user_id = ${userId} AND deleted_at IS NULL
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateInvestment", message: String(e) })))

		yield* createActivity({
			userId,
			type: "investment.updated",
			entityId: investmentId,
			entityType: "investment",
			description: `Updated investment "${input.name ?? existing.name}"`,
		})

		return mapRow(rows[0])
	})

export const deleteInvestment = (userId: UserId, investmentId: InvestmentId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getInvestment(userId, investmentId)

		yield* sql`
			UPDATE investments
			SET deleted_at = NOW(), updated_at = NOW()
			WHERE id = ${investmentId} AND user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "deleteInvestment", message: String(e) })))

		yield* createActivity({
			userId,
			type: "investment.deleted",
			entityId: investmentId,
			entityType: "investment",
			description: `Deleted investment "${existing.name}"`,
		})

		return { success: true }
	})

export const restoreInvestment = (userId: UserId, investmentId: InvestmentId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			UPDATE investments
			SET deleted_at = NULL, updated_at = NOW()
			WHERE id = ${investmentId} AND user_id = ${userId}
			RETURNING id
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "restoreInvestment", message: String(e) })))
		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Investment", id: investmentId }))
		}
		return { success: true }
	})

export const getInvestmentsSummary = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT 
				type,
				COUNT(*) as count,
				SUM(quantity * current_price) as current_value,
				SUM(quantity * purchase_price) as cost_basis
			FROM investments
			WHERE user_id = ${userId} AND deleted_at IS NULL
			GROUP BY type
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getInvestmentsSummary", message: String(e) })))

		const totalRow = yield* sql`
			SELECT 
				SUM(quantity * current_price) as total_value,
				SUM(quantity * purchase_price) as total_cost,
				COUNT(*) as count
			FROM investments
			WHERE user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getInvestmentsSummary", message: String(e) })))

		const totalValue = Number(totalRow[0]?.total_value ?? 0)
		const totalCost = Number(totalRow[0]?.total_cost ?? 0)

		return {
			byType: rows.map((r) => ({
				type: r.type as string,
				count: Number(r.count),
				currentValue: Number(r.current_value),
				costBasis: Number(r.cost_basis),
				gainLoss: Number(r.current_value) - Number(r.cost_basis),
				percentage: totalValue > 0 ? (Number(r.current_value) / totalValue) * 100 : 0,
			})),
			total: {
				currentValue: totalValue,
				costBasis: totalCost,
				gainLoss: totalValue - totalCost,
				gainLossPercent: totalCost > 0 ? ((totalValue - totalCost) / totalCost) * 100 : 0,
				count: Number(totalRow[0]?.count ?? 0),
			},
		}
	})

export const getInvestmentSnapshots = (userId: UserId, investmentId: InvestmentId, limit = 365) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM investment_snapshots
			WHERE investment_id = ${investmentId} AND user_id = ${userId}
			ORDER BY date DESC
			LIMIT ${limit}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getInvestmentSnapshots", message: String(e) })))

		return rows.map(mapSnapshotRow)
	})

export const createInvestmentSnapshot = (userId: UserId, investmentId: InvestmentId, price: number, quantity: number) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const id = crypto.randomUUID()
		const now = new Date().toISOString()
		const totalValue = price * quantity

		yield* sql`
			INSERT INTO investment_snapshots (id, investment_id, user_id, price, total_value, date, created_at)
			VALUES (${id}, ${investmentId}, ${userId}, ${price}, ${totalValue}, ${now}, ${now})
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "createInvestmentSnapshot", message: String(e) })))

		return { id, totalValue }
	})

export const getPortfolioHistory = (userId: UserId, days = 30) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const startDate = new Date()
		startDate.setDate(startDate.getDate() - days)

		const rows = yield* sql`
			SELECT 
				DATE(date) as snapshot_date,
				SUM(total_value) as total_value
			FROM investment_snapshots
			WHERE user_id = ${userId} AND date >= ${startDate.toISOString()}
				AND investment_id IN (SELECT id FROM investments WHERE user_id = ${userId} AND deleted_at IS NULL)
			GROUP BY DATE(date)
			ORDER BY snapshot_date ASC
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getPortfolioHistory", message: String(e) })))

		return rows.map((r) => ({
			date: new Date(r.snapshot_date as string),
			value: Number(r.total_value),
		}))
	})
