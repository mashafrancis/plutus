/**
 * Quick Add API Routes
 *
 * GET    /api/quick-add
 * POST   /api/quick-add
 * PUT    /api/quick-add/:id
 * DELETE /api/quick-add/:id
 * POST   /api/quick-add/:id/log
 */
import { Effect, Schema } from "effect"
import type { UserId } from "@plutus/db/schema"
import * as Repo from "../repositories/quick-add.js"
import { ValidationError } from "../lib/errors.js"

const TemplateType = Schema.Literals(["expense", "income"])
const Name = Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(255))
const Amount = Schema.Number.check(Schema.isGreaterThan(0))

const CreateTemplateInput = Schema.Struct({
	name: Name,
	accountId: Schema.String,
	categoryId: Schema.String,
	type: TemplateType,
	amount: Amount,
	currency: Schema.optional(Schema.String.check(Schema.isMinLength(3), Schema.isMaxLength(3))),
	note: Schema.optional(Schema.NullOr(Schema.String)),
	sortOrder: Schema.optional(Schema.Number),
})

const UpdateTemplateInput = Schema.Struct({
	name: Schema.optional(Name),
	accountId: Schema.optional(Schema.String),
	categoryId: Schema.optional(Schema.String),
	type: Schema.optional(TemplateType),
	amount: Schema.optional(Amount),
	currency: Schema.optional(Schema.String.check(Schema.isMinLength(3), Schema.isMaxLength(3))),
	note: Schema.optional(Schema.NullOr(Schema.String)),
	sortOrder: Schema.optional(Schema.Number),
})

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

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })

export const handleListTemplates = (userId: UserId) =>
	Repo.listTemplates(userId).pipe(Effect.map((templates) => json({ templates })))

export const handleCreateTemplate = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, CreateTemplateInput)
		return json({ template: yield* Repo.createTemplate(userId, input) }, 201)
	})

export const handleUpdateTemplate = (userId: UserId, id: string, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateTemplateInput)
		return json({ template: yield* Repo.updateTemplate(userId, id, input) })
	})

export const handleDeleteTemplate = (userId: UserId, id: string) =>
	Repo.deleteTemplate(userId, id).pipe(Effect.map((result) => json(result)))

export const handleRestoreTemplate = (userId: UserId, id: string) =>
	Repo.restoreTemplate(userId, id).pipe(Effect.map((result) => json(result)))

export const handleLogTemplate = (userId: UserId, id: string) =>
	Repo.logTemplate(userId, id).pipe(Effect.map((transaction) => json({ transaction }, 201)))
