/**
 * Subscription Renewals Cron Job
 * 
 * Runs at 0 6 * * * (6 AM daily)
 * Detects upcoming/due subscriptions, creates renewal notifications,
 * optional recurring transactions, and advances next_billing_date.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, SubscriptionId, AccountId, Subscription } from "@plutus/db/schema"
import { createNotification, createActivity } from "../lib/activity.js"

interface SubscriptionWithUser {
	id: SubscriptionId
	userId: UserId
	name: string
	accountId: AccountId
	categoryId: string
	amount: number
	currency: string
	frequency: Subscription["frequency"]
	nextRenewalDate: Date
	autoRenew: boolean
	notifyDaysBefore: number
}

const mapRow = (row: Record<string, unknown>): SubscriptionWithUser => ({
	id: row.id as SubscriptionId,
	userId: row.user_id as UserId,
	name: row.name as string,
	accountId: row.account_id as AccountId,
	categoryId: row.category_id as string,
	amount: Number(row.amount),
	currency: row.currency as string,
	frequency: row.frequency as Subscription["frequency"],
	nextRenewalDate: new Date(row.next_renewal_date as string),
	autoRenew: row.auto_renew as boolean,
	notifyDaysBefore: Number(row.notify_days_before),
})

const getFrequencyInterval = (frequency: Subscription["frequency"]): string => {
	const intervals: Record<Subscription["frequency"], string> = {
		daily: "1 day",
		weekly: "1 week",
		monthly: "1 month",
		quarterly: "3 months",
		yearly: "1 year",
	}
	return intervals[frequency]
}

export const processSubscriptionRenewals = Effect.gen(function* () {
	const sql = yield* PgClient.PgClient
	const now = new Date()
	const todayStr = now.toISOString().split("T")[0]

	const dueSubscriptions = yield* sql`
		SELECT * FROM subscriptions
		WHERE status = 'active'
			AND next_renewal_date <= ${now.toISOString()}
	`.pipe(Effect.mapError((e) => new Error(`Failed to fetch due subscriptions: ${String(e)}`)))

	let processedCount = 0
	let transactionsCreated = 0
	let notificationsCreated = 0

	for (const row of dueSubscriptions) {
		const sub = mapRow(row)

		if (sub.autoRenew) {
			const txId = crypto.randomUUID()
			const txNow = new Date().toISOString()

			yield* sql`
				INSERT INTO transactions (
					id, user_id, account_id, category_id, type, amount, currency,
					converted_amount, description, date, subscription_id, created_at, updated_at
				)
				VALUES (
					${txId}, ${sub.userId}, ${sub.accountId}, ${sub.categoryId}, 'expense', ${sub.amount}, ${sub.currency},
					${sub.amount}, ${`${sub.name} subscription renewal`}, ${txNow}, ${sub.id}, ${txNow}, ${txNow}
				)
			`.pipe(Effect.mapError((e) => new Error(`Failed to create renewal transaction: ${String(e)}`)))

			yield* sql`
				UPDATE accounts
				SET balance = balance - ${sub.amount}, updated_at = ${txNow}
				WHERE id = ${sub.accountId}
			`.pipe(Effect.mapError((e) => new Error(`Failed to update account balance: ${String(e)}`)))

			transactionsCreated++

			yield* createActivity({
				userId: sub.userId,
				type: "subscription.renewed",
				entityId: sub.id,
				entityType: "subscription",
				description: `Auto-renewed subscription "${sub.name}" (${sub.currency} ${sub.amount.toFixed(2)})`,
				metadata: { amount: sub.amount, currency: sub.currency },
			})
		}

		const interval = getFrequencyInterval(sub.frequency)
		yield* sql.unsafe(`
			UPDATE subscriptions
			SET next_renewal_date = next_renewal_date + INTERVAL '${interval}',
				updated_at = '${new Date().toISOString()}'
			WHERE id = '${sub.id}'
		`).pipe(Effect.mapError((e) => new Error(`Failed to advance renewal date: ${String(e)}`)))

		yield* createNotification({
			userId: sub.userId,
			type: "subscription_renewal",
			title: "Subscription Renewed",
			message: `Your "${sub.name}" subscription (${sub.currency} ${sub.amount.toFixed(2)}) has been ${sub.autoRenew ? "automatically renewed" : "processed"}.`,
			relatedId: sub.id,
		})
		notificationsCreated++

		processedCount++
	}

	const upcomingNotifyDate = new Date()
	upcomingNotifyDate.setDate(upcomingNotifyDate.getDate() + 7)

	const upcomingSubscriptions = yield* sql`
		SELECT * FROM subscriptions
		WHERE status = 'active'
			AND next_renewal_date > ${now.toISOString()}
			AND next_renewal_date <= ${upcomingNotifyDate.toISOString()}
			AND DATE(next_renewal_date) - ${todayStr}::date <= notify_days_before
	`.pipe(Effect.mapError((e) => new Error(`Failed to fetch upcoming subscriptions: ${String(e)}`)))

	for (const row of upcomingSubscriptions) {
		const sub = mapRow(row)
		const daysUntil = Math.ceil((sub.nextRenewalDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))

		yield* createNotification({
			userId: sub.userId,
			type: "subscription_renewal",
			title: "Upcoming Renewal",
			message: `Your "${sub.name}" subscription (${sub.currency} ${sub.amount.toFixed(2)}) renews in ${daysUntil} day${daysUntil !== 1 ? "s" : ""}.`,
			relatedId: sub.id,
		})
		notificationsCreated++
	}

	return {
		processed: processedCount,
		transactionsCreated,
		notificationsCreated,
		upcomingNotified: upcomingSubscriptions.length,
	}
})
