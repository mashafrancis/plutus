/**
 * Accounts Repository
 * 
 * CRUD operations for user accounts with tenant scoping.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, AccountId, Account } from "@plutus/db/schema"
import { NotFoundError, DatabaseError } from "../lib/errors.js"
import { createActivity } from "../lib/activity.js"
import type { CreateAccountInput, UpdateAccountInput } from "../lib/schemas.js"

const mapRow = (row: object): Account => {
	const r = row as Record<string, unknown>
	return {
		id: r.id as AccountId,
		userId: r.user_id as UserId,
		name: r.name as string,
		type: r.type as Account["type"],
		currency: r.currency as string,
		balance: Number(r.balance),
		isArchived: r.is_archived as boolean,
		icon: r.icon as string | null,
		color: r.color as string | null,
		createdAt: new Date(r.created_at as string),
		updatedAt: new Date(r.updated_at as string),
	}
}

export const listAccounts = (userId: UserId, includeArchived = false, limit = 100, offset = 0) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = includeArchived
			? yield* sql`
					SELECT * FROM accounts
					WHERE user_id = ${userId}
					ORDER BY is_archived ASC, name ASC
					LIMIT ${limit} OFFSET ${offset}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listAccounts", message: String(e) })))
			: yield* sql`
					SELECT * FROM accounts
					WHERE user_id = ${userId} AND is_archived = false
					ORDER BY name ASC
					LIMIT ${limit} OFFSET ${offset}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listAccounts", message: String(e) })))

		return rows.map(mapRow)
	})

export const getAccount = (userId: UserId, accountId: AccountId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM accounts
			WHERE id = ${accountId} AND user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getAccount", message: String(e) })))

		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Account", id: accountId }))
		}

		return mapRow(rows[0])
	})

export const createAccount = (userId: UserId, input: CreateAccountInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const id = crypto.randomUUID() as AccountId
		const now = new Date().toISOString()

		const rows = yield* sql`
			INSERT INTO accounts (id, user_id, name, type, currency, balance, is_archived, icon, color, created_at, updated_at)
			VALUES (${id}, ${userId}, ${input.name}, ${input.type}, ${input.currency}, ${input.balance ?? 0}, false, ${input.icon}, ${input.color}, ${now}, ${now})
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "createAccount", message: String(e) })))

		yield* createActivity({
			userId,
			type: "account.created",
			entityId: id,
			entityType: "account",
			description: `Created account "${input.name}"`,
			metadata: { type: input.type, currency: input.currency, balance: input.balance ?? 0 },
		})

		return mapRow(rows[0])
	})

export const updateAccount = (userId: UserId, accountId: AccountId, input: UpdateAccountInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getAccount(userId, accountId)

		const setClauses: string[] = []
		const wasArchived = existing.isArchived
		const willBeArchived = input.isArchived

		if (input.name !== undefined) setClauses.push(`name = '${input.name}'`)
		if (input.type !== undefined) setClauses.push(`type = '${input.type}'`)
		if (input.currency !== undefined) setClauses.push(`currency = '${input.currency}'`)
		if (input.balance !== undefined) setClauses.push(`balance = ${input.balance}`)
		if (input.icon !== undefined) setClauses.push(`icon = ${input.icon === null ? "NULL" : `'${input.icon}'`}`)
		if (input.color !== undefined) setClauses.push(`color = ${input.color === null ? "NULL" : `'${input.color}'`}`)
		if (input.isArchived !== undefined) setClauses.push(`is_archived = ${input.isArchived}`)

		if (setClauses.length === 0) {
			return existing
		}

		setClauses.push(`updated_at = '${new Date().toISOString()}'`)

		const rows = yield* sql.unsafe(`
			UPDATE accounts
			SET ${setClauses.join(", ")}
			WHERE id = '${accountId}' AND user_id = '${userId}'
			RETURNING *
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateAccount", message: String(e) })))

		const activityType = !wasArchived && willBeArchived ? "account.archived" : "account.updated"
		yield* createActivity({
			userId,
			type: activityType,
			entityId: accountId,
			entityType: "account",
			description: activityType === "account.archived"
				? `Archived account "${existing.name}"`
				: `Updated account "${input.name ?? existing.name}"`,
		})

		return mapRow(rows[0])
	})

export const deleteAccount = (userId: UserId, accountId: AccountId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getAccount(userId, accountId)

		yield* sql`
			DELETE FROM accounts
			WHERE id = ${accountId} AND user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "deleteAccount", message: String(e) })))

		yield* createActivity({
			userId,
			type: "account.archived",
			entityId: accountId,
			entityType: "account",
			description: `Deleted account "${existing.name}"`,
		})

		return { success: true }
	})

export const getAccountsSummary = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT 
				type,
				SUM(balance) as total_balance,
				COUNT(*) as count
			FROM accounts
			WHERE user_id = ${userId} AND is_archived = false
			GROUP BY type
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getAccountsSummary", message: String(e) })))

		const totalRow = yield* sql`
			SELECT 
				SUM(balance) as total_balance,
				COUNT(*) as count
			FROM accounts
			WHERE user_id = ${userId} AND is_archived = false
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getAccountsSummary", message: String(e) })))

		return {
			byType: rows.map((r) => ({
				type: r.type as string,
				totalBalance: Number(r.total_balance),
				count: Number(r.count),
			})),
			total: {
				totalBalance: Number(totalRow[0]?.total_balance ?? 0),
				count: Number(totalRow[0]?.count ?? 0),
			},
		}
	})

export const updateAccountBalance = (userId: UserId, accountId: AccountId, delta: number) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			UPDATE accounts
			SET balance = balance + ${delta}, updated_at = ${new Date().toISOString()}
			WHERE id = ${accountId} AND user_id = ${userId}
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateAccountBalance", message: String(e) })))

		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Account", id: accountId }))
		}

		return mapRow(rows[0])
	})
