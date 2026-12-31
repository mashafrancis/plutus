/**
 * Workers AI routes
 *
 * POST /api/ai/receipt     reads a receipt image and suggests amount, merchant and category
 * POST /api/ai/categorize  suggests a category for a transaction description
 *
 * Categorisation first reuses the category of earlier transactions with a
 * similar description. Workers AI is used when there is no match, and for
 * reading receipts. Without the AI binding, receipt scanning reports that it
 * is unavailable.
 */
import { Effect, Schema } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId } from "@plutus/db/schema"
import { ValidationError } from "../lib/errors.js"

export interface AiBinding {
	run(model: string, input: Record<string, unknown>): Promise<unknown>
}

interface CategoryOption {
	id: string
	name: string
	type: string
}

const TEXT_MODEL = "@cf/meta/llama-3.1-8b-instruct"
const VISION_MODEL = "@cf/meta/llama-3.2-11b-vision-instruct"
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

const readJson = (request: Request) =>
	Effect.tryPromise({
		try: () => request.json() as Promise<unknown>,
		catch: () => new ValidationError({ field: "body", message: "Invalid JSON" }),
	})

const loadCategories = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`SELECT id, name, type FROM categories WHERE user_id = ${userId} AND deleted_at IS NULL ORDER BY sort_order, name`
		return rows.map(
			(row): CategoryOption => ({ id: String(row.id), name: String(row.name), type: String(row.type) }),
		)
	})

const responseText = (result: unknown): string => {
	if (typeof result === "string") return result
	if (result && typeof result === "object") {
		const record = result as Record<string, unknown>
		if (typeof record.response === "string") return record.response
		if (typeof record.description === "string") return record.description
	}
	return ""
}

const parseObject = (text: string): Record<string, unknown> | null => {
	const start = text.indexOf("{")
	const end = text.lastIndexOf("}")
	if (start === -1 || end <= start) return null
	try {
		const value = JSON.parse(text.slice(start, end + 1))
		return value && typeof value === "object" ? (value as Record<string, unknown>) : null
	} catch {
		return null
	}
}

const matchCategory = (categories: ReadonlyArray<CategoryOption>, name: unknown, type: string) => {
	if (typeof name !== "string" || !name.trim()) return null
	const wanted = name.trim().toLowerCase()
	const pool = categories.filter((category) => category.type === type)
	return (
		pool.find((category) => category.name.toLowerCase() === wanted) ??
		pool.find((category) => wanted.includes(category.name.toLowerCase()) || category.name.toLowerCase().includes(wanted)) ??
		null
	)
}

const runAi = (ai: AiBinding, model: string, input: Record<string, unknown>) =>
	Effect.tryPromise(() => ai.run(model, input)).pipe(Effect.catch(() => Effect.succeed(null)))

export const handleCategorize = (userId: UserId, request: Request, ai: AiBinding | undefined) =>
	Effect.gen(function* () {
		const body = yield* readJson(request)
		const input = yield* Schema.decodeUnknownEffect(
			Schema.Struct({
				description: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(255)),
				type: Schema.optional(Schema.Literals(["expense", "income"])),
			}),
		)(body).pipe(Effect.mapError(() => new ValidationError({ field: "description", message: "A description is required" })))
		const type = input.type ?? "expense"
		const description = input.description.trim()
		const sql = yield* PgClient.PgClient
		const categories = yield* loadCategories(userId)

		const history = yield* sql`
			SELECT t.category_id, COUNT(*) AS uses
			FROM transactions t
			JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
			WHERE t.user_id = ${userId}
				AND t.deleted_at IS NULL
				AND c.deleted_at IS NULL
				AND t.type = ${type}
				AND c.type = ${type}
				AND (LOWER(t.description) = LOWER(${description}) OR LOWER(t.description) LIKE ${`%${description.toLowerCase()}%`})
			GROUP BY t.category_id
			ORDER BY uses DESC
			LIMIT 1
		`
		if (history[0]) {
			return json({ categoryId: String(history[0].category_id), source: "history" })
		}

		const named = matchCategory(categories, description, type)
		if (named) return json({ categoryId: named.id, source: "name" })

		const options = categories.filter((category) => category.type === type)
		if (!ai || options.length === 0) return json({ categoryId: null, source: "none" })

		const result = yield* runAi(ai, TEXT_MODEL, {
			messages: [
				{
					role: "system",
					content: `Pick the best category for a personal finance transaction. Reply with JSON only: {"category": "<name>"}. Categories: ${options.map((category) => category.name).join(", ")}.`,
				},
				{ role: "user", content: description },
			],
			max_tokens: 40,
		})
		const parsed = parseObject(responseText(result))
		const chosen =
			matchCategory(options, parsed?.category, type) ??
			options.find((category) => responseText(result).toLowerCase().includes(category.name.toLowerCase())) ??
			null
		return json({ categoryId: chosen?.id ?? null, source: chosen ? "ai" : "none" })
	})

const ReceiptInput = Schema.Struct({
	image: Schema.String.check(Schema.isMinLength(1)),
	type: Schema.optional(Schema.Literals(["expense", "income"])),
})

export const handleScanReceipt = (userId: UserId, request: Request, ai: AiBinding | undefined) =>
	Effect.gen(function* () {
		const body = yield* readJson(request)
		const input = yield* Schema.decodeUnknownEffect(ReceiptInput)(body).pipe(
			Effect.mapError(() => new ValidationError({ field: "image", message: "A receipt image is required" })),
		)
		if (!ai) {
			return json({ error: "Receipt scanning isn't available on this deployment.", available: false }, 503)
		}
		const base64 = input.image.includes(",") ? input.image.slice(input.image.indexOf(",") + 1) : input.image
		let bytes: Uint8Array
		try {
			const binary = atob(base64)
			bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0))
		} catch {
			return yield* Effect.fail(new ValidationError({ field: "image", message: "The image must be base64 encoded" }))
		}
		if (bytes.length > MAX_IMAGE_BYTES) {
			return yield* Effect.fail(new ValidationError({ field: "image", message: "The image must be smaller than 4 MB" }))
		}

		const type = input.type ?? "expense"
		const categories = (yield* loadCategories(userId)).filter((category) => category.type === type)
		const result = yield* runAi(ai, VISION_MODEL, {
			image: Array.from(bytes),
			prompt: `Read this receipt. Reply with JSON only: {"merchant": "<store name>", "total": <number>, "date": "<YYYY-MM-DD or empty>", "category": "<one of: ${categories.map((category) => category.name).join(", ")}>"}`,
			max_tokens: 200,
		})
		if (result === null) {
			return json({ error: "The receipt couldn't be read. Try another photo.", available: true }, 502)
		}
		const parsed = parseObject(responseText(result)) ?? {}
		const total = typeof parsed.total === "number" ? parsed.total : Number(String(parsed.total ?? "").replace(/[^0-9.]/g, ""))
		const category = matchCategory(categories, parsed.category, type)
		const date = typeof parsed.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date) ? parsed.date : null
		return json({
			available: true,
			merchant: typeof parsed.merchant === "string" ? parsed.merchant : "",
			amount: Number.isFinite(total) && total > 0 ? Math.round(total * 100) / 100 : null,
			date,
			categoryId: category?.id ?? null,
		})
	})
