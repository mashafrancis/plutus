/**
 * Budgets Repository
 *
 * Overall and per-category budgets with rollover and status.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, Budget, BudgetPeriod } from "@plutus/db/schema"
import { isDateOnly } from "@plutus/db/period"
import { DatabaseError, NotFoundError, ValidationError } from "../lib/errors.js"
import { requireOwned, isUuid } from "../lib/ownership.js"
import { getUserSettings } from "./user.js"
import {
	budgetPeriodContaining,
	budgetStatus,
	carryIn,
	rolloverChange,
	type BudgetExpense,
	type BudgetStatus,
} from "./budget-calc.js"

export interface CreateBudgetInput {
	readonly categoryId?: string | null
	readonly amount: number
	readonly currency?: string
	readonly period: BudgetPeriod
	readonly resetAnchor?: string
	readonly accountIds?: ReadonlyArray<string> | null
	readonly rolloverEnabled?: boolean
	readonly sortOrder?: number
}

export interface UpdateBudgetInput {
	readonly categoryId?: string | null
	readonly amount?: number
	readonly currency?: string
	readonly period?: BudgetPeriod
	readonly resetAnchor?: string
	readonly accountIds?: ReadonlyArray<string> | null
	readonly rolloverEnabled?: boolean
	readonly sortOrder?: number
}

const dbError = (operation: string) => (e: unknown) => new DatabaseError({ operation, message: String(e) })

const dateOnly = (value: unknown): string =>
	value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10)

const mapRow = (row: Record<string, unknown>): Budget => ({
	id: String(row.id),
	userId: row.user_id as UserId,
	categoryId: row.category_id ? (String(row.category_id) as Budget["categoryId"]) : null,
	amount: Number(row.amount),
	currency: String(row.currency),
	period: row.period as BudgetPeriod,
	resetAnchor: dateOnly(row.reset_anchor),
	accountIds: Array.isArray(row.account_ids) ? (row.account_ids as string[]) : null,
	rolloverEnabled: row.rollover_enabled === true,
	rolloverBalance: Number(row.rollover_balance ?? 0),
	rolloverAnchor: row.rollover_anchor ? dateOnly(row.rollover_anchor) : null,
	sortOrder: Number(row.sort_order ?? 0),
	createdAt: new Date(row.created_at as string),
	updatedAt: new Date(row.updated_at as string),
})

const dayIn = (value: unknown, tzOffset: number): string => {
	const date = value instanceof Date ? value : new Date(String(value))
	return new Date(date.getTime() - tzOffset * 60_000).toISOString().slice(0, 10)
}

const checkAccounts = (userId: UserId, ids: ReadonlyArray<string> | null | undefined) =>
	Effect.gen(function* () {
		for (const id of ids ?? []) yield* requireOwned(userId, "accounts", id)
	})

const checkDuplicate = (userId: UserId, categoryId: string | null, exceptId?: string) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT id FROM budgets
			WHERE user_id = ${userId}
				AND deleted_at IS NULL
				AND category_id IS NOT DISTINCT FROM ${categoryId}::uuid
				AND (${exceptId ?? null}::uuid IS NULL OR id <> ${exceptId ?? null}::uuid)
			LIMIT 1
		`.pipe(Effect.mapError(dbError("checkDuplicateBudget")))
		if (rows.length > 0) {
			return yield* Effect.fail(
				new ValidationError({
					field: "categoryId",
					message: categoryId ? "This category already has a budget" : "An overall budget already exists",
				}),
			)
		}
	})

export const listBudgets = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM budgets
			WHERE user_id = ${userId} AND deleted_at IS NULL
			ORDER BY category_id IS NOT NULL, sort_order, created_at
		`.pipe(Effect.mapError(dbError("listBudgets")))
		return rows.map(mapRow)
	})

export const getBudget = (userId: UserId, id: string) =>
	Effect.gen(function* () {
		if (!isUuid(id)) return yield* Effect.fail(new NotFoundError({ resource: "Budget", id }))
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM budgets WHERE id = ${id} AND user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError(dbError("getBudget")))
		if (rows.length === 0) return yield* Effect.fail(new NotFoundError({ resource: "Budget", id }))
		return mapRow(rows[0] as Record<string, unknown>)
	})

const anchorFor = (value: string | undefined, fallback: string): string =>
	value && isDateOnly(value) ? value : fallback

export const createBudget = (userId: UserId, input: CreateBudgetInput, today: string) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const categoryId = input.categoryId || null
		yield* requireOwned(userId, "categories", categoryId)
		yield* checkAccounts(userId, input.accountIds)
		yield* checkDuplicate(userId, categoryId)
		const settings = yield* getUserSettings(userId)
		const resetAnchor = anchorFor(input.resetAnchor, today)
		const rolloverEnabled = input.rolloverEnabled === true
		const rolloverAnchor = rolloverEnabled
			? budgetPeriodContaining(input.period, today, resetAnchor).start
			: null
		const rows = yield* sql`
			INSERT INTO budgets (
				user_id, category_id, amount, currency, period, reset_anchor, account_ids,
				rollover_enabled, rollover_balance, rollover_anchor, sort_order
			)
			VALUES (
				${userId}, ${categoryId}, ${input.amount}, ${input.currency ?? settings.baseCurrency},
				${input.period}, ${resetAnchor}, ${input.accountIds && input.accountIds.length > 0 ? [...input.accountIds] : null},
				${rolloverEnabled}, 0, ${rolloverAnchor}, ${input.sortOrder ?? 0}
			)
			RETURNING *
		`.pipe(Effect.mapError(dbError("createBudget")))
		return mapRow(rows[0] as Record<string, unknown>)
	})

const expensesFor = (
	userId: UserId,
	budget: Pick<Budget, "categoryId" | "accountIds">,
	tzOffset: number,
) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const accounts = budget.accountIds && budget.accountIds.length > 0 ? [...budget.accountIds] : null
		const rows = yield* sql`
			SELECT date, converted_amount
			FROM transactions
			WHERE user_id = ${userId}
				AND deleted_at IS NULL
				AND type = 'expense'
				AND (${budget.categoryId}::uuid IS NULL OR category_id = ${budget.categoryId}::uuid)
				AND (${accounts}::uuid[] IS NULL OR account_id = ANY(${accounts}::uuid[]))
		`.pipe(Effect.mapError(dbError("budgetExpenses")))
		return rows.map(
			(row): BudgetExpense => ({
				date: dayIn(row.date, tzOffset),
				amount: Number(row.converted_amount),
			}),
		)
	})

export const updateBudget = (userId: UserId, id: string, input: UpdateBudgetInput, today: string, tzOffset: number) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const existing = yield* getBudget(userId, id)
		const categoryId = input.categoryId === undefined ? existing.categoryId : input.categoryId || null
		if (input.categoryId !== undefined) yield* requireOwned(userId, "categories", categoryId)
		if (input.accountIds !== undefined) yield* checkAccounts(userId, input.accountIds)
		if (categoryId !== existing.categoryId) yield* checkDuplicate(userId, categoryId, id)

		const amount = input.amount ?? existing.amount
		const period = input.period ?? existing.period
		const resetAnchor = anchorFor(input.resetAnchor, existing.resetAnchor)
		const enabled = input.rolloverEnabled ?? existing.rolloverEnabled
		const change = rolloverChange({
			wasEnabled: existing.rolloverEnabled,
			isEnabled: enabled,
			isNew: false,
			typeChanged: period !== existing.period,
			categoryChanged: categoryId !== existing.categoryId,
			amountChanged: amount !== existing.amount,
			startChanged: resetAnchor !== existing.resetAnchor,
		})

		let rolloverEnabled = existing.rolloverEnabled
		let rolloverBalance = existing.rolloverBalance
		let rolloverAnchor = existing.rolloverAnchor
		const currentStart = budgetPeriodContaining(period, today, resetAnchor).start
		if (change === "start" || change === "reset") {
			rolloverEnabled = true
			rolloverAnchor = currentStart
			rolloverBalance = 0
		} else if (change === "stop") {
			rolloverEnabled = false
			rolloverAnchor = null
			rolloverBalance = 0
		} else if (change === "lockIn") {
			// Keep what carried into the current period under the old settings.
			const expenses = yield* expensesFor(userId, existing, tzOffset)
			const oldStart = budgetPeriodContaining(existing.period, today, existing.resetAnchor).start
			rolloverBalance =
				carryIn(
					{
						amount: existing.amount,
						period: existing.period,
						resetAnchor: existing.resetAnchor,
						rolloverEnabled: existing.rolloverEnabled,
						rolloverBalance: existing.rolloverBalance,
						rolloverAnchor: existing.rolloverAnchor,
					},
					oldStart,
					expenses.filter((expense) => expense.date <= today),
				) ?? 0
			rolloverEnabled = true
			rolloverAnchor = currentStart
		}

		const accountIds =
			input.accountIds === undefined
				? existing.accountIds
				: input.accountIds && input.accountIds.length > 0
					? [...input.accountIds]
					: null

		const rows = yield* sql`
			UPDATE budgets SET
				category_id = ${categoryId},
				amount = ${amount},
				currency = ${input.currency ?? existing.currency},
				period = ${period},
				reset_anchor = ${resetAnchor},
				account_ids = ${accountIds ? [...accountIds] : null},
				rollover_enabled = ${rolloverEnabled},
				rollover_balance = ${rolloverBalance},
				rollover_anchor = ${rolloverAnchor},
				sort_order = ${input.sortOrder ?? existing.sortOrder}
			WHERE id = ${id} AND user_id = ${userId} AND deleted_at IS NULL
			RETURNING *
		`.pipe(Effect.mapError(dbError("updateBudget")))
		return mapRow(rows[0] as Record<string, unknown>)
	})

export const deleteBudget = (userId: UserId, id: string) =>
	Effect.gen(function* () {
		yield* getBudget(userId, id)
		const sql = yield* PgClient.PgClient
		yield* sql`
			UPDATE budgets SET deleted_at = NOW(), updated_at = NOW()
			WHERE id = ${id} AND user_id = ${userId} AND deleted_at IS NULL
		`.pipe(Effect.mapError(dbError("deleteBudget")))
		return { success: true }
	})

export const restoreBudget = (userId: UserId, id: string) =>
	Effect.gen(function* () {
		if (!isUuid(id)) return yield* Effect.fail(new NotFoundError({ resource: "Budget", id }))
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM budgets WHERE id = ${id} AND user_id = ${userId}
		`.pipe(Effect.mapError(dbError("restoreBudget")))
		if (rows.length === 0) return yield* Effect.fail(new NotFoundError({ resource: "Budget", id }))
		const budget = mapRow(rows[0] as Record<string, unknown>)
		if (rows[0] && (rows[0] as { deleted_at?: unknown }).deleted_at == null) return { success: true }
		if (budget.categoryId) yield* requireOwned(userId, "categories", budget.categoryId)
		yield* checkDuplicate(userId, budget.categoryId, id)
		yield* sql`
			UPDATE budgets SET deleted_at = NULL, updated_at = NOW()
			WHERE id = ${id} AND user_id = ${userId}
		`.pipe(Effect.mapError(dbError("restoreBudget")))
		return { success: true }
	})

export const reorderBudgets = (userId: UserId, ids: ReadonlyArray<string>) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		yield* sql
			.withTransaction(
				Effect.gen(function* () {
					for (const [index, id] of ids.entries()) {
						if (!isUuid(id)) continue
						yield* sql`UPDATE budgets SET sort_order = ${index} WHERE id = ${id} AND user_id = ${userId} AND deleted_at IS NULL`
					}
				}),
			)
			.pipe(Effect.mapError(dbError("reorderBudgets")))
		return yield* listBudgets(userId)
	})

export interface BudgetStatusEntry extends BudgetStatus {
	readonly budget: Budget
	readonly category: { id: string; name: string; icon: string; color: string } | null
	readonly currency: string
}

const ratesFor = (base: string) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT DISTINCT ON (base_currency, target_currency) base_currency, target_currency, rate
			FROM exchange_rates
			ORDER BY base_currency, target_currency, timestamp DESC
		`.pipe(Effect.mapError(dbError("budgetRates")))
		const rates = new Map<string, number>()
		for (const row of rows) rates.set(`${String(row.base_currency)}>${String(row.target_currency)}`, Number(row.rate))
		return (amount: number, currency: string): number => {
			if (!currency || currency === base) return amount
			const direct = rates.get(`${currency}>${base}`)
			if (direct) return amount * direct
			const reverse = rates.get(`${base}>${currency}`)
			if (reverse) return amount / reverse
			return amount
		}
	})

export const getBudgetStatuses = (
	userId: UserId,
	options: { readonly today: string; readonly tzOffset: number; readonly anchor?: string },
) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const [budgets, settings, categories] = yield* Effect.all([
			listBudgets(userId),
			getUserSettings(userId),
			sql`SELECT id, name, icon, color FROM categories WHERE user_id = ${userId} AND deleted_at IS NULL`.pipe(
				Effect.mapError(dbError("budgetCategories")),
			),
		])
		const toBase = yield* ratesFor(settings.baseCurrency)
		const categoryById = new Map(categories.map((row) => [String(row.id), row]))
		const statuses: BudgetStatusEntry[] = []
		for (const budget of budgets) {
			const expenses = yield* expensesFor(userId, budget, options.tzOffset)
			const created = dayIn(budget.createdAt, options.tzOffset)
			const status = budgetStatus(
				{
					amount: toBase(budget.amount, budget.currency),
					period: budget.period,
					resetAnchor: budget.resetAnchor,
					rolloverEnabled: budget.rolloverEnabled,
					rolloverBalance: toBase(budget.rolloverBalance, budget.currency),
					rolloverAnchor: budget.rolloverAnchor,
				},
				expenses,
				options.today,
				options.anchor && isDateOnly(options.anchor) ? options.anchor : options.today,
			)
			const category = budget.categoryId ? categoryById.get(budget.categoryId) : undefined
			statuses.push({
				...status,
				history: status.history.filter((item) => item.end > created),
				budget,
				category: category
					? {
							id: String(category.id),
							name: String(category.name),
							icon: String(category.icon),
							color: String(category.color),
						}
					: null,
				currency: settings.baseCurrency,
			})
		}
		return { currency: settings.baseCurrency, budgets: statuses }
	})
