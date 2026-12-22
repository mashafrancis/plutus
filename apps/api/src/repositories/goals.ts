/**
 * Goals Repository
 * 
 * CRUD operations for user financial goals with tenant scoping.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, GoalId, AccountId, Goal } from "@plutus/db/schema"
import { NotFoundError, DatabaseError } from "../lib/errors.js"
import { createActivity, notifyGoalMilestone } from "../lib/activity.js"
import type { CreateGoalInput, UpdateGoalInput, ContributeToGoalInput } from "../lib/schemas.js"

const mapRow = (row: object): Goal => {
	const r = row as Record<string, unknown>
	return {
		id: r.id as GoalId,
		userId: r.user_id as UserId,
		name: r.name as string,
		targetAmount: Number(r.target_amount),
		currentAmount: Number(r.current_amount),
		currency: r.currency as string,
		targetDate: r.target_date ? new Date(r.target_date as string) : null,
		accountId: r.account_id as AccountId | null,
		icon: r.icon as string | null,
		color: r.color as string | null,
		isCompleted: r.is_completed as boolean,
		createdAt: new Date(r.created_at as string),
		updatedAt: new Date(r.updated_at as string),
	}
}

export const listGoals = (userId: UserId, includeCompleted = false, limit = 100, offset = 0) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = includeCompleted
			? yield* sql`
					SELECT * FROM goals
					WHERE user_id = ${userId}
					ORDER BY is_completed ASC, target_date ASC NULLS LAST, name ASC
					LIMIT ${limit} OFFSET ${offset}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listGoals", message: String(e) })))
			: yield* sql`
					SELECT * FROM goals
					WHERE user_id = ${userId} AND is_completed = false
					ORDER BY target_date ASC NULLS LAST, name ASC
					LIMIT ${limit} OFFSET ${offset}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listGoals", message: String(e) })))

		return rows.map(mapRow)
	})

export const getGoal = (userId: UserId, goalId: GoalId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM goals
			WHERE id = ${goalId} AND user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getGoal", message: String(e) })))

		if (rows.length === 0) {
			return yield* Effect.fail(new NotFoundError({ resource: "Goal", id: goalId }))
		}

		return mapRow(rows[0])
	})

export const createGoal = (userId: UserId, input: CreateGoalInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const id = crypto.randomUUID() as GoalId
		const now = new Date().toISOString()

		const rows = yield* sql`
			INSERT INTO goals (
				id, user_id, name, target_amount, current_amount, currency,
				target_date, account_id, icon, color, is_completed, created_at, updated_at
			)
			VALUES (
				${id}, ${userId}, ${input.name}, ${input.targetAmount}, ${input.currentAmount ?? 0}, ${input.currency},
				${input.targetDate}, ${input.accountId}, ${input.icon}, ${input.color}, false, ${now}, ${now}
			)
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "createGoal", message: String(e) })))

		yield* createActivity({
			userId,
			type: "goal.created",
			entityId: id,
			entityType: "goal",
			description: `Created goal "${input.name}" (${input.currency} ${input.targetAmount.toFixed(2)})`,
			metadata: { targetAmount: input.targetAmount, currency: input.currency },
		})

		return mapRow(rows[0])
	})

export const updateGoal = (userId: UserId, goalId: GoalId, input: UpdateGoalInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getGoal(userId, goalId)

		const setClauses: string[] = []
		if (input.name !== undefined) setClauses.push(`name = '${input.name.replace(/'/g, "''")}'`)
		if (input.targetAmount !== undefined) setClauses.push(`target_amount = ${input.targetAmount}`)
		if (input.currentAmount !== undefined) setClauses.push(`current_amount = ${input.currentAmount}`)
		if (input.currency !== undefined) setClauses.push(`currency = '${input.currency}'`)
		if (input.targetDate !== undefined) setClauses.push(`target_date = ${input.targetDate === null ? "NULL" : `'${input.targetDate}'`}`)
		if (input.accountId !== undefined) setClauses.push(`account_id = ${input.accountId === null ? "NULL" : `'${input.accountId}'`}`)
		if (input.icon !== undefined) setClauses.push(`icon = ${input.icon === null ? "NULL" : `'${input.icon}'`}`)
		if (input.color !== undefined) setClauses.push(`color = ${input.color === null ? "NULL" : `'${input.color}'`}`)
		if (input.isCompleted !== undefined) setClauses.push(`is_completed = ${input.isCompleted}`)

		if (setClauses.length === 0) {
			return existing
		}

		setClauses.push(`updated_at = '${new Date().toISOString()}'`)

		const rows = yield* sql.unsafe(`
			UPDATE goals
			SET ${setClauses.join(", ")}
			WHERE id = '${goalId}' AND user_id = '${userId}'
			RETURNING *
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateGoal", message: String(e) })))

		const updated = mapRow(rows[0])

		if (input.isCompleted && !existing.isCompleted) {
			yield* createActivity({
				userId,
				type: "goal.completed",
				entityId: goalId,
				entityType: "goal",
				description: `Completed goal "${existing.name}"! 🎉`,
			})
		} else {
			yield* createActivity({
				userId,
				type: "goal.updated",
				entityId: goalId,
				entityType: "goal",
				description: `Updated goal "${input.name ?? existing.name}"`,
			})
		}

		return updated
	})

export const contributeToGoal = (userId: UserId, goalId: GoalId, input: ContributeToGoalInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getGoal(userId, goalId)
		const newAmount = existing.currentAmount + input.amount
		const isCompleted = newAmount >= existing.targetAmount

		const rows = yield* sql`
			UPDATE goals
			SET current_amount = ${newAmount}, 
				is_completed = ${isCompleted},
				updated_at = ${new Date().toISOString()}
			WHERE id = ${goalId} AND user_id = ${userId}
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "contributeToGoal", message: String(e) })))

		yield* createActivity({
			userId,
			type: "goal.contributed",
			entityId: goalId,
			entityType: "goal",
			description: `Contributed ${existing.currency} ${input.amount.toFixed(2)} to "${existing.name}"`,
			metadata: { amount: input.amount, newTotal: newAmount },
		})

		yield* notifyGoalMilestone(userId, goalId, existing.name, newAmount, existing.targetAmount)

		return mapRow(rows[0])
	})

export const deleteGoal = (userId: UserId, goalId: GoalId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getGoal(userId, goalId)

		yield* sql`
			DELETE FROM goals
			WHERE id = ${goalId} AND user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "deleteGoal", message: String(e) })))

		yield* createActivity({
			userId,
			type: "goal.deleted",
			entityId: goalId,
			entityType: "goal",
			description: `Deleted goal "${existing.name}"`,
		})

		return { success: true }
	})

export const getGoalsSummary = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT 
				COUNT(*) FILTER (WHERE is_completed = false) as active_count,
				COUNT(*) FILTER (WHERE is_completed = true) as completed_count,
				SUM(target_amount) FILTER (WHERE is_completed = false) as total_target,
				SUM(current_amount) FILTER (WHERE is_completed = false) as total_current
			FROM goals
			WHERE user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getGoalsSummary", message: String(e) })))

		const row = rows[0]
		const totalTarget = Number(row?.total_target ?? 0)
		const totalCurrent = Number(row?.total_current ?? 0)

		return {
			activeCount: Number(row?.active_count ?? 0),
			completedCount: Number(row?.completed_count ?? 0),
			totalTarget,
			totalCurrent,
			overallProgress: totalTarget > 0 ? (totalCurrent / totalTarget) * 100 : 0,
		}
	})
