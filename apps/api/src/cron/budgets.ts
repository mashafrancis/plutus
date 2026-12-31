/**
 * Budget Cron Job
 *
 * Runs with the daily 6 AM job. Checks every budget against spending in its
 * current period and creates budget_exceeded notifications when spending
 * passes the limit, and a warning when it reaches 80%. Rollover is computed
 * from the stored anchor whenever status is read, so closed periods carry
 * their remainder forward without rewriting rows.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId } from "@plutus/db/schema"
import { createNotification } from "../lib/activity.js"
import { getBudgetStatuses } from "../repositories/budgets.js"

export const processBudgetAlerts = Effect.gen(function* () {
	const sql = yield* PgClient.PgClient
	const today = new Date().toISOString().slice(0, 10)
	const users = yield* sql`SELECT DISTINCT user_id FROM budgets WHERE deleted_at IS NULL`.pipe(
		Effect.mapError((e) => new Error(`Failed to load budget users: ${String(e)}`)),
	)

	let checked = 0
	let notificationsCreated = 0

	for (const user of users) {
		const userId = String(user.user_id) as UserId
		const { budgets } = yield* getBudgetStatuses(userId, { today, tzOffset: 0 }).pipe(
			Effect.catch((error: unknown) => Effect.succeed({ currency: "", budgets: [], error: String(error) })),
		)
		for (const status of budgets) {
			checked += 1
			const used = status.limit > 0 ? status.spent / status.limit : status.spent > 0 ? 1 : 0
			const exceeded = status.spent > status.limit
			if (!exceeded && used < 0.8) continue

			const name = status.category ? `${status.category.name} budget` : "overall budget"
			const title = exceeded ? "Budget Exceeded" : "Budget Almost Used"
			const periodStart = `${status.periodStart}T00:00:00.000Z`
			const existing = yield* sql`
				SELECT 1 FROM notifications
				WHERE user_id = ${userId}
					AND related_id = ${status.budget.id}
					AND title = ${title}
					AND created_at >= ${periodStart}
				LIMIT 1
			`.pipe(Effect.mapError((e) => new Error(`Failed to check budget notifications: ${String(e)}`)))
			if (existing.length > 0) continue

			const amount = (value: number) => `${status.currency} ${value.toFixed(2)}`
			yield* createNotification({
				userId,
				type: exceeded ? "budget_exceeded" : "general",
				title,
				message: exceeded
					? `You've spent ${amount(status.spent)} of your ${amount(status.limit)} ${name}.`
					: `You've used ${Math.round(used * 100)}% of your ${amount(status.limit)} ${name}.`,
				relatedId: status.budget.id,
			})
			notificationsCreated += 1
		}
	}

	return { checked, notificationsCreated }
})
