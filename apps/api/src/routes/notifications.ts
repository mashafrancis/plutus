/**
 * Notifications API Routes
 */
import { Effect, Schema } from "effect"
import type { UserId } from "@plutus/db/schema"
import * as Repo from "../repositories/notifications.js"
import { MarkNotificationReadInput } from "../lib/schemas.js"
import { ValidationError } from "../lib/errors.js"

const parseBody = <T>(request: Request, schema: Schema.Schema<T>) =>
	Effect.gen(function* () {
		const body = yield* Effect.tryPromise({
			try: () => request.json(),
			catch: () => new ValidationError({ field: "body", message: "Invalid JSON" }),
		})
		return yield* Schema.decodeUnknownEffect(schema)(body).pipe(
			Effect.mapError((e) => new ValidationError({ field: "body", message: String(e) })),
		)
	})

export const handleListNotifications = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const unreadOnly = url.searchParams.get("unreadOnly") === "true"
		const limit = Number(url.searchParams.get("limit") ?? 50)
		const offset = Number(url.searchParams.get("offset") ?? 0)
		const notifications = yield* Repo.listNotifications(userId, unreadOnly, limit, offset)
		return new Response(JSON.stringify({ notifications }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleMarkNotificationsRead = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, MarkNotificationReadInput)
		const result = yield* Repo.markNotificationsRead(userId, input.notificationIds)
		return new Response(JSON.stringify(result), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleMarkAllNotificationsRead = (userId: UserId) =>
	Effect.gen(function* () {
		const result = yield* Repo.markAllNotificationsRead(userId)
		return new Response(JSON.stringify(result), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleDeleteNotification = (userId: UserId, notificationId: string) =>
	Effect.gen(function* () {
		yield* Repo.deleteNotification(userId, notificationId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetUnreadCount = (userId: UserId) =>
	Effect.gen(function* () {
		const result = yield* Repo.getUnreadCount(userId)
		return new Response(JSON.stringify(result), {
			headers: { "Content-Type": "application/json" },
		})
	})
