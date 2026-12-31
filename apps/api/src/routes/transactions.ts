/**
 * Transactions API Routes
 */
import { Effect, Schema } from "effect"
import type { UserId, TransactionId } from "@plutus/db/schema"
import * as Repo from "../repositories/transactions.js"
import { CreateTransactionInput, UpdateTransactionInput, TransactionFilters } from "../lib/schemas.js"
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

const parseFilters = (url: URL): TransactionFilters => ({
	accountId: url.searchParams.get("accountId") ?? undefined,
	categoryId: url.searchParams.get("categoryId") ?? undefined,
	type: (url.searchParams.get("type") as TransactionFilters["type"]) ?? undefined,
	startDate: url.searchParams.get("startDate") ?? undefined,
	endDate: url.searchParams.get("endDate") ?? undefined,
	minAmount: url.searchParams.get("minAmount") ? Number(url.searchParams.get("minAmount")) : undefined,
	maxAmount: url.searchParams.get("maxAmount") ? Number(url.searchParams.get("maxAmount")) : undefined,
	search: url.searchParams.get("search") ?? undefined,
})

export const handleListTransactions = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const filters = parseFilters(url)
		const limit = Number(url.searchParams.get("limit") ?? 50)
		const offset = Number(url.searchParams.get("offset") ?? 0)
		const result = yield* Repo.listTransactions(userId, filters, limit, offset)
		return new Response(JSON.stringify(result), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetTransaction = (userId: UserId, transactionId: string) =>
	Effect.gen(function* () {
		const transaction = yield* Repo.getTransaction(userId, transactionId as TransactionId)
		return new Response(JSON.stringify({ transaction }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleCreateTransaction = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, CreateTransactionInput)
		const transaction = yield* Repo.createTransaction(userId, input)
		return new Response(JSON.stringify({ transaction }), {
			status: 201,
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleUpdateTransaction = (userId: UserId, transactionId: string, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateTransactionInput)
		const transaction = yield* Repo.updateTransaction(userId, transactionId as TransactionId, input)
		return new Response(JSON.stringify({ transaction }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleDeleteTransaction = (userId: UserId, transactionId: string) =>
	Effect.gen(function* () {
		yield* Repo.deleteTransaction(userId, transactionId as TransactionId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleRestoreTransaction = (userId: UserId, transactionId: string) =>
	Effect.gen(function* () {
		yield* Repo.restoreTransaction(userId, transactionId as TransactionId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetTransactionsSummary = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const startDate = url.searchParams.get("startDate") ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
		const endDate = url.searchParams.get("endDate") ?? new Date().toISOString()
		const summary = yield* Repo.getTransactionsSummary(userId, startDate, endDate)
		return new Response(JSON.stringify({ summary }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetSpendingByCategory = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const startDate = url.searchParams.get("startDate") ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
		const endDate = url.searchParams.get("endDate") ?? new Date().toISOString()
		const spending = yield* Repo.getSpendingByCategory(userId, startDate, endDate)
		return new Response(JSON.stringify({ spending }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetCashflow = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const startDate = url.searchParams.get("startDate") ?? new Date(Date.now() - 30 * 24 * 60 * 60 * 1000).toISOString()
		const endDate = url.searchParams.get("endDate") ?? new Date().toISOString()
		const groupBy = (url.searchParams.get("groupBy") as "day" | "week" | "month") ?? "month"
		const cashflow = yield* Repo.getCashflow(userId, startDate, endDate, groupBy)
		return new Response(JSON.stringify({ cashflow }), {
			headers: { "Content-Type": "application/json" },
		})
	})
