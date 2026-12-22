/**
 * Data API Routes: import, export and erase.
 */
import { Effect, Schema } from "effect"
import type { UserId } from "@plutus/db/schema"
import * as Repo from "../repositories/data.js"
import { ImportDataInput } from "../lib/schemas.js"
import { ValidationError } from "../lib/errors.js"

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), {
		status,
		headers: { "Content-Type": "application/json" },
	})

export const handleImportData = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const body = yield* Effect.tryPromise({
			try: () => request.json(),
			catch: () => new ValidationError({ field: "body", message: "Invalid JSON" }),
		})
		const input = yield* Schema.decodeUnknownEffect(ImportDataInput)(body).pipe(
			Effect.mapError((e) => new ValidationError({ field: "body", message: String(e) })),
		)
		const result = yield* Repo.importData(userId, input)
		return json({ result }, 201)
	})

export const handleExportData = (userId: UserId) =>
	Effect.gen(function* () {
		const transactions = yield* Repo.exportTransactions(userId)
		return json({ transactions })
	})

export const handleEraseData = (userId: UserId) =>
	Effect.gen(function* () {
		const result = yield* Repo.eraseAllData(userId)
		return json(result)
	})
