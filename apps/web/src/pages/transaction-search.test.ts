import { describe, expect, test } from "vitest"
import {
	evaluateExpression,
	matchesAmount,
	noteSuggestions,
	parseSearch,
	preDottedAmount,
} from "./transaction-search"

const today = "2026-03-18" // Wednesday

describe("parseSearch", () => {
	test("keeps plain text", () => {
		expect(parseSearch("coffee", today)).toMatchObject({ text: "coffee", start: null, end: null, amount: null })
	})

	test("finds coffee inside last week", () => {
		const result = parseSearch("coffee last week", today)
		expect(result.text).toBe("coffee")
		expect(result.start).toBe("2026-03-09")
		expect(result.end).toBe("2026-03-16")
	})

	test("follows the first weekday setting", () => {
		const result = parseSearch("last week", today, { firstWeekday: 0, firstDayOfMonth: 1 })
		expect(result.start).toBe("2026-03-08")
		expect(result.end).toBe("2026-03-15")
	})

	test("reads a range of months", () => {
		const result = parseSearch("March to May", "2026-06-10")
		expect(result.start).toBe("2026-03-01")
		expect(result.end).toBe("2026-06-01")
		expect(result.text).toBe("")
	})

	test("reads amount tokens", () => {
		expect(parseSearch("$100", today).amount).toEqual({ kind: "eq", value: 100 })
		expect(parseSearch("100", today).amount).toEqual({ kind: "eq", value: 100 })
		expect(parseSearch("lunch over 20", today)).toMatchObject({ text: "lunch", amount: { kind: "gt", value: 20 } })
		expect(parseSearch("under 5.50", today).amount).toEqual({ kind: "lt", value: 5.5 })
	})

	test("reads yesterday and named months", () => {
		expect(parseSearch("yesterday", today)).toMatchObject({ start: "2026-03-17", end: "2026-03-18" })
		expect(parseSearch("december", today)).toMatchObject({ start: "2025-12-01", end: "2026-01-01" })
		expect(parseSearch("2025", today)).toMatchObject({ start: "2025-01-01", end: "2026-01-01" })
	})

	test("reads transaction types", () => {
		expect(parseSearch("income", today).type).toBe("income")
	})
})

describe("amount matching", () => {
	test("compares amounts", () => {
		expect(matchesAmount(100, { kind: "eq", value: 100 })).toBe(true)
		expect(matchesAmount(101, { kind: "gt", value: 100 })).toBe(true)
		expect(matchesAmount(100, { kind: "lt", value: 100 })).toBe(false)
	})
})

describe("calculator", () => {
	test("evaluates expressions with precedence", () => {
		expect(evaluateExpression("12.50 + 3 * 2")).toBe(18.5)
		expect(evaluateExpression("(10 - 4) / 4")).toBe(1.5)
		expect(evaluateExpression("2 × 3")).toBe(6)
	})

	test("rejects invalid expressions", () => {
		expect(evaluateExpression("1 / 0")).toBeNull()
		expect(evaluateExpression("2 +")).toBeNull()
		expect(evaluateExpression("alert(1)")).toBeNull()
	})

	test("pre-dotted entry puts digits into cents", () => {
		expect(preDottedAmount("1234")).toBe("12.34")
		expect(preDottedAmount("5")).toBe("0.05")
	})
})

describe("note suggestions", () => {
	test("suggests earlier descriptions with their amount and category", () => {
		const rows = [
			{ description: "Coffee", amount: 4, categoryId: "food", accountId: "a", type: "expense" as const, date: "2026-03-01" },
			{ description: "Coffee", amount: 5, categoryId: "food", accountId: "a", type: "expense" as const, date: "2026-03-05" },
			{ description: "Iced coffee", amount: 6, categoryId: "food", accountId: "a", type: "expense" as const, date: "2026-03-02" },
			{ description: "Salary", amount: 100, categoryId: "income", accountId: "a", type: "income" as const, date: "2026-03-02" },
		]
		const suggestions = noteSuggestions(rows, "cof", "expense")
		expect(suggestions.map((item) => item.description)).toEqual(["Coffee", "Iced coffee"])
		expect(suggestions[0]).toMatchObject({ amount: 5, categoryId: "food", count: 2 })
	})
})
