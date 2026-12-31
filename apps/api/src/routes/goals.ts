/**
 * Goals API Routes
 */
import { Effect, Schema } from "effect"
import type { UserId, GoalId } from "@plutus/db/schema"
import * as Repo from "../repositories/goals.js"
import { CreateGoalInput, UpdateGoalInput, ContributeToGoalInput } from "../lib/schemas.js"
import { ValidationError } from "../lib/errors.js"

const parseBody = <T>(request: Request, schema: Schema.Schema<T>) =>
	Effect.gen(function* () {
		const body = yield* Effect.tryPromise({
			try: () => request.json(),
			catch: () => new ValidationError({ field: "body", message: "Invalid JSON" }),
		})
		return yield* Schema.decodeUnknownEffect(schema)(body).pipe(
			Effect.mapError((e) => new ValidationError({ field: "body", message: String(e) })),
		)
	})

export const handleListGoals = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const includeCompleted = url.searchParams.get("includeCompleted") === "true"
		const goals = yield* Repo.listGoals(userId, includeCompleted)
		return new Response(JSON.stringify({ goals }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetGoal = (userId: UserId, goalId: string) =>
	Effect.gen(function* () {
		const goal = yield* Repo.getGoal(userId, goalId as GoalId)
		return new Response(JSON.stringify({ goal }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleCreateGoal = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, CreateGoalInput)
		const goal = yield* Repo.createGoal(userId, input)
		return new Response(JSON.stringify({ goal }), {
			status: 201,
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleUpdateGoal = (userId: UserId, goalId: string, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateGoalInput)
		const goal = yield* Repo.updateGoal(userId, goalId as GoalId, input)
		return new Response(JSON.stringify({ goal }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleContributeToGoal = (userId: UserId, goalId: string, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, ContributeToGoalInput)
		const goal = yield* Repo.contributeToGoal(userId, goalId as GoalId, input)
		return new Response(JSON.stringify({ goal }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleDeleteGoal = (userId: UserId, goalId: string) =>
	Effect.gen(function* () {
		yield* Repo.deleteGoal(userId, goalId as GoalId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleRestoreGoal = (userId: UserId, goalId: string) =>
	Effect.gen(function* () {
		yield* Repo.restoreGoal(userId, goalId as GoalId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetGoalsSummary = (userId: UserId) =>
	Effect.gen(function* () {
		const summary = yield* Repo.getGoalsSummary(userId)
		return new Response(JSON.stringify({ summary }), {
			headers: { "Content-Type": "application/json" },
		})
	})
