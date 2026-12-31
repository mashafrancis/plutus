/**
 * Subscriptions API Routes
 */
import { Effect, Schema } from "effect"
import type { UserId, SubscriptionId, Subscription } from "@plutus/db/schema"
import * as Repo from "../repositories/subscriptions.js"
import { CreateSubscriptionInput, UpdateSubscriptionInput } from "../lib/schemas.js"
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

export const handleListSubscriptions = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const status = url.searchParams.get("status") as Subscription["status"] | null
		const subscriptions = yield* Repo.listSubscriptions(userId, status ?? undefined)
		return new Response(JSON.stringify({ subscriptions }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetSubscription = (userId: UserId, subscriptionId: string) =>
	Effect.gen(function* () {
		const subscription = yield* Repo.getSubscription(userId, subscriptionId as SubscriptionId)
		return new Response(JSON.stringify({ subscription }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleCreateSubscription = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, CreateSubscriptionInput)
		const subscription = yield* Repo.createSubscription(userId, input)
		return new Response(JSON.stringify({ subscription }), {
			status: 201,
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleUpdateSubscription = (userId: UserId, subscriptionId: string, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateSubscriptionInput)
		const subscription = yield* Repo.updateSubscription(userId, subscriptionId as SubscriptionId, input)
		return new Response(JSON.stringify({ subscription }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleDeleteSubscription = (userId: UserId, subscriptionId: string) =>
	Effect.gen(function* () {
		yield* Repo.deleteSubscription(userId, subscriptionId as SubscriptionId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleRestoreSubscription = (userId: UserId, subscriptionId: string) =>
	Effect.gen(function* () {
		yield* Repo.restoreSubscription(userId, subscriptionId as SubscriptionId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetUpcomingRenewals = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const daysAhead = Number(url.searchParams.get("days") ?? 7)
		const renewals = yield* Repo.getUpcomingRenewals(userId, daysAhead)
		return new Response(JSON.stringify({ renewals }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetSubscriptionsSummary = (userId: UserId) =>
	Effect.gen(function* () {
		const summary = yield* Repo.getSubscriptionsSummary(userId)
		return new Response(JSON.stringify({ summary }), {
			headers: { "Content-Type": "application/json" },
		})
	})
