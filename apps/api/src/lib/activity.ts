/**
 * Activity & Notification Helpers
 * 
 * Write audit rows and notifications on mutations.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId } from "@plutus/db/schema"

export type ActivityType =
	| "account.created"
	| "account.updated"
	| "account.archived"
	| "transaction.created"
	| "transaction.updated"
	| "transaction.deleted"
	| "subscription.created"
	| "subscription.updated"
	| "subscription.renewed"
	| "subscription.cancelled"
	| "investment.created"
	| "investment.updated"
	| "investment.deleted"
	| "goal.created"
	| "goal.updated"
	| "goal.contributed"
	| "goal.completed"
	| "goal.deleted"
	| "category.created"
	| "category.updated"
	| "category.deleted"
	| "settings.updated"
	| "data.imported"
	| "profile.updated"

export type EntityType =
	| "account"
	| "transaction"
	| "subscription"
	| "investment"
	| "goal"
	| "category"
	| "user_settings"
	| "user_profile"

export interface CreateActivityParams {
	readonly userId: UserId
	readonly type: ActivityType
	readonly entityId: string
	readonly entityType: EntityType
	readonly description: string
	readonly metadata?: Record<string, unknown>
}

export const createActivity = (params: CreateActivityParams) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const id = crypto.randomUUID()
		const now = new Date().toISOString()
		const metadataJson = params.metadata ? JSON.stringify(params.metadata) : null

		yield* sql`
			INSERT INTO activities (id, user_id, type, entity_id, entity_type, description, timestamp, metadata, created_at)
			VALUES (${id}, ${params.userId}, ${params.type}, ${params.entityId}, ${params.entityType}, ${params.description}, ${now}, ${metadataJson}::jsonb, ${now})
		`.pipe(Effect.mapError((e) => new Error(`Failed to create activity: ${String(e)}`)))

		return { id }
	})

export type NotificationType = "subscription_renewal" | "goal_reached" | "budget_exceeded" | "general"

export interface CreateNotificationParams {
	readonly userId: UserId
	readonly type: NotificationType
	readonly title: string
	readonly message: string
	readonly relatedId?: string
}

export const createNotification = (params: CreateNotificationParams) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const id = crypto.randomUUID()
		const now = new Date().toISOString()

		yield* sql`
			INSERT INTO notifications (id, user_id, type, title, message, is_read, related_id, created_at)
			VALUES (${id}, ${params.userId}, ${params.type}, ${params.title}, ${params.message}, false, ${params.relatedId ?? null}, ${now})
		`.pipe(Effect.mapError((e) => new Error(`Failed to create notification: ${String(e)}`)))

		return { id }
	})

export const notifyGoalMilestone = (
	userId: UserId,
	goalId: string,
	goalName: string,
	currentAmount: number,
	targetAmount: number,
) =>
	Effect.gen(function* () {
		const percentage = (currentAmount / targetAmount) * 100

		if (percentage >= 100) {
			yield* createNotification({
				userId,
				type: "goal_reached",
				title: "Goal Completed!",
				message: `Congratulations! You've reached your goal "${goalName}".`,
				relatedId: goalId,
			})
		} else if (percentage >= 75 && percentage < 100) {
			yield* createNotification({
				userId,
				type: "general",
				title: "Almost There!",
				message: `You're 75% of the way to your goal "${goalName}".`,
				relatedId: goalId,
			})
		} else if (percentage >= 50 && percentage < 75) {
			yield* createNotification({
				userId,
				type: "general",
				title: "Halfway There!",
				message: `You've reached 50% of your goal "${goalName}".`,
				relatedId: goalId,
			})
		}
	})

export const notifySubscriptionRenewal = (
	userId: UserId,
	subscriptionId: string,
	subscriptionName: string,
	amount: number,
	renewalDate: Date,
) =>
	createNotification({
		userId,
		type: "subscription_renewal",
		title: "Upcoming Renewal",
		message: `Your subscription "${subscriptionName}" ($${amount.toFixed(2)}) renews on ${renewalDate.toLocaleDateString()}.`,
		relatedId: subscriptionId,
	})
