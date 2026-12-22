/**
 * User Profile & Settings API Routes
 */
import { Effect, Schema } from "effect"
import type { UserId } from "@plutus/db/schema"
import * as Repo from "../repositories/user.js"
import { UpdateUserProfileInput, UpdateUserSettingsInput } from "../lib/schemas.js"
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

export const handleGetProfile = (userId: UserId) =>
	Effect.gen(function* () {
		const profile = yield* Repo.getUserProfile(userId)
		return new Response(JSON.stringify({ profile }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleUpdateProfile = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateUserProfileInput)
		const profile = yield* Repo.updateUserProfile(userId, input)
		return new Response(JSON.stringify({ profile }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetSettings = (userId: UserId) =>
	Effect.gen(function* () {
		const settings = yield* Repo.getUserSettings(userId)
		return new Response(JSON.stringify({ settings }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleUpdateSettings = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateUserSettingsInput)
		const settings = yield* Repo.updateUserSettings(userId, input)
		return new Response(JSON.stringify({ settings }), {
			headers: { "Content-Type": "application/json" },
		})
	})
