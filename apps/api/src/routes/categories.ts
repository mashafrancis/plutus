/**
 * Categories API Routes
 */
import { Effect, Schema } from "effect"
import type { UserId, CategoryId } from "@plutus/db/schema"
import * as Repo from "../repositories/categories.js"
import { CreateCategoryInput, UpdateCategoryInput } from "../lib/schemas.js"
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

export const handleListCategories = (userId: UserId, url: URL) =>
	Effect.gen(function* () {
		const type = url.searchParams.get("type") as "expense" | "income" | null
		const categories = type
			? yield* Repo.getCategoriesByType(userId, type)
			: yield* Repo.listCategories(userId)

		return new Response(JSON.stringify({ categories }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleReorderCategories = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, Schema.Struct({ ids: Schema.Array(Schema.String) }))
		const categories = yield* Repo.reorderCategories(userId, input.ids)
		return new Response(JSON.stringify({ categories }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetCategory = (userId: UserId, categoryId: string) =>
	Effect.gen(function* () {
		const category = yield* Repo.getCategory(userId, categoryId as CategoryId)
		return new Response(JSON.stringify({ category }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleCreateCategory = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, CreateCategoryInput)
		const category = yield* Repo.createCategory(userId, input)
		return new Response(JSON.stringify({ category }), {
			status: 201,
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleUpdateCategory = (userId: UserId, categoryId: string, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateCategoryInput)
		const category = yield* Repo.updateCategory(userId, categoryId as CategoryId, input)
		return new Response(JSON.stringify({ category }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleDeleteCategory = (userId: UserId, categoryId: string, url?: URL) =>
	Effect.gen(function* () {
		yield* Repo.deleteCategory(userId, categoryId as CategoryId, url?.searchParams.get("reassignTo") || null)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleRestoreCategory = (userId: UserId, categoryId: string) =>
	Effect.gen(function* () {
		yield* Repo.restoreCategory(userId, categoryId as CategoryId)
		return new Response(JSON.stringify({ success: true }), {
			headers: { "Content-Type": "application/json" },
		})
	})
