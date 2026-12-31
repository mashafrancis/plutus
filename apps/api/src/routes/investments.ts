/**
 * Investments API Routes
 */
import { Effect, Schema } from "effect"
import type { UserId, InvestmentId } from "@plutus/db/schema"
import * as Repo from "../repositories/investments.js"
import { CreateInvestmentInput, UpdateInvestmentInput } from "../lib/schemas.js"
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

export const handleListInvestments = (userId: UserId) =>
	Effect.gen(function* () {
		const investments = yield* Repo.listInvestments(userId)
		return new Response(JSON.stringify({ investments }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetInvestment = (userId: UserId, investmentId: string) =>
	Effect.gen(function* () {
		const investment = yield* Repo.getInvestment(userId, investmentId as InvestmentId)
		return new Response(JSON.stringify({ investment }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleCreateInvestment = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, CreateInvestmentInput)
		const investment = yield* Repo.createInvestment(userId, input)
		return new Response(JSON.stringify({ investment }), {
			status: 201,
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleUpdateInvestment = (userId: UserId, investmentId: string, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateInvestmentInput)
		const investment = yield* Repo.updateInvestment(userId, investmentId as InvestmentId, input)
		return new Response(JSON.stringify({ investment }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleDeleteInvestment = (userId: UserId, investmentId: string) =>
	Effect.gen(function* () {
		yield* Repo.deleteInvestment(userId, investmentId as InvestmentId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleRestoreInvestment = (userId: UserId, investmentId: string) =>
	Effect.gen(function* () {
		yield* Repo.restoreInvestment(userId, investmentId as InvestmentId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetInvestmentsSummary = (userId: UserId) =>
	Effect.gen(function* () {
		const summary = yield* Repo.getInvestmentsSummary(userId)
		return new Response(JSON.stringify({ summary }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetInvestmentSnapshots = (userId: UserId, investmentId: string, url: URL) =>
	Effect.gen(function* () {
		const limit = Number(url.searchParams.get("limit") ?? 365)
		const snapshots = yield* Repo.getInvestmentSnapshots(userId, investmentId as InvestmentId, limit)
		return new Response(JSON.stringify({ snapshots }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetPortfolioHistory = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const days = Number(url.searchParams.get("days") ?? 30)
		const history = yield* Repo.getPortfolioHistory(userId, days)
		return new Response(JSON.stringify({ history }), {
			headers: { "Content-Type": "application/json" },
		})
	})
