/**
 * Tenant ownership checks for references supplied by clients.
 *
 * Foreign keys only prove that a referenced row exists. These checks also
 * prove that the row belongs to the authenticated user.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId } from "@plutus/db/schema"
import { DatabaseError, NotFoundError } from "./errors.js"

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const isUuid = (value: string): boolean => UUID_PATTERN.test(value)

type OwnedTable = "accounts" | "categories" | "subscriptions"

const resourceName: Record<OwnedTable, string> = {
	accounts: "Account",
	categories: "Category",
	subscriptions: "Subscription",
}

export const requireOwned = (userId: UserId, table: OwnedTable, id: string | null | undefined) =>
	Effect.gen(function* () {
		if (id === null || id === undefined || id === "") return
		if (!isUuid(id)) {
			return yield* Effect.fail(new NotFoundError({ resource: resourceName[table], id }))
		}
		const sql = yield* PgClient.PgClient
		const rows = yield* sql
			.unsafe(`SELECT id FROM ${table} WHERE id = $1 AND user_id = $2 AND deleted_at IS NULL`, [id, userId])
			.pipe(
				Effect.mapError(
					(e) => new DatabaseError({ operation: `requireOwned:${table}`, message: String(e) }),
				),
			)
		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: resourceName[table], id }))
		}
	})

/** Copies the fields that are present into a snake_case update record. */
export const updateRecord = (
	input: object,
	columns: Readonly<Record<string, string>>,
): Record<string, unknown> => {
	const source = input as Record<string, unknown>
	const record: Record<string, unknown> = {}
	for (const [field, column] of Object.entries(columns)) {
		if (source[field] !== undefined) record[column] = source[field]
	}
	return record
}
