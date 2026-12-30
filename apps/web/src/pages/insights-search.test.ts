import { describe, expect, it } from "vitest"
import { insightsSearchQuery, readInsightsSearch } from "./Insights"

const today = "2026-12-30"

describe("insights search", () => {
	it("reads supported filters and drops invalid dates", () => {
		expect(readInsightsSearch("?kind=year&view=income&account=acc-1&anchor=2026-11-02", today)).toEqual({
			kind: "year",
			anchor: "2026-11-02",
			customStart: "2026-12-17",
			customEnd: today,
			accountId: "acc-1",
			view: "income",
		})
		expect(readInsightsSearch("?kind=nope&view=other&anchor=yesterday&start=2026-13-01&end=nope", today)).toEqual({
			kind: "month",
			anchor: today,
			customStart: "2026-12-17",
			customEnd: today,
			accountId: "",
			view: "expense",
		})
	})

	it("writes only non-default filters and round-trips them", () => {
		const model = {
			kind: "custom",
			anchor: today,
			customStart: "2026-12-01",
			customEnd: "2026-12-10",
			accountId: "acc-1",
			view: "transfer",
		}
		const query = insightsSearchQuery(model, today)
		expect(query).toBe("kind=custom&start=2026-12-01&end=2026-12-10&account=acc-1&view=transfer")
		expect(readInsightsSearch(`?${query}`, today)).toMatchObject(model)
		expect(insightsSearchQuery({ ...model, kind: "month", anchor: today, accountId: "", view: "expense" }, today)).toBe("")
	})
})
