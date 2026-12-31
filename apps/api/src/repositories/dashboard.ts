/**
 * Dashboard Repository
 * 
 * Aggregated summary queries for the dashboard.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId } from "@plutus/db/schema"
import { DatabaseError } from "../lib/errors.js"
import { getAccountsSummary } from "./accounts.js"
import { getTransactionsSummary, getSpendingByCategory, getCashflow } from "./transactions.js"
import { getUpcomingRenewals } from "./subscriptions.js"
import { getInvestmentsSummary, getPortfolioHistory } from "./investments.js"
import { getGoalsSummary } from "./goals.js"

export const getDashboardSummary = (userId: UserId, dateRange = 30) =>
	Effect.gen(function* () {
		const endDate = new Date()
		const startDate = new Date()
		startDate.setDate(startDate.getDate() - dateRange)
		const startDateStr = startDate.toISOString()
		const endDateStr = endDate.toISOString()

		const prevStartDate = new Date(startDate)
		prevStartDate.setDate(prevStartDate.getDate() - dateRange)
		const prevStartDateStr = prevStartDate.toISOString()

		const [
			accountsSummary,
			transactionsSummary,
			prevTransactionsSummary,
			upcomingRenewals,
			investmentsSummary,
			goalsSummary,
		] = yield* Effect.all([
			getAccountsSummary(userId),
			getTransactionsSummary(userId, startDateStr, endDateStr),
			getTransactionsSummary(userId, prevStartDateStr, startDateStr),
			getUpcomingRenewals(userId, 7),
			getInvestmentsSummary(userId),
			getGoalsSummary(userId),
		])

		const totalBalance = accountsSummary.total.totalBalance
		const totalInvestments = investmentsSummary.total.currentValue

		const netWorth = totalBalance + totalInvestments

		const prevIncome = prevTransactionsSummary.income
		const prevExpense = prevTransactionsSummary.expense
		const prevNet = prevIncome - prevExpense
		const currentNet = transactionsSummary.income - transactionsSummary.expense

		const netWorthChange = currentNet - prevNet
		const netWorthChangePercent = prevNet !== 0 ? ((currentNet - prevNet) / Math.abs(prevNet)) * 100 : 0

		return {
			netWorth,
			netWorthChange,
			netWorthChangePercent,
			totalIncome: transactionsSummary.income,
			totalExpenses: transactionsSummary.expense,
			previousIncome: prevIncome,
			previousExpenses: prevExpense,
			incomeChangePercent: prevIncome !== 0 ? ((transactionsSummary.income - prevIncome) / Math.abs(prevIncome)) * 100 : null,
			expenseChangePercent: prevExpense !== 0 ? ((transactionsSummary.expense - prevExpense) / Math.abs(prevExpense)) * 100 : null,
			totalSavings: totalBalance,
			totalInvestments,
			upcomingSubscriptions: upcomingRenewals.length,
			activeGoals: goalsSummary.activeCount,
			accountsCount: accountsSummary.total.count,
			goalsProgress: goalsSummary.overallProgress,
			investmentGainLoss: investmentsSummary.total.gainLoss,
			investmentGainLossPercent: investmentsSummary.total.gainLossPercent,
		}
	})

export const getDashboardCharts = (userId: UserId, dateRange = 30) =>
	Effect.gen(function* () {
		const endDate = new Date()
		const startDate = new Date()
		startDate.setDate(startDate.getDate() - dateRange)
		const startDateStr = startDate.toISOString()
		const endDateStr = endDate.toISOString()

		const [cashflow, spendingByCategory, portfolioHistory, upcomingRenewals] = yield* Effect.all([
			getCashflow(userId, startDateStr, endDateStr, dateRange <= 7 ? "day" : dateRange <= 60 ? "week" : "month"),
			getSpendingByCategory(userId, startDateStr, endDateStr),
			getPortfolioHistory(userId, dateRange),
			getUpcomingRenewals(userId, 14),
		])

		return {
			cashflow,
			spendingByCategory,
			portfolioHistory,
			upcomingRenewals,
		}
	})

export const getRecentTransactions = (userId: UserId, limit = 10) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = yield* sql`
			SELECT 
				t.*,
				c.name as category_name,
				c.icon as category_icon,
				c.color as category_color,
				a.name as account_name
			FROM transactions t
			JOIN categories c ON t.category_id = c.id AND c.user_id = t.user_id
			JOIN accounts a ON t.account_id = a.id AND a.user_id = t.user_id
			WHERE t.user_id = ${userId} AND t.deleted_at IS NULL
			ORDER BY t.date DESC, t.created_at DESC
			LIMIT ${limit}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getRecentTransactions", message: String(e) })))

		return rows.map((r) => ({
			id: r.id as string,
			type: r.type as string,
			amount: Number(r.amount),
			currency: r.currency as string,
			description: r.description as string,
			date: new Date(r.date as string),
			categoryName: r.category_name as string,
			categoryIcon: r.category_icon as string,
			categoryColor: r.category_color as string,
			accountName: r.account_name as string,
		}))
	})
