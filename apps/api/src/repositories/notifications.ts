/**
 * Notifications Repository
 * 
 * CRUD operations for user notifications with tenant scoping.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, Notification } from "@plutus/db/schema"
import { NotFoundError, DatabaseError } from "../lib/errors.js"

const mapRow = (row: Record<string, unknown>): Notification => ({
	id: row.id as string,
	userId: row.user_id as UserId,
	type: row.type as Notification["type"],
	title: row.title as string,
	message: row.message as string,
	isRead: row.is_read as boolean,
	relatedId: row.related_id as string | null,
	createdAt: new Date(row.created_at as string),
})

export const listNotifications = (userId: UserId, unreadOnly = false, limit = 50, offset = 0) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = unreadOnly
			? yield* sql`
					SELECT * FROM notifications
					WHERE user_id = ${userId} AND is_read = false
					ORDER BY created_at DESC
					LIMIT ${limit} OFFSET ${offset}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listNotifications", message: String(e) })))
			: yield* sql`
					SELECT * FROM notifications
					WHERE user_id = ${userId}
					ORDER BY created_at DESC
					LIMIT ${limit} OFFSET ${offset}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listNotifications", message: String(e) })))

		return rows.map(mapRow)
	})

export const getNotification = (userId: UserId, notificationId: string) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM notifications
			WHERE id = ${notificationId} AND user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getNotification", message: String(e) })))

		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Notification", id: notificationId }))
		}

		return mapRow(rows[0])
	})

export const markNotificationsRead = (userId: UserId, notificationIds: readonly string[]) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		if (notificationIds.length === 0) {
			return { count: 0 }
		}

		const ids = notificationIds.filter((id) =>
			/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id),
		)
		if (ids.length === 0) {
			return { count: 0 }
		}

		const result = yield* sql`
			UPDATE notifications
			SET is_read = true
			WHERE user_id = ${userId} AND ${sql.in("id", ids)} AND is_read = false
			RETURNING id
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "markNotificationsRead", message: String(e) })))

		return { count: result.length }
	})

export const markAllNotificationsRead = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		yield* sql`
			UPDATE notifications
			SET is_read = true
			WHERE user_id = ${userId} AND is_read = false
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "markAllNotificationsRead", message: String(e) })))

		return { success: true }
	})

export const deleteNotification = (userId: UserId, notificationId: string) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		yield* getNotification(userId, notificationId)

		yield* sql`
			DELETE FROM notifications
			WHERE id = ${notificationId} AND user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "deleteNotification", message: String(e) })))

		return { success: true }
	})

export const getUnreadCount = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT COUNT(*) as count
			FROM notifications
			WHERE user_id = ${userId} AND is_read = false
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getUnreadCount", message: String(e) })))

		return { count: Number(rows[0]?.count ?? 0) }
	})

export const cleanupOldNotifications = (daysOld = 30) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const cutoffDate = new Date()
		cutoffDate.setDate(cutoffDate.getDate() - daysOld)

		const _result = yield* sql`
			DELETE FROM notifications
			WHERE is_read = true AND created_at < ${cutoffDate.toISOString()}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "cleanupOldNotifications", message: String(e) })))

		return { deleted: true }
	})
