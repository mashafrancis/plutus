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
					WHERE user_id = ${userId} AND status = ${status}
					ORDER BY next_renewal_date ASC
					LIMIT ${limit} OFFSET ${offset}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listSubscriptions", message: String(e) })))
			: yield* sql`
					SELECT * FROM subscriptions
					WHERE user_id = ${userId}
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
			WHERE id = ${subscriptionId} AND user_id = ${userId}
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

		const rows = yield* sql`
			INSERT INTO subscriptions (
				id, user_id, name, account_id, category_id, amount, currency,
				frequency, start_date, next_renewal_date, status, description,
				notify_days_before, auto_renew, created_at, updated_at
			)
			VALUES (
				${id}, ${userId}, ${input.name}, ${input.accountId}, ${input.categoryId}, ${input.amount}, ${input.currency},
				${input.frequency}, ${input.startDate}, ${input.nextRenewalDate}, ${input.status ?? "active"}, ${input.description},
				${input.notifyDaysBefore ?? 3}, ${input.autoRenew ?? true}, ${now}, ${now}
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

		const setClauses: string[] = []
		if (input.name !== undefined) setClauses.push(`name = '${input.name.replace(/'/g, "''")}'`)
		if (input.accountId !== undefined) setClauses.push(`account_id = '${input.accountId}'`)
		if (input.categoryId !== undefined) setClauses.push(`category_id = '${input.categoryId}'`)
		if (input.amount !== undefined) setClauses.push(`amount = ${input.amount}`)
		if (input.currency !== undefined) setClauses.push(`currency = '${input.currency}'`)
		if (input.frequency !== undefined) setClauses.push(`frequency = '${input.frequency}'`)
		if (input.nextRenewalDate !== undefined) setClauses.push(`next_renewal_date = '${input.nextRenewalDate}'`)
		if (input.status !== undefined) setClauses.push(`status = '${input.status}'`)
		if (input.description !== undefined) setClauses.push(`description = ${input.description === null ? "NULL" : `'${input.description.replace(/'/g, "''")}'`}`)
		if (input.notifyDaysBefore !== undefined) setClauses.push(`notify_days_before = ${input.notifyDaysBefore}`)
		if (input.autoRenew !== undefined) setClauses.push(`auto_renew = ${input.autoRenew}`)

		if (setClauses.length === 0) {
			return existing
		}

		setClauses.push(`updated_at = '${new Date().toISOString()}'`)

		const rows = yield* sql.unsafe(`
			UPDATE subscriptions
			SET ${setClauses.join(", ")}
			WHERE id = '${subscriptionId}' AND user_id = '${userId}'
			RETURNING *
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateSubscription", message: String(e) })))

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
			DELETE FROM subscriptions
			WHERE id = ${subscriptionId} AND user_id = ${userId}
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

export const getUpcomingRenewals = (userId: UserId, daysAhead = 7) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const futureDate = new Date()
		futureDate.setDate(futureDate.getDate() + daysAhead)

		const rows = yield* sql`
			SELECT * FROM subscriptions
			WHERE user_id = ${userId} 
				AND status = 'active'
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
			WHERE user_id = ${userId}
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
				END
			) as monthly_total
			FROM subscriptions
			WHERE user_id = ${userId} AND status = 'active'
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getSubscriptionsSummary", message: String(e) })))

		const yearlyRows = yield* sql`
			SELECT SUM(
				CASE frequency
					WHEN 'daily' THEN amount * 365
					WHEN 'weekly' THEN amount * 52
					WHEN 'monthly' THEN amount * 12
					WHEN 'quarterly' THEN amount * 4
					WHEN 'yearly' THEN amount
				END
			) as yearly_total
			FROM subscriptions
			WHERE user_id = ${userId} AND status = 'active'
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
		const sql = yield* PgClient.PgClient

		const intervalMap: Record<Subscription["frequency"], string> = {
			daily: "1 day",
			weekly: "1 week",
			monthly: "1 month",
			quarterly: "3 months",
			yearly: "1 year",
		}

		yield* sql.unsafe(`
			UPDATE subscriptions
			SET next_renewal_date = next_renewal_date + INTERVAL '${intervalMap[frequency]}',
				updated_at = '${new Date().toISOString()}'
			WHERE id = '${subscriptionId}'
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "advanceNextRenewalDate", message: String(e) })))
	})
