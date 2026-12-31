/**
 * Insights Repository
 *
 * Loads the rows Insights needs and hands them to the pure calculations.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId } from "@plutus/db/schema"
import { isDateOnly, toDateOnly, type PeriodKind } from "@plutus/db/period"
import { DatabaseError, ValidationError } from "../lib/errors.js"
import { getUserSettings } from "./user.js"
import { getInvestmentsSummary } from "./investments.js"
import {
	buildCashflow,
	buildInsights,
	type InsightAccount,
	type InsightGoal,
	type InsightSubscription,
	type InsightTransaction,
	type InsightsView,
} from "./insights-calc.js"

export interface InsightsQuery {
	readonly kind: PeriodKind
	readonly anchor?: string
	readonly end?: string
	readonly today?: string
	readonly tzOffset: number
	readonly accountId: string | null
	readonly view: InsightsView
}

const dbError = (operation: string) => (e: unknown) =>
	new DatabaseError({ operation, message: String(e) })

const dayIn = (value: unknown, tzOffset: number): string => {
	const date = value instanceof Date ? value : new Date(String(value))
	return new Date(date.getTime() - tzOffset * 60_000).toISOString().slice(0, 10)
}

const loadRows = (userId: UserId, tzOffset: number) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const settings = yield* getUserSettings(userId)
		const base = settings.baseCurrency

		const [transactionRows, accountRows, subscriptionRows, goalRows, rateRows, investments] = yield* Effect.all([
			sql`
				SELECT
					t.id, t.account_id, t.to_account_id, t.category_id, t.type, t.converted_amount,
					t.description, t.date, t.subscription_id,
					c.name AS category_name, c.icon AS category_icon, c.color AS category_color,
					a.name AS account_name,
					ta.name AS to_account_name, ta.type AS to_account_type
				FROM transactions t
				LEFT JOIN categories c ON c.id = t.category_id AND c.user_id = t.user_id
				LEFT JOIN accounts a ON a.id = t.account_id AND a.user_id = t.user_id
				LEFT JOIN accounts ta ON ta.id = t.to_account_id AND ta.user_id = t.user_id
				WHERE t.user_id = ${userId} AND t.deleted_at IS NULL
				ORDER BY t.date ASC
			`,
			sql`
				SELECT id, name, type, currency, balance, is_archived
				FROM accounts
				WHERE user_id = ${userId} AND deleted_at IS NULL
			`,
			sql`
				SELECT id, name, account_id, category_id, amount, currency, frequency, interval_count,
					next_renewal_date, status
				FROM subscriptions
				WHERE user_id = ${userId} AND deleted_at IS NULL
			`,
			sql`
				SELECT id, name, kind, target_amount, current_amount, target_date, created_at,
					monthly_amount, interest_rate, paused, is_completed
				FROM goals
				WHERE user_id = ${userId} AND deleted_at IS NULL
			`,
			sql`
				SELECT DISTINCT ON (base_currency, target_currency) base_currency, target_currency, rate
				FROM exchange_rates
				ORDER BY base_currency, target_currency, timestamp DESC
			`,
			getInvestmentsSummary(userId),
		]).pipe(Effect.mapError(dbError("loadInsights")))

		const rates = new Map<string, number>()
		for (const row of rateRows) {
			rates.set(`${String(row.base_currency)}>${String(row.target_currency)}`, Number(row.rate))
		}
		const toBase = (amount: number, currency: string): number => {
			if (!currency || currency === base) return amount
			const direct = rates.get(`${currency}>${base}`)
			if (direct) return amount * direct
			const reverse = rates.get(`${base}>${currency}`)
			if (reverse) return amount / reverse
			return amount
		}

		const transactions: InsightTransaction[] = transactionRows.map((row) => ({
			id: String(row.id),
			accountId: String(row.account_id),
			toAccountId: row.to_account_id ? String(row.to_account_id) : null,
			categoryId: String(row.category_id),
			categoryName: String(row.category_name ?? "Uncategorised"),
			categoryIcon: String(row.category_icon ?? ""),
			categoryColor: String(row.category_color ?? "#94a3b8"),
			accountName: String(row.account_name ?? "Account"),
			toAccountName: row.to_account_name ? String(row.to_account_name) : null,
			toAccountType: row.to_account_type ? String(row.to_account_type) : null,
			type: row.type as InsightTransaction["type"],
			amount: Number(row.converted_amount),
			description: String(row.description),
			date: dayIn(row.date, tzOffset),
			subscriptionId: row.subscription_id ? String(row.subscription_id) : null,
		}))

		const accounts: InsightAccount[] = accountRows.map((row) => ({
			id: String(row.id),
			name: String(row.name),
			type: String(row.type),
			balance: toBase(Number(row.balance), String(row.currency)),
			archived: row.is_archived === true,
		}))

		const subscriptions: InsightSubscription[] = subscriptionRows.map((row) => ({
			id: String(row.id),
			name: String(row.name),
			accountId: String(row.account_id),
			categoryId: String(row.category_id),
			amount: toBase(Number(row.amount), String(row.currency)),
			frequency: row.frequency as InsightSubscription["frequency"],
			intervalCount: Math.max(1, Number(row.interval_count ?? 1)),
			nextRenewalDate: dayIn(row.next_renewal_date, tzOffset),
			status: String(row.status),
		}))

		const goals: InsightGoal[] = goalRows.map((row) => ({
			id: String(row.id),
			name: String(row.name),
			kind: row.kind === "debt" ? "debt" : "savings",
			targetAmount: Number(row.target_amount),
			currentAmount: Number(row.current_amount),
			targetDate: row.target_date ? dayIn(row.target_date, tzOffset) : null,
			createdAt: dayIn(row.created_at, tzOffset),
			monthlyAmount: row.monthly_amount === null || row.monthly_amount === undefined ? null : Number(row.monthly_amount),
			interestRate: row.interest_rate === null || row.interest_rate === undefined ? null : Number(row.interest_rate),
			paused: row.paused === true,
			completed: row.is_completed === true,
		}))

		return {
			settings,
			transactions,
			accounts,
			subscriptions,
			goals,
			investmentsValue: investments.total.currentValue,
			currency: base,
		}
	})

const todayFor = (query: { today?: string; tzOffset: number }): string => {
	if (query.today && isDateOnly(query.today)) return query.today
	return dayIn(new Date(), query.tzOffset)
}

export const getInsights = (userId: UserId, query: InsightsQuery) =>
	Effect.gen(function* () {
		const rows = yield* loadRows(userId, query.tzOffset)
		const today = todayFor(query)
		const anchor = query.anchor && isDateOnly(query.anchor) ? query.anchor : today
		if (query.accountId && !rows.accounts.some((account) => account.id === query.accountId)) {
			return yield* Effect.fail(new ValidationError({ field: "accountId", message: "Unknown account" }))
		}
		return buildInsights({
			kind: query.kind,
			anchor,
			customEnd: query.end && isDateOnly(query.end) ? query.end : undefined,
			today,
			settings: {
				firstWeekday: rows.settings.firstWeekday,
				firstDayOfMonth: rows.settings.firstDayOfMonth,
			},
			accountId: query.accountId,
			view: query.view,
			transactions: rows.transactions,
			accounts: rows.accounts,
			subscriptions: rows.subscriptions,
			goals: rows.goals,
			investmentsValue: rows.investmentsValue,
			currency: rows.currency,
		})
	})

export const getInsightsCashflow = (
	userId: UserId,
	query: {
		readonly kind: PeriodKind
		readonly anchor?: string
		readonly today?: string
		readonly tzOffset: number
		readonly accountId: string | null
		readonly periods: number
	},
) =>
	Effect.gen(function* () {
		const rows = yield* loadRows(userId, query.tzOffset)
		const today = todayFor(query)
		return {
			currency: rows.currency,
			points: buildCashflow({
				kind: query.kind,
				anchor: query.anchor && isDateOnly(query.anchor) ? query.anchor : today,
				count: Math.max(1, Math.min(36, Math.trunc(query.periods) || 12)),
				settings: {
					firstWeekday: rows.settings.firstWeekday,
					firstDayOfMonth: rows.settings.firstDayOfMonth,
				},
				transactions: rows.transactions,
				accountId: query.accountId,
				today,
			}),
		}
	})

export { toDateOnly }
