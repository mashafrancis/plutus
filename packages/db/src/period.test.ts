import { describe, expect, it } from "vitest"
import {
	bucketsFor,
	monthPeriodStartAfter,
	periodTitle,
	resolvePeriod,
	shiftPeriod,
	yearMonthBarStarts,
	type PeriodSettings,
} from "./period.js"

const monday: PeriodSettings = { firstWeekday: 1, firstDayOfMonth: 1 }

describe("resolvePeriod", () => {
	it("starts weeks on the chosen weekday", () => {
		// 2026-12-22 is a Tuesday.
		expect(resolvePeriod("week", "2026-12-22", monday)).toEqual({
			kind: "week",
			start: "2026-12-21",
			end: "2026-12-28",
		})
		expect(resolvePeriod("week", "2026-12-22", { ...monday, firstWeekday: 0 }).start).toBe("2026-12-20")
		expect(resolvePeriod("week", "2026-12-22", { ...monday, firstWeekday: 6 }).start).toBe("2026-12-19")
	})

	it("follows payday months", () => {
		const payday = { ...monday, firstDayOfMonth: 25 }
		expect(resolvePeriod("month", "2026-12-22", payday)).toEqual({
			kind: "month",
			start: "2026-11-25",
			end: "2026-12-25",
		})
		expect(resolvePeriod("month", "2026-12-25", payday).start).toBe("2026-12-25")
	})

	it("starts months on their last day when asked", () => {
		const lastDay = { ...monday, firstDayOfMonth: 31 }
		expect(resolvePeriod("month", "2026-02-10", lastDay)).toEqual({
			kind: "month",
			start: "2026-01-31",
			end: "2026-02-28",
		})
		expect(monthPeriodStartAfter("2026-02-28", 1, 31)).toBe("2026-03-31")
	})

	it("uses calendar months by default", () => {
		expect(resolvePeriod("month", "2026-12-22")).toEqual({
			kind: "month",
			start: "2026-12-01",
			end: "2027-01-01",
		})
	})

	it("uses calendar quarters and years", () => {
		expect(resolvePeriod("quarter", "2026-08-15", { ...monday, firstDayOfMonth: 15 })).toEqual({
			kind: "quarter",
			start: "2026-07-01",
			end: "2026-10-01",
		})
		expect(resolvePeriod("quarter", "2026-12-31").start).toBe("2026-10-01")
		expect(resolvePeriod("year", "2026-05-05")).toEqual({ kind: "year", start: "2026-01-01", end: "2027-01-01" })
	})

	it("includes the last day of a custom range", () => {
		expect(resolvePeriod("custom", "2026-12-09", monday, "2026-12-22")).toEqual({
			kind: "custom",
			start: "2026-12-09",
			end: "2026-12-23",
		})
	})
})

describe("shiftPeriod", () => {
	it("moves by whole periods", () => {
		const month = resolvePeriod("month", "2026-01-15", { ...monday, firstDayOfMonth: 31 })
		expect(shiftPeriod(month, -1, { ...monday, firstDayOfMonth: 31 }).start).toBe("2025-11-30")
		expect(shiftPeriod(resolvePeriod("quarter", "2026-02-01"), -1)).toEqual({
			kind: "quarter",
			start: "2025-10-01",
			end: "2026-01-01",
		})
		expect(shiftPeriod(resolvePeriod("week", "2026-12-22", monday), 1, monday).start).toBe("2026-12-28")
		expect(shiftPeriod(resolvePeriod("year", "2026-03-01"), 2).start).toBe("2028-01-01")
	})

	it("moves a custom range by its own length", () => {
		const custom = resolvePeriod("custom", "2026-12-01", monday, "2026-12-10")
		expect(shiftPeriod(custom, -1)).toEqual({ kind: "custom", start: "2026-11-21", end: "2026-12-01" })
	})
})

describe("bucketsFor", () => {
	it("draws one bar per day for a week", () => {
		const buckets = bucketsFor(resolvePeriod("week", "2026-12-22", monday))
		expect(buckets).toHaveLength(7)
		expect(buckets.map((bucket) => bucket.label)).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"])
	})

	it("groups a month into seven-day bars", () => {
		const buckets = bucketsFor(resolvePeriod("month", "2026-12-10"))
		expect(buckets.map((bucket) => bucket.label)).toEqual(["1–7", "8–14", "15–21", "22–28", "29–31"])
		expect(buckets.at(-1)?.end).toBe("2027-01-01")
	})

	it("draws thirteen weekly bars for a quarter", () => {
		const buckets = bucketsFor(resolvePeriod("quarter", "2026-11-01"))
		expect(buckets).toHaveLength(13)
		expect(buckets.filter((bucket) => bucket.label).map((bucket) => bucket.label)).toEqual(["Oct", "Nov", "Dec"])
	})

	it("draws twelve monthly bars for a year", () => {
		const buckets = bucketsFor(resolvePeriod("year", "2026-06-01"), { ...monday, firstDayOfMonth: 31 })
		expect(buckets).toHaveLength(12)
		expect(buckets[0]?.start).toBe("2026-01-01")
		expect(buckets[1]?.start).toBe("2026-01-31")
		expect(buckets.at(-1)?.end).toBe("2027-01-01")
		expect(yearMonthBarStarts(2026, 1)[1]).toBe("2026-02-01")
	})

	it("chooses custom bucket sizes from the range length", () => {
		const unit = (start: string, end: string) =>
			bucketsFor(resolvePeriod("custom", start, monday, end))[0]?.unit
		expect(unit("2026-12-01", "2026-12-20")).toBe("day")
		expect(unit("2026-10-01", "2026-12-20")).toBe("week")
		expect(unit("2025-06-01", "2026-12-20")).toBe("month")
		expect(unit("2020-01-01", "2026-12-20")).toBe("year")
	})
})

describe("periodTitle", () => {
	it("names periods", () => {
		expect(periodTitle(resolvePeriod("month", "2026-12-10"))).toBe("December 2026")
		expect(periodTitle(resolvePeriod("quarter", "2026-11-01"))).toBe("Oct – Dec 2026")
		expect(periodTitle(resolvePeriod("year", "2026-11-01"))).toBe("2026")
		expect(periodTitle(resolvePeriod("week", "2026-12-22", monday))).toBe("21 Dec – 27 Dec")
	})
})
