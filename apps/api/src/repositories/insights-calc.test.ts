import { describe, expect, it } from "vitest"
import {
	buildCashflow,
	buildInsights,
	forecastSpending,
	goalPace,
	percentChange,
	type InsightTransaction,
	type InsightsInput,
} from "./insights-calc.js"
import { resolvePeriod } from "@plutus/db/period"

let counter = 0
const tx = (overrides: Partial<InsightTransaction>): InsightTransaction => ({
	id: `tx-${(counter += 1)}`,
	accountId: "acc-1",
	toAccountId: null,
	categoryId: "food",
	categoryName: "Food",
	categoryIcon: "🍔",
	categoryColor: "#279AF4",
	accountName: "Main",
	toAccountName: null,
	toAccountType: null,
	type: "expense",
	amount: 10,
	description: "Lunch",
	date: "2026-12-05",
	subscriptionId: null,
	...overrides,
})

const input = (overrides: Partial<InsightsInput> = {}): InsightsInput => ({
	kind: "month",
	anchor: "2026-11-15",
	today: "2026-12-22",
	settings: { firstWeekday: 1, firstDayOfMonth: 1 },
	accountId: null,
	view: "expense",
	transactions: [],
	accounts: [
		{ id: "acc-1", name: "Main", type: "checking", balance: 1000, archived: false },
		{ id: "acc-2", name: "Savings", type: "savings", balance: 500, archived: false },
	],
	subscriptions: [],
	goals: [],
	investmentsValue: 0,
	currency: "KES",
	...overrides,
})

describe("buildInsights", () => {
	const transactions = [
		tx({ date: "2026-11-02", amount: 100 }),
		tx({ date: "2026-11-10", amount: 50, categoryId: "transport", categoryName: "Transport" }),
		tx({ date: "2026-11-20", amount: 400, type: "income", categoryId: "pay", categoryName: "Paycheck" }),
		tx({ date: "2026-11-21", amount: 75, type: "transfer", toAccountId: "acc-2", toAccountType: "savings", toAccountName: "Savings" }),
		tx({ date: "2026-10-05", amount: 100 }),
		tx({ date: "2026-12-01", amount: 999 }),
	]

	it("totals spending, income, transfers and net for the period", () => {
		const result = buildInsights(input({ transactions }))
		expect(result.period.start).toBe("2026-11-01")
		expect(result.totals).toMatchObject({ spent: 150, income: 400, transfers: 75, net: 250 })
		expect(result.savingsRate).toBe(62.5)
	})

	it("compares with the previous period", () => {
		const result = buildInsights(input({ transactions }))
		expect(result.previousTotals.spent).toBe(100)
		expect(result.comparison.percent).toBe(50)
		expect(result.comparison.previousLabel).toBe("October 2026")
	})

	it("puts spending into seven-day bars and averages per bar", () => {
		const result = buildInsights(input({ transactions }))
		expect(result.buckets.map((bucket) => bucket.value)).toEqual([100, 50, 0, 0, 0])
		expect(result.average).toBe(35)
	})

	it("breaks spending down by category with change against the previous period", () => {
		const result = buildInsights(input({ transactions }))
		expect(result.categories.map((category) => [category.name, category.amount, category.percentage])).toEqual([
			["Food", 100, 66.67],
			["Transport", 50, 33.33],
		])
		expect(result.categories[0]?.changePercent).toBe(0)
		expect(result.categories[0]?.buckets[0]?.value).toBe(100)
	})

	it("lists the largest expenses and spending by account", () => {
		const result = buildInsights(input({ transactions }))
		expect(result.largest[0]?.amount).toBe(100)
		expect(result.byAccount).toEqual([{ accountId: "acc-1", name: "Main", amount: 150, percentage: 100, count: 2 }])
	})

	it("reports money set aside into savings as a share of income", () => {
		const result = buildInsights(input({ transactions }))
		expect(result.setAside).toEqual({ amount: 75, percentOfIncome: 18.75 })
	})

	it("limits results to one account and splits its transfers", () => {
		const result = buildInsights(input({ transactions, accountId: "acc-2", view: "transfer" }))
		expect(result.totals.transfersIn).toBe(75)
		expect(result.totals.spent).toBe(0)
		expect(result.transfers.buckets.reduce((sum, bucket) => sum + bucket.incoming, 0)).toBe(75)
	})

	it("builds the income view", () => {
		const result = buildInsights(input({ transactions, view: "income" }))
		expect(result.buckets.reduce((sum, bucket) => sum + bucket.value, 0)).toBe(400)
		expect(result.categories[0]?.name).toBe("Paycheck")
	})

	it("works back the balance line from the current balances", () => {
		const result = buildInsights(input({ transactions }))
		expect(result.netWorth.current).toBe(1500)
		expect(result.netWorth.series).toHaveLength(31)
		expect(result.netWorth.series.at(-1)).toBe(1500 + 999)
	})

	it("compares a period in progress with the same days of the previous period", () => {
		const result = buildInsights(
			input({
				anchor: "2026-12-10",
				transactions: [tx({ date: "2026-12-03", amount: 30 }), tx({ date: "2026-11-03", amount: 20 }), tx({ date: "2026-11-28", amount: 500 })],
			}),
		)
		expect(result.period.isCurrent).toBe(true)
		expect(result.comparison.previous).toBe(20)
		expect(result.comparison.percent).toBe(50)
	})

	it("does not compare custom ranges", () => {
		const result = buildInsights(input({ kind: "custom", anchor: "2026-11-01", customEnd: "2026-11-30", transactions }))
		expect(result.comparison.compares).toBe(false)
		expect(result.comparison.percent).toBeNull()
	})

	it("totals recurring subscriptions per month and per year", () => {
		const result = buildInsights(
			input({
				subscriptions: [
					{ id: "s1", name: "Music", accountId: "acc-1", categoryId: "food", amount: 10, frequency: "monthly", intervalCount: 1, nextRenewalDate: "2027-01-01", status: "active" },
					{ id: "s2", name: "Cloud", accountId: "acc-1", categoryId: "food", amount: 120, frequency: "yearly", intervalCount: 1, nextRenewalDate: "2027-03-01", status: "active" },
					{ id: "s3", name: "Old", accountId: "acc-1", categoryId: "food", amount: 99, frequency: "monthly", intervalCount: 1, nextRenewalDate: "2027-01-01", status: "cancelled" },
				],
			}),
		)
		expect(result.recurring.monthly).toBe(20)
		expect(result.recurring.yearly).toBe(240)
		expect(result.recurring.items).toHaveLength(2)
	})
})

describe("forecastSpending", () => {
	it("projects discretionary spending and adds scheduled charges", () => {
		const period = resolvePeriod("month", "2026-12-10")
		const expenses = [
			tx({ date: "2026-12-01", amount: 100 }),
			tx({ date: "2026-12-05", amount: 100 }),
			tx({ date: "2026-12-10", amount: 20, subscriptionId: "sub" }),
		]
		const forecast = forecastSpending({
			period,
			today: "2026-12-10",
			expenses,
			firstDay: "2026-01-01",
			subscriptions: [
				{ id: "sub", name: "Rent", accountId: "acc-1", categoryId: "food", amount: 300, frequency: "monthly", intervalCount: 1, nextRenewalDate: "2026-12-28", status: "active" },
			],
			accountId: null,
		})
		// 220 spent + (200 / 10 days) * 21 days left + 300 scheduled
		expect(forecast).toBe(940)
	})

	it("skips periods that are over and periods with too little data", () => {
		expect(
			forecastSpending({
				period: resolvePeriod("month", "2026-11-10"),
				today: "2026-12-10",
				expenses: [tx({}), tx({}), tx({})],
				firstDay: null,
				subscriptions: [],
				accountId: null,
			}),
		).toBeNull()
	})
})

describe("percentChange", () => {
	it("handles zero baselines", () => {
		expect(percentChange(0, 0)).toBe(0)
		expect(percentChange(5, 0)).toBeNull()
		expect(percentChange(80, 100)).toBe(-20)
	})
})

describe("goalPace", () => {
	const goal = {
		id: "g",
		name: "Trip",
		kind: "savings" as const,
		targetAmount: 1200,
		currentAmount: 300,
		targetDate: "2027-06-22",
		createdAt: "2026-06-22",
		monthlyAmount: null,
		interestRate: null,
		paused: false,
		completed: false,
	}

	it("marks goals that will finish late as behind", () => {
		expect(goalPace(goal, "2026-12-22").status).toBe("Behind")
		expect(goalPace({ ...goal, monthlyAmount: 200 }, "2026-12-22").status).toBe("On track")
	})

	it("reports finished, overdue, paused and unstarted goals", () => {
		expect(goalPace({ ...goal, currentAmount: 1200 }, "2026-12-22").status).toBe("Reached")
		expect(goalPace({ ...goal, kind: "debt", currentAmount: 1200 }, "2026-12-22").status).toBe("Paid off")
		expect(goalPace({ ...goal, targetDate: "2026-01-01" }, "2026-12-22").status).toBe("Overdue")
		expect(goalPace({ ...goal, paused: true }, "2026-12-22").status).toBe("Paused")
		expect(goalPace({ ...goal, currentAmount: 0 }, "2026-12-22").status).toBe("Not started")
	})
})

describe("buildCashflow", () => {
	it("returns income and spending for the last periods", () => {
		const points = buildCashflow({
			kind: "month",
			anchor: "2026-12-01",
			count: 3,
			settings: { firstWeekday: 1, firstDayOfMonth: 1 },
			transactions: [tx({ date: "2026-11-02", amount: 40 }), tx({ date: "2026-12-02", amount: 90, type: "income" })],
			accountId: null,
			today: "2026-12-22",
		})
		expect(points.map((point) => [point.label, point.income, point.spent])).toEqual([
			["October 2026", 0, 0],
			["November 2026", 0, 40],
			["December 2026", 90, 0],
		])
	})
})
