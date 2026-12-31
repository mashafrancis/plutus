/**
 * Quick Add Templates Repository
 *
 * Up to four templates per user that log a transaction in one tap.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, QuickAddTemplate, TransactionType } from "@plutus/db/schema"
import { DatabaseError, NotFoundError, ValidationError } from "../lib/errors.js"
import { isUuid, requireOwned } from "../lib/ownership.js"
import { convertAmount } from "./exchange-rates.js"
import { createTransaction } from "./transactions.js"
import { getUserSettings } from "./user.js"

export const MAX_TEMPLATES = 4

export interface QuickAddInput {
	readonly name: string
	readonly accountId: string
	readonly categoryId: string
	readonly type: TransactionType
	readonly amount: number
	readonly currency?: string
	readonly note?: string | null
	readonly sortOrder?: number
}

const dbError = (operation: string) => (e: unknown) => new DatabaseError({ operation, message: String(e) })

const mapRow = (row: Record<string, unknown>): QuickAddTemplate => ({
	id: String(row.id),
	userId: row.user_id as UserId,
	name: String(row.name),
	accountId: String(row.account_id) as QuickAddTemplate["accountId"],
	categoryId: String(row.category_id) as QuickAddTemplate["categoryId"],
	type: row.type as TransactionType,
	amount: Number(row.amount),
	currency: String(row.currency),
	note: row.note === null || row.note === undefined ? null : String(row.note),
	sortOrder: Number(row.sort_order ?? 0),
	createdAt: new Date(row.created_at as string),
	updatedAt: new Date(row.updated_at as string),
})

export const listTemplates = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM quick_add_templates
			WHERE user_id = ${userId} AND deleted_at IS NULL
			ORDER BY sort_order, created_at
		`.pipe(Effect.mapError(dbError("listTemplates")))
		return rows.map(mapRow)
	})

const getTemplate = (userId: UserId, id: string) =>
	Effect.gen(function* () {
		if (!isUuid(id)) return yield* Effect.fail(new NotFoundError({ resource: "Quick Add template", id }))
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM quick_add_templates WHERE id = ${id} AND user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError(dbError("getTemplate")))
		if (rows.length === 0) return yield* Effect.fail(new NotFoundError({ resource: "Quick Add template", id }))
		return mapRow(rows[0] as Record<string, unknown>)
	})

const checkRefs = (userId: UserId, input: Partial<QuickAddInput>) =>
	Effect.gen(function* () {
		yield* requireOwned(userId, "accounts", input.accountId)
		yield* requireOwned(userId, "categories", input.categoryId)
		if (input.type === "transfer") {
			return yield* Effect.fail(
				new ValidationError({ field: "type", message: "Quick Add templates can be expenses or income" }),
			)
		}
	})

export const createTemplate = (userId: UserId, input: QuickAddInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		yield* checkRefs(userId, input)
		const settings = yield* getUserSettings(userId)
		const rows = yield* sql
			.withTransaction(
				Effect.gen(function* () {
					yield* sql`SELECT pg_advisory_xact_lock(hashtext(${`quick-add:${userId}`}))`
					const count = yield* sql`SELECT COUNT(*) AS total FROM quick_add_templates WHERE user_id = ${userId} AND deleted_at IS NULL`
					if (Number(count[0]?.total ?? 0) >= MAX_TEMPLATES) {
						return yield* Effect.fail(
							new ValidationError({ field: "templates", message: `You can save up to ${MAX_TEMPLATES} Quick Add templates` }),
						)
					}
					return yield* sql`
						INSERT INTO quick_add_templates (user_id, name, account_id, category_id, type, amount, currency, note, sort_order)
						VALUES (
							${userId}, ${input.name}, ${input.accountId}, ${input.categoryId}, ${input.type}, ${input.amount},
							${input.currency ?? settings.baseCurrency}, ${input.note ?? null}, ${input.sortOrder ?? 0}
						)
						RETURNING *
					`
				}),
			)
			.pipe(
				Effect.mapError((e) =>
					e instanceof ValidationError ? e : new DatabaseError({ operation: "createTemplate", message: String(e) }),
				),
			)
		return mapRow(rows[0] as Record<string, unknown>)
	})

export const updateTemplate = (userId: UserId, id: string, input: Partial<QuickAddInput>) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const existing = yield* getTemplate(userId, id)
		yield* checkRefs(userId, input)
		const rows = yield* sql`
			UPDATE quick_add_templates SET
				name = ${input.name ?? existing.name},
				account_id = ${input.accountId ?? existing.accountId},
				category_id = ${input.categoryId ?? existing.categoryId},
				type = ${input.type ?? existing.type},
				amount = ${input.amount ?? existing.amount},
				currency = ${input.currency ?? existing.currency},
				note = ${input.note === undefined ? existing.note : input.note},
				sort_order = ${input.sortOrder ?? existing.sortOrder}
			WHERE id = ${id} AND user_id = ${userId} AND deleted_at IS NULL
			RETURNING *
		`.pipe(Effect.mapError(dbError("updateTemplate")))
		return mapRow(rows[0] as Record<string, unknown>)
	})

export const deleteTemplate = (userId: UserId, id: string) =>
	Effect.gen(function* () {
		yield* getTemplate(userId, id)
		const sql = yield* PgClient.PgClient
		yield* sql`
			UPDATE quick_add_templates SET deleted_at = NOW(), updated_at = NOW()
			WHERE id = ${id} AND user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError(dbError("deleteTemplate")))
		return { success: true }
	})

export const restoreTemplate = (userId: UserId, id: string) =>
	Effect.gen(function* () {
		if (!isUuid(id)) return yield* Effect.fail(new NotFoundError({ resource: "Quick Add template", id }))
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT id, deleted_at, account_id, category_id FROM quick_add_templates WHERE id = ${id} AND user_id = ${userId}
		`.pipe(Effect.mapError(dbError("restoreTemplate")))
		if (rows.length === 0) return yield* Effect.fail(new NotFoundError({ resource: "Quick Add template", id }))
		if (rows[0]?.deleted_at == null) return { success: true }
		yield* requireOwned(userId, "accounts", String(rows[0]?.account_id))
		yield* requireOwned(userId, "categories", String(rows[0]?.category_id))
		const count = yield* sql`
			SELECT COUNT(*) AS total FROM quick_add_templates WHERE user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError(dbError("restoreTemplate")))
		if (Number(count[0]?.total ?? 0) >= MAX_TEMPLATES) {
			return yield* Effect.fail(
				new ValidationError({ field: "templates", message: `You can save up to ${MAX_TEMPLATES} Quick Add templates` }),
			)
		}
		yield* sql`
			UPDATE quick_add_templates SET deleted_at = NULL, updated_at = NOW()
			WHERE id = ${id} AND user_id = ${userId}
		`.pipe(Effect.mapError(dbError("restoreTemplate")))
		return { success: true }
	})

export const logTemplate = (userId: UserId, id: string) =>
	Effect.gen(function* () {
		const template = yield* getTemplate(userId, id)
		const settings = yield* getUserSettings(userId)
		const convertedAmount = yield* convertAmount(template.amount, template.currency, settings.baseCurrency).pipe(
			Effect.catch(() => Effect.succeed(template.amount)),
		)
		return yield* createTransaction(userId, {
			accountId: template.accountId,
			categoryId: template.categoryId,
			type: template.type,
			amount: template.amount,
			currency: template.currency,
			convertedAmount,
			description: template.note?.trim() || template.name,
			date: new Date().toISOString(),
			subscriptionId: null,
			toAccountId: null,
			notes: template.note,
		})
	})
