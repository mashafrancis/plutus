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
import { convertAmount } from "../repositories/exchange-rates.js"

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
	intervalCount: number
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
	intervalCount: Math.min(30, Math.max(1, Math.round(Number(row.interval_count ?? 1)) || 1)),
})

export const getFrequencyInterval = (
	frequency: Exclude<Subscription["frequency"], "once">,
	intervalCount = 1,
): string => {
	const count = Math.min(30, Math.max(1, Math.round(intervalCount) || 1))
	const intervals: Record<Exclude<Subscription["frequency"], "once">, string> = {
		daily: `${count} days`,
		weekly: `${count} weeks`,
		monthly: `${count} months`,
		quarterly: `${3 * count} months`,
		yearly: `${count} years`,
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
			AND deleted_at IS NULL
			AND next_renewal_date <= ${now.toISOString()}
	`.pipe(Effect.mapError((e) => new Error(`Failed to fetch due subscriptions: ${String(e)}`)))

	let processedCount = 0
	let transactionsCreated = 0
	let notificationsCreated = 0

	for (const row of dueSubscriptions) {
		const sub = mapRow(row)

		const ownedAccounts = yield* sql`
			SELECT a.currency AS account_currency, s.base_currency
			FROM accounts a
			LEFT JOIN user_settings s ON s.user_id = a.user_id
			WHERE a.id = ${sub.accountId} AND a.user_id = ${sub.userId} AND a.deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new Error(`Failed to load renewal account: ${String(e)}`)))
		const ownedAccount = ownedAccounts[0]

		const ownedCategories = yield* sql`
			SELECT id FROM categories WHERE id = ${sub.categoryId} AND user_id = ${sub.userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new Error(`Failed to load renewal category: ${String(e)}`)))

		if (sub.autoRenew && (!ownedAccount || ownedCategories.length === 0)) continue

		if (sub.autoRenew && ownedAccount && ownedCategories.length > 0) {
			const txId = crypto.randomUUID()
			const txNow = new Date().toISOString()
			const accountCurrency = String(ownedAccount.account_currency)
			const baseCurrency = String(ownedAccount.base_currency ?? accountCurrency)
			const accountAmount = yield* convertAmount(sub.amount, sub.currency, accountCurrency)
			const convertedAmount = yield* convertAmount(sub.amount, sub.currency, baseCurrency)

			const inserted = yield* sql.withTransaction(
				Effect.gen(function* () {
					const rows = yield* sql`
						INSERT INTO transactions (
							id, user_id, account_id, category_id, type, amount, currency,
							converted_amount, description, date, subscription_id, created_at, updated_at
						)
						SELECT
							${txId}, ${sub.userId}, ${sub.accountId}, ${sub.categoryId}, 'expense', ${sub.amount}, ${sub.currency},
							${convertedAmount}, ${sub.frequency === "once" ? `${sub.name} one-time payment` : `${sub.name} subscription renewal`}, ${txNow}, ${sub.id}, ${txNow}, ${txNow}
						WHERE EXISTS (
							SELECT 1 FROM accounts WHERE id = ${sub.accountId} AND user_id = ${sub.userId} AND deleted_at IS NULL
						)
						AND EXISTS (
							SELECT 1 FROM categories WHERE id = ${sub.categoryId} AND user_id = ${sub.userId} AND deleted_at IS NULL
						)
						RETURNING id
					`

					if (rows.length === 0) return false

					yield* sql`
						UPDATE accounts
						SET balance = balance - ${accountAmount}, updated_at = ${txNow}
						WHERE id = ${sub.accountId} AND user_id = ${sub.userId} AND deleted_at IS NULL
					`
					return true
				}),
			).pipe(Effect.mapError((e) => new Error(`Failed to record renewal transaction: ${String(e)}`)))

			if (!inserted) continue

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

		if (sub.frequency === "once") {
			yield* sql`
				UPDATE subscriptions
				SET status = 'cancelled',
					updated_at = ${new Date().toISOString()}
				WHERE id = ${sub.id} AND user_id = ${sub.userId} AND deleted_at IS NULL
			`.pipe(Effect.mapError((e) => new Error(`Failed to end one-time subscription: ${String(e)}`)))
		} else {
			const interval = getFrequencyInterval(sub.frequency, sub.intervalCount)
			yield* sql`
				UPDATE subscriptions
				SET next_renewal_date = next_renewal_date + ${interval}::interval,
					updated_at = ${new Date().toISOString()}
				WHERE id = ${sub.id} AND user_id = ${sub.userId} AND deleted_at IS NULL
			`.pipe(Effect.mapError((e) => new Error(`Failed to advance renewal date: ${String(e)}`)))
		}

		yield* createNotification({
			userId: sub.userId,
			type: "subscription_renewal",
			title: sub.frequency === "once" ? "One-time Payment Recorded" : "Subscription Renewed",
			message:
				sub.frequency === "once"
					? `Your one-time payment for "${sub.name}" (${sub.currency} ${sub.amount.toFixed(2)}) has been ${sub.autoRenew ? "recorded" : "processed"}.`
					: `Your "${sub.name}" subscription (${sub.currency} ${sub.amount.toFixed(2)}) has been ${sub.autoRenew ? "automatically renewed" : "processed"}.`,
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
			AND deleted_at IS NULL
			AND frequency <> 'once'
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
