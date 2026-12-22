/**
 * Insights API Routes
 *
 * GET /api/insights?kind&anchor&end&today&tzOffset&accountId&view
 * GET /api/insights/cashflow?kind&anchor&periods&accountId
 */
import { Effect } from "effect"
import type { UserId } from "@plutus/db/schema"
import type { PeriodKind } from "@plutus/db/period"
import * as Repo from "../repositories/insights.js"
import type { InsightsView } from "../repositories/insights-calc.js"
import { ValidationError } from "../lib/errors.js"

const kinds = new Set<PeriodKind>(["day", "week", "month", "quarter", "year", "custom"])

const kindOf = (value: string | null, fallback: PeriodKind): PeriodKind =>
	value && kinds.has(value as PeriodKind) ? (value as PeriodKind) : fallback

const tzOffsetOf = (value: string | null): number => {
	const offset = Number(value ?? 0)
	return Number.isFinite(offset) && Math.abs(offset) <= 14 * 60 ? offset : 0
}

const json = (body: unknown) =>
	new Response(JSON.stringify(body), { headers: { "Content-Type": "application/json" } })

export const handleGetInsights = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const params = url.searchParams
		const viewParam = params.get("view")
		const view: InsightsView =
			viewParam === "income" || viewParam === "transfer" ? viewParam : "expense"
		if (params.get("kind") === "custom" && (!params.get("anchor") || !params.get("end"))) {
			return yield* Effect.fail(
				new ValidationError({ field: "end", message: "A custom range needs a start and an end date" }),
			)
		}
		const insights = yield* Repo.getInsights(userId, {
			kind: kindOf(params.get("kind"), "month"),
			anchor: params.get("anchor") ?? undefined,
			end: params.get("end") ?? undefined,
			today: params.get("today") ?? undefined,
			tzOffset: tzOffsetOf(params.get("tzOffset")),
			accountId: params.get("accountId") || null,
			view,
		})
		return json({ insights })
	})

export const handleGetInsightsCashflow = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const params = url.searchParams
		const cashflow = yield* Repo.getInsightsCashflow(userId, {
			kind: kindOf(params.get("kind"), "month"),
			anchor: params.get("anchor") ?? undefined,
			today: params.get("today") ?? undefined,
			tzOffset: tzOffsetOf(params.get("tzOffset")),
			accountId: params.get("accountId") || null,
			periods: Number(params.get("periods") ?? 12),
		})
		return json({ cashflow })
	})
