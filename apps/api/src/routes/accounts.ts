/**
 * Accounts API Routes
 */
import { Effect, Schema } from "effect"
import type { UserId, AccountId } from "@plutus/db/schema"
import * as Repo from "../repositories/accounts.js"
import { CreateAccountInput, UpdateAccountInput } from "../lib/schemas.js"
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

export const handleListAccounts = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const includeArchived = url.searchParams.get("includeArchived") === "true"
		const accounts = yield* Repo.listAccounts(userId, includeArchived)
		return new Response(JSON.stringify({ accounts }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetAccount = (userId: UserId, accountId: string) =>
	Effect.gen(function* () {
		const account = yield* Repo.getAccount(userId, accountId as AccountId)
		return new Response(JSON.stringify({ account }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleCreateAccount = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, CreateAccountInput)
		const account = yield* Repo.createAccount(userId, input)
		return new Response(JSON.stringify({ account }), {
			status: 201,
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleUpdateAccount = (userId: UserId, accountId: string, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateAccountInput)
		const account = yield* Repo.updateAccount(userId, accountId as AccountId, input)
		return new Response(JSON.stringify({ account }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleDeleteAccount = (userId: UserId, accountId: string) =>
	Effect.gen(function* () {
		yield* Repo.deleteAccount(userId, accountId as AccountId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleRestoreAccount = (userId: UserId, accountId: string) =>
	Effect.gen(function* () {
		yield* Repo.restoreAccount(userId, accountId as AccountId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetAccountsSummary = (userId: UserId) =>
	Effect.gen(function* () {
		const summary = yield* Repo.getAccountsSummary(userId)
		return new Response(JSON.stringify({ summary }), {
			headers: { "Content-Type": "application/json" },
		})
	})
