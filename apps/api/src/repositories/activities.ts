/**
 * Activities Repository
 * 
 * Read operations for user activity audit log.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, Activity } from "@plutus/db/schema"
import { DatabaseError } from "../lib/errors.js"

const mapRow = (row: Record<string, unknown>): Activity => ({
	id: row.id as string,
	userId: row.user_id as UserId,
	type: row.type as string,
	entityId: row.entity_id as string,
	entityType: row.entity_type as string,
	description: row.description as string,
	timestamp: new Date(row.timestamp as string),
	metadata: row.metadata as unknown,
	createdAt: new Date(row.created_at as string),
})

export const listActivities = (userId: UserId, limit = 50, offset = 0) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT * FROM activities
			WHERE user_id = ${userId}
			ORDER BY timestamp DESC
			LIMIT ${limit} OFFSET ${offset}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listActivities", message: String(e) })))

		return rows.map(mapRow)
	})

export const listActivitiesByEntity = (userId: UserId, entityType: string, entityId: string, limit = 50) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT * FROM activities
			WHERE user_id = ${userId} AND entity_type = ${entityType} AND entity_id = ${entityId}
			ORDER BY timestamp DESC
			LIMIT ${limit}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listActivitiesByEntity", message: String(e) })))

		return rows.map(mapRow)
	})

export const listRecentActivities = (userId: UserId, hours = 24, limit = 100) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const since = new Date()
		since.setHours(since.getHours() - hours)

		const rows = yield* sql`
			SELECT * FROM activities
			WHERE user_id = ${userId} AND timestamp >= ${since.toISOString()}
			ORDER BY timestamp DESC
			LIMIT ${limit}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listRecentActivities", message: String(e) })))

		return rows.map(mapRow)
	})

export const getActivitySummary = (userId: UserId, days = 7) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const since = new Date()
		since.setDate(since.getDate() - days)

		const rows = yield* sql`
			SELECT 
				DATE(timestamp) as date,
				entity_type,
				COUNT(*) as count
			FROM activities
			WHERE user_id = ${userId} AND timestamp >= ${since.toISOString()}
			GROUP BY DATE(timestamp), entity_type
			ORDER BY date DESC, entity_type
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getActivitySummary", message: String(e) })))

		return rows.map((r) => ({
			date: new Date(r.date as string),
			entityType: r.entity_type as string,
			count: Number(r.count),
		}))
	})
