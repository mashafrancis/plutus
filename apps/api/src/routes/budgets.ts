/**
 * Budgets API Routes
 *
 * GET    /api/budgets
 * POST   /api/budgets
 * PUT    /api/budgets/:id
 * DELETE /api/budgets/:id
 * PUT    /api/budgets/order
 * GET    /api/budgets/status?today&tzOffset&anchor
 */
import { Effect, Schema } from "effect"
import type { UserId } from "@plutus/db/schema"
import { BudgetPeriod } from "@plutus/db/schema"
import { isDateOnly, toDateOnly } from "@plutus/db/period"
import * as Repo from "../repositories/budgets.js"
import { ValidationError } from "../lib/errors.js"

const Amount = Schema.Number.check(Schema.isGreaterThanOrEqualTo(0))
const DateField = Schema.String.check(
	Schema.makeFilter((value) => isDateOnly(value) || "Expected a date as YYYY-MM-DD"),
)
const AccountIds = Schema.NullOr(Schema.Array(Schema.String))

export const CreateBudgetInput = Schema.Struct({
	categoryId: Schema.optional(Schema.NullOr(Schema.String)),
	amount: Amount,
	currency: Schema.optional(Schema.String.check(Schema.isMinLength(3), Schema.isMaxLength(3))),
	period: BudgetPeriod,
	resetAnchor: Schema.optional(DateField),
	accountIds: Schema.optional(AccountIds),
	rolloverEnabled: Schema.optional(Schema.Boolean),
	sortOrder: Schema.optional(Schema.Number),
})

export const UpdateBudgetInput = Schema.Struct({
	categoryId: Schema.optional(Schema.NullOr(Schema.String)),
	amount: Schema.optional(Amount),
	currency: Schema.optional(Schema.String.check(Schema.isMinLength(3), Schema.isMaxLength(3))),
	period: Schema.optional(BudgetPeriod),
	resetAnchor: Schema.optional(DateField),
	accountIds: Schema.optional(AccountIds),
	rolloverEnabled: Schema.optional(Schema.Boolean),
	sortOrder: Schema.optional(Schema.Number),
})

const OrderInput = Schema.Struct({ ids: Schema.Array(Schema.String) })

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

const tzOffsetOf = (url: URL): number => {
	const offset = Number(url.searchParams.get("tzOffset") ?? 0)
	return Number.isFinite(offset) && Math.abs(offset) <= 14 * 60 ? offset : 0
}

const todayOf = (url: URL): string => {
	const today = url.searchParams.get("today")
	if (today && isDateOnly(today)) return today
	const offset = tzOffsetOf(url)
	return new Date(Date.now() - offset * 60_000).toISOString().slice(0, 10) || toDateOnly(new Date())
}

export const handleListBudgets = (userId: UserId) =>
	Repo.listBudgets(userId).pipe(Effect.map((budgets) => json({ budgets })))

export const handleCreateBudget = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, CreateBudgetInput)
		const url = new URL(request.url)
		const budget = yield* Repo.createBudget(userId, input, todayOf(url))
		return json({ budget }, 201)
	})

export const handleUpdateBudget = (userId: UserId, id: string, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, UpdateBudgetInput)
		const url = new URL(request.url)
		const budget = yield* Repo.updateBudget(userId, id, input, todayOf(url), tzOffsetOf(url))
		return json({ budget })
	})

export const handleDeleteBudget = (userId: UserId, id: string) =>
	Repo.deleteBudget(userId, id).pipe(Effect.map((result) => json(result)))

export const handleRestoreBudget = (userId: UserId, id: string) =>
	Repo.restoreBudget(userId, id).pipe(Effect.map((result) => json(result)))

export const handleReorderBudgets = (userId: UserId, request: Request) =>
	Effect.gen(function* () {
		const input = yield* parseBody(request, OrderInput)
		const budgets = yield* Repo.reorderBudgets(userId, input.ids)
		return json({ budgets })
	})

export const handleGetBudgetStatus = (userId: UserId, url: URL) =>
	Repo.getBudgetStatuses(userId, {
		today: todayOf(url),
		tzOffset: tzOffsetOf(url),
		anchor: url.searchParams.get("anchor") ?? undefined,
	}).pipe(Effect.map((status) => json(status)))
