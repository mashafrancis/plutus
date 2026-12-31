import { describe, expect, it } from "vitest"
import { daySlices, visibleRange } from "./virtual-list"

describe("virtual list", () => {
	it("renders every row when the list is short", () => {
		expect(visibleRange(40, 2000, 800, 68)).toEqual({ start: 0, end: 40 })
	})

	it("keeps only the rows near the viewport", () => {
		const range = visibleRange(500, 680, 680, 68)
		expect(range.start).toBeGreaterThan(0)
		expect(range.end - range.start).toBeLessThan(40)
		expect(range.end).toBeLessThan(500)
	})

	it("keeps a sticky day header while its rows are on screen", () => {
		const days = [
			{ day: "2026-12-02", count: 80 },
			{ day: "2026-12-01", count: 80 },
		]
		const windowed = daySlices(days, 900, 300, 40, 68)
		expect(windowed.slices.some((slice) => slice.day === "2026-12-02")).toBe(true)
		const first = windowed.slices[0]
		expect(first?.start).toBeGreaterThan(0)
		expect((first?.before ?? 0) + ((first?.end ?? 0) - (first?.start ?? 0)) + (first?.after ?? 0)).toBe(80)
	})
})
