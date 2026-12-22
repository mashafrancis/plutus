/**
 * Dashboard API Routes
 */
import { Effect } from "effect"
import type { UserId } from "@plutus/db/schema"
import * as Repo from "../repositories/dashboard.js"

export const handleGetDashboardSummary = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const dateRange = Number(url.searchParams.get("dateRange") ?? 30)
		const summary = yield* Repo.getDashboardSummary(userId, dateRange)
		return new Response(JSON.stringify({ summary }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetDashboardCharts = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const dateRange = Number(url.searchParams.get("dateRange") ?? 30)
		const charts = yield* Repo.getDashboardCharts(userId, dateRange)
		return new Response(JSON.stringify({ charts }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetRecentTransactions = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const limit = Number(url.searchParams.get("limit") ?? 10)
		const transactions = yield* Repo.getRecentTransactions(userId, limit)
		return new Response(JSON.stringify({ transactions }), {
			headers: { "Content-Type": "application/json" },
		})
	})
