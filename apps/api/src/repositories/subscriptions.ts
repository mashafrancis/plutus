/**
 * Subscriptions Repository
 * 
 * CRUD operations for user subscriptions with tenant scoping.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, SubscriptionId, AccountId, CategoryId, Subscription } from "@plutus/db/schema"
import { NotFoundError, DatabaseError } from "../lib/errors.js"
import { createActivity } from "../lib/activity.js"
import type { CreateSubscriptionInput, UpdateSubscriptionInput } from "../lib/schemas.js"
import { requireOwned, updateRecord } from "../lib/ownership.js"

const mapRow = (row: object): Subscription => {
	const r = row as Record<string, unknown>
	return {
		id: r.id as SubscriptionId,
		userId: r.user_id as UserId,
		name: r.name as string,
		accountId: r.account_id as AccountId,
		categoryId: r.category_id as CategoryId,
		amount: Number(r.amount),
		currency: r.currency as string,
		frequency: r.frequency as Subscription["frequency"],
		intervalCount: Math.max(1, Number(r.interval_count ?? 1)),
		startDate: new Date(r.start_date as string),
		nextRenewalDate: new Date(r.next_renewal_date as string),
		status: r.status as Subscription["status"],
		description: r.description as string | null,
		notifyDaysBefore: Number(r.notify_days_before),
		autoRenew: r.auto_renew as boolean,
		createdAt: new Date(r.created_at as string),
		updatedAt: new Date(r.updated_at as string),
	}
}

export const listSubscriptions = (userId: UserId, status?: Subscription["status"], limit = 100, offset = 0) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = status
			? yield* sql`
					SELECT * FROM subscriptions
					WHERE user_id = ${userId} AND status = ${status} AND deleted_at IS NULL
					ORDER BY next_renewal_date ASC
					LIMIT ${limit} OFFSET ${offset}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listSubscriptions", message: String(e) })))
			: yield* sql`
					SELECT * FROM subscriptions
					WHERE user_id = ${userId} AND deleted_at IS NULL
					ORDER BY status ASC, next_renewal_date ASC
					LIMIT ${limit} OFFSET ${offset}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listSubscriptions", message: String(e) })))

		return rows.map(mapRow)
	})

export const getSubscription = (userId: UserId, subscriptionId: SubscriptionId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM subscriptions
			WHERE id = ${subscriptionId} AND user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getSubscription", message: String(e) })))

		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Subscription", id: subscriptionId }))
		}

		return mapRow(rows[0])
	})

export const createSubscription = (userId: UserId, input: CreateSubscriptionInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const id = crypto.randomUUID() as SubscriptionId
		const now = new Date().toISOString()
		yield* requireOwned(userId, "accounts", input.accountId)
		yield* requireOwned(userId, "categories", input.categoryId)

		const rows = yield* sql`
			INSERT INTO subscriptions (
				id, user_id, name, account_id, category_id, amount, currency,
				frequency, start_date, next_renewal_date, status, description,
				notify_days_before, auto_renew, interval_count, created_at, updated_at
			)
			VALUES (
				${id}, ${userId}, ${input.name}, ${input.accountId}, ${input.categoryId}, ${input.amount}, ${input.currency},
				${input.frequency}, ${input.startDate}, ${input.nextRenewalDate}, ${input.status ?? "active"}, ${input.description ?? null},
				${input.notifyDaysBefore ?? 3}, ${input.autoRenew ?? true}, ${input.intervalCount ?? 1}, ${now}, ${now}
			)
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "createSubscription", message: String(e) })))

		yield* createActivity({
			userId,
			type: "subscription.created",
			entityId: id,
			entityType: "subscription",
			description: `Added subscription "${input.name}" (${input.currency} ${input.amount.toFixed(2)}/${input.frequency})`,
			metadata: { amount: input.amount, frequency: input.frequency, currency: input.currency },
		})

		return mapRow(rows[0])
	})

export const updateSubscription = (userId: UserId, subscriptionId: SubscriptionId, input: UpdateSubscriptionInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getSubscription(userId, subscriptionId)

		yield* requireOwned(userId, "accounts", input.accountId)
		yield* requireOwned(userId, "categories", input.categoryId)

		const changes = updateRecord(input, {
			name: "name",
			accountId: "account_id",
			categoryId: "category_id",
			amount: "amount",
			currency: "currency",
			frequency: "frequency",
			nextRenewalDate: "next_renewal_date",
			status: "status",
			description: "description",
			notifyDaysBefore: "notify_days_before",
			autoRenew: "auto_renew",
			intervalCount: "interval_count",
		})

		if (Object.keys(changes).length === 0) {
			return existing
		}

		changes.updated_at = new Date().toISOString()

		const rows = yield* sql`
			UPDATE subscriptions
			SET ${sql.update(changes)}
			WHERE id = ${subscriptionId} AND user_id = ${userId} AND deleted_at IS NULL
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateSubscription", message: String(e) })))

		const activityType = input.status === "cancelled" ? "subscription.cancelled" : "subscription.updated"
		yield* createActivity({
			userId,
			type: activityType,
			entityId: subscriptionId,
			entityType: "subscription",
			description: input.status === "cancelled"
				? `Cancelled subscription "${existing.name}"`
				: `Updated subscription "${input.name ?? existing.name}"`,
		})

		return mapRow(rows[0])
	})

export const deleteSubscription = (userId: UserId, subscriptionId: SubscriptionId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getSubscription(userId, subscriptionId)

		yield* sql`
			UPDATE subscriptions
			SET deleted_at = NOW(), updated_at = NOW()
			WHERE id = ${subscriptionId} AND user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "deleteSubscription", message: String(e) })))

		yield* createActivity({
			userId,
			type: "subscription.cancelled",
			entityId: subscriptionId,
			entityType: "subscription",
			description: `Deleted subscription "${existing.name}"`,
		})

		return { success: true }
	})

export const restoreSubscription = (userId: UserId, subscriptionId: SubscriptionId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			UPDATE subscriptions
			SET deleted_at = NULL, updated_at = NOW()
			WHERE id = ${subscriptionId} AND user_id = ${userId}
				AND EXISTS (
					SELECT 1 FROM accounts
					WHERE accounts.id = subscriptions.account_id AND accounts.user_id = ${userId} AND accounts.deleted_at IS NULL
				)
				AND EXISTS (
					SELECT 1 FROM categories
					WHERE categories.id = subscriptions.category_id AND categories.user_id = ${userId} AND categories.deleted_at IS NULL
				)
			RETURNING id
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "restoreSubscription", message: String(e) })))
		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Subscription", id: subscriptionId }))
		}
		return { success: true }
	})

export const getUpcomingRenewals = (userId: UserId, daysAhead = 7) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const now = new Date()
		const futureDate = new Date()
		futureDate.setDate(futureDate.getDate() + daysAhead)

		const rows = yield* sql`
			SELECT * FROM subscriptions
			WHERE user_id = ${userId}
				AND deleted_at IS NULL
				AND status = 'active'
				AND frequency <> 'once'
				AND next_renewal_date >= ${now.toISOString()}
				AND next_renewal_date <= ${futureDate.toISOString()}
			ORDER BY next_renewal_date ASC
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getUpcomingRenewals", message: String(e) })))

		return rows.map(mapRow)
	})

export const getSubscriptionsSummary = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT 
				status,
				frequency,
				COUNT(*) as count,
				SUM(amount) as total
			FROM subscriptions
			WHERE user_id = ${userId} AND deleted_at IS NULL
			GROUP BY status, frequency
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getSubscriptionsSummary", message: String(e) })))

		const monthlyRows = yield* sql`
			SELECT SUM(
				CASE frequency
					WHEN 'daily' THEN amount * 30
					WHEN 'weekly' THEN amount * 4.33
					WHEN 'monthly' THEN amount
					WHEN 'quarterly' THEN amount / 3
					WHEN 'yearly' THEN amount / 12
					WHEN 'once' THEN 0
				END / GREATEST(COALESCE(interval_count, 1), 1)
			) as monthly_total
			FROM subscriptions
			WHERE user_id = ${userId} AND status = 'active' AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getSubscriptionsSummary", message: String(e) })))

		const yearlyRows = yield* sql`
			SELECT SUM(
				CASE frequency
					WHEN 'daily' THEN amount * 365
					WHEN 'weekly' THEN amount * 52
					WHEN 'monthly' THEN amount * 12
					WHEN 'quarterly' THEN amount * 4
					WHEN 'yearly' THEN amount
					WHEN 'once' THEN 0
				END / GREATEST(COALESCE(interval_count, 1), 1)
			) as yearly_total
			FROM subscriptions
			WHERE user_id = ${userId} AND status = 'active' AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getSubscriptionsSummary", message: String(e) })))

		return {
			byStatusAndFrequency: rows.map((r) => ({
				status: r.status as string,
				frequency: r.frequency as string,
				count: Number(r.count),
				total: Number(r.total),
			})),
			monthlyBurn: Number(monthlyRows[0]?.monthly_total ?? 0),
			yearlyBurn: Number(yearlyRows[0]?.yearly_total ?? 0),
		}
	})

export const advanceNextRenewalDate = (subscriptionId: SubscriptionId, frequency: Subscription["frequency"]) =>
	Effect.gen(function* () {
		if (frequency === "once") return
		const sql = yield* PgClient.PgClient

		const intervalMap: Record<Exclude<Subscription["frequency"], "once">, string> = {
			daily: "1 day",
			weekly: "1 week",
			monthly: "1 month",
			quarterly: "3 months",
			yearly: "1 year",
		}

		yield* sql`
			UPDATE subscriptions
			SET next_renewal_date = next_renewal_date + (${intervalMap[frequency]}::interval * GREATEST(COALESCE(interval_count, 1), 1)),
				updated_at = ${new Date().toISOString()}
			WHERE id = ${subscriptionId} AND deleted_at IS NULL
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "advanceNextRenewalDate", message: String(e) })))
	})
