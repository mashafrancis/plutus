import { describe, expect, test } from "vitest"
import {
	budgetPeriodContaining,
	budgetStatus,
	carryIn,
	rolloverChange,
	shiftBudgetPeriod,
	type BudgetDefinition,
} from "./budget-calc.js"

const monthly: BudgetDefinition = {
	amount: 100,
	period: "month",
	resetAnchor: "2026-01-01",
	rolloverEnabled: false,
	rolloverBalance: 0,
	rolloverAnchor: null,
}

describe("budget periods", () => {
	test("daily periods cover one day", () => {
		expect(budgetPeriodContaining("day", "2026-03-04", "2026-01-01")).toEqual({ start: "2026-03-04", end: "2026-03-05" })
	})

	test("weekly periods start on the anchor weekday", () => {
		// 2026-01-07 is a Wednesday.
		expect(budgetPeriodContaining("week", "2026-03-06", "2026-01-07")).toEqual({ start: "2026-03-04", end: "2026-03-11" })
	})

	test("monthly periods follow the anchor day", () => {
		expect(budgetPeriodContaining("month", "2026-03-10", "2026-01-25")).toEqual({ start: "2026-02-25", end: "2026-03-25" })
		expect(budgetPeriodContaining("month", "2026-03-26", "2026-01-25")).toEqual({ start: "2026-03-25", end: "2026-04-25" })
	})

	test("monthly periods anchored on the last day stay on the last day", () => {
		expect(budgetPeriodContaining("month", "2026-02-10", "2026-01-31")).toEqual({ start: "2026-01-31", end: "2026-02-28" })
		expect(shiftBudgetPeriod("month", { start: "2026-01-31", end: "2026-02-28" }, 1, "2026-01-31")).toEqual({
			start: "2026-02-28",
			end: "2026-03-31",
		})
	})

	test("yearly periods follow the anchor month and day", () => {
		expect(budgetPeriodContaining("year", "2026-02-01", "2024-04-15")).toEqual({ start: "2025-04-15", end: "2026-04-15" })
	})
})

describe("rollover", () => {
	const rolling: BudgetDefinition = {
		...monthly,
		rolloverEnabled: true,
		rolloverAnchor: "2026-01-01",
	}

	test("carries unspent money into the next period", () => {
		expect(carryIn(rolling, "2026-02-01", [{ date: "2026-01-10", amount: 60 }])).toBe(40)
	})

	test("carries overspending as a negative amount", () => {
		expect(
			carryIn(rolling, "2026-03-01", [
				{ date: "2026-01-10", amount: 150 },
				{ date: "2026-02-10", amount: 120 },
			]),
		).toBe(-70)
	})

	test("includes the stored balance", () => {
		expect(carryIn({ ...rolling, rolloverBalance: 25 }, "2026-02-01", [])).toBe(125)
	})

	test("does not carry before the anchor or when rollover is off", () => {
		expect(carryIn(rolling, "2025-12-01", [])).toBeNull()
		expect(carryIn(monthly, "2026-02-01", [])).toBeNull()
	})

	test("describes how an edit changes rollover", () => {
		const base = {
			wasEnabled: true,
			isEnabled: true,
			isNew: false,
			typeChanged: false,
			categoryChanged: false,
			amountChanged: false,
			startChanged: false,
		}
		expect(rolloverChange(base)).toBe("unchanged")
		expect(rolloverChange({ ...base, isEnabled: false })).toBe("stop")
		expect(rolloverChange({ ...base, wasEnabled: false })).toBe("start")
		expect(rolloverChange({ ...base, typeChanged: true })).toBe("reset")
		expect(rolloverChange({ ...base, amountChanged: true })).toBe("lockIn")
	})
})

describe("budget status", () => {
	test("reports spent, remaining, allowance and forecast", () => {
		const status = budgetStatus(
			monthly,
			[
				{ date: "2026-03-02", amount: 20 },
				{ date: "2026-03-10", amount: 10 },
				{ date: "2026-04-01", amount: 99 },
			],
			"2026-03-10",
		)
		expect(status.periodStart).toBe("2026-03-01")
		expect(status.spent).toBe(30)
		expect(status.remaining).toBe(70)
		expect(status.daysLeft).toBe(22)
		expect(status.dailyAllowance).toBeCloseTo(70 / 22, 2)
		expect(status.forecast).toBeCloseTo(93, 0)
		expect(status.status).toBe("onTrack")
		expect(status.daily).toHaveLength(10)
		expect(status.history[0]?.start).toBe("2026-02-01")
	})

	test("flags spending over the limit", () => {
		const status = budgetStatus(monthly, [{ date: "2026-03-02", amount: 120 }], "2026-03-10")
		expect(status.status).toBe("over")
		expect(status.remaining).toBe(-20)
		expect(status.dailyAllowance).toBe(0)
	})

	test("flags spending near the limit", () => {
		const status = budgetStatus(monthly, [{ date: "2026-03-02", amount: 85 }], "2026-03-10")
		expect(status.status).toBe("nearLimit")
	})

	test("adds rollover to the limit", () => {
		const status = budgetStatus(
			{ ...monthly, rolloverEnabled: true, rolloverAnchor: "2026-02-01" },
			[{ date: "2026-02-05", amount: 70 }, { date: "2026-03-02", amount: 10 }],
			"2026-03-10",
		)
		expect(status.carryIn).toBe(30)
		expect(status.limit).toBe(130)
	})
})
