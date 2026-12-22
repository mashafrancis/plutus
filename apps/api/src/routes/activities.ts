/**
 * Activities API Routes
 */
import { Effect } from "effect"
import type { UserId } from "@plutus/db/schema"
import * as Repo from "../repositories/activities.js"

export const handleListActivities = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const limit = Number(url.searchParams.get("limit") ?? 50)
		const offset = Number(url.searchParams.get("offset") ?? 0)
		const activities = yield* Repo.listActivities(userId, limit, offset)
		return new Response(JSON.stringify({ activities }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleListRecentActivities = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const hours = Number(url.searchParams.get("hours") ?? 24)
		const limit = Number(url.searchParams.get("limit") ?? 100)
		const activities = yield* Repo.listRecentActivities(userId, hours, limit)
		return new Response(JSON.stringify({ activities }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetActivitySummary = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const days = Number(url.searchParams.get("days") ?? 7)
		const summary = yield* Repo.getActivitySummary(userId, days)
		return new Response(JSON.stringify({ summary }), {
			headers: { "Content-Type": "application/json" },
		})
	})
