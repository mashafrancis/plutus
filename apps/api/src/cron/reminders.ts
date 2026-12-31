/**
 * Reminders Cron Job
 *
 * Runs with the daily 6 AM job and creates in-app reminders that users turned
 * on in Settings: a daily check-in, alerts for charges due within the chosen
 * number of days, and a monthly reminder to pay towards goals and debts.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId } from "@plutus/db/schema"
import { addDays } from "@plutus/db/period"
import { createNotification } from "../lib/activity.js"

const alreadySent = (userId: string, title: string, relatedId: string | null, since: string) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT 1 FROM notifications
			WHERE user_id = ${userId}
				AND title = ${title}
				AND related_id IS NOT DISTINCT FROM ${relatedId}::uuid
				AND created_at >= ${since}
			LIMIT 1
		`
		return rows.length > 0
	})

export const processReminders = Effect.gen(function* () {
	const sql = yield* PgClient.PgClient
	const now = new Date()
	const today = now.toISOString().slice(0, 10)
	const dayStart = `${today}T00:00:00.000Z`
	const monthStart = `${today.slice(0, 7)}-01T00:00:00.000Z`
	let created = 0

	const settings = yield* sql`
		SELECT user_id, daily_check_in, upcoming_charge_days, goal_reminder_day
		FROM user_settings
		WHERE daily_check_in = true OR upcoming_charge_days > 0 OR goal_reminder_day IS NOT NULL
	`.pipe(Effect.mapError((e) => new Error(`Failed to load reminder settings: ${String(e)}`)))

	for (const row of settings) {
		const userId = String(row.user_id)

		if (row.daily_check_in === true) {
			const logged = yield* sql`
				SELECT 1 FROM transactions
				WHERE user_id = ${userId} AND deleted_at IS NULL AND date >= ${dayStart}
				LIMIT 1
			`
			if (logged.length === 0 && !(yield* alreadySent(userId, "Daily Check-in", null, dayStart))) {
				yield* createNotification({
					userId: userId as UserId,
					type: "general",
					title: "Daily Check-in",
					message: "You haven't logged anything today. Add today's spending to keep your records up to date.",
				})
				created += 1
			}
		}

		const days = Number(row.upcoming_charge_days ?? 0)
		if (days > 0) {
			const until = `${addDays(today, days + 1)}T00:00:00.000Z`
			const charges = yield* sql`
				SELECT id, name, amount, currency, next_renewal_date
				FROM subscriptions
				WHERE user_id = ${userId}
					AND deleted_at IS NULL
					AND status = 'active'
					AND next_renewal_date >= ${dayStart}
					AND next_renewal_date < ${until}
			`
			for (const charge of charges) {
				const id = String(charge.id)
				if (yield* alreadySent(userId, "Upcoming Charge", id, addDays(today, -days - 1) + "T00:00:00.000Z")) continue
				const due = new Date(charge.next_renewal_date as string).toISOString().slice(0, 10)
				yield* createNotification({
					userId: userId as UserId,
					type: "subscription_renewal",
					title: "Upcoming Charge",
					message: `"${String(charge.name)}" (${String(charge.currency)} ${Number(charge.amount).toFixed(2)}) is due on ${due}.`,
					relatedId: id,
				})
				created += 1
			}
		}

		const reminderDay = row.goal_reminder_day === null || row.goal_reminder_day === undefined ? null : Number(row.goal_reminder_day)
		if (reminderDay !== null && Number(today.slice(8, 10)) >= reminderDay) {
			const goals = yield* sql`
				SELECT id, name, kind, monthly_amount, currency
				FROM goals
				WHERE user_id = ${userId} AND deleted_at IS NULL AND is_completed = false AND paused = false
			`
			for (const goal of goals) {
				const id = String(goal.id)
				if (yield* alreadySent(userId, "Goal Payment Reminder", id, monthStart)) continue
				const monthly = goal.monthly_amount === null || goal.monthly_amount === undefined ? null : Number(goal.monthly_amount)
				const debt = goal.kind === "debt"
				yield* createNotification({
					userId: userId as UserId,
					type: "general",
					title: "Goal Payment Reminder",
					message: monthly
						? `Time to ${debt ? "pay" : "put"} ${String(goal.currency)} ${monthly.toFixed(2)} ${debt ? "towards" : "into"} "${String(goal.name)}".`
						: `Remember to ${debt ? "make a payment towards" : "add to"} "${String(goal.name)}" this month.`,
					relatedId: id,
				})
				created += 1
			}
		}
	}

	return { remindersCreated: created }
})
