import { describe, expect, it } from "vitest"
import { knownPlans, planName, suggestPlans, suggestionLabel } from "./catalog"

const labels = (query: string, own: ReadonlyArray<string> = [], limit?: number) =>
	suggestPlans(query, own, limit).map(suggestionLabel)

describe("knownPlans", () => {
	it("has a positive price and a unique name for every plan", () => {
		const names = knownPlans.map((item) => planName(item).toLowerCase())
		expect(new Set(names).size).toBe(names.length)
		expect(knownPlans.every((item) => item.amount > 0)).toBe(true)
	})

	it("includes Netflix, Prime Video, and Apple plans", () => {
		const services = new Set(knownPlans.map((item) => item.service))
		expect(services.has("Netflix")).toBe(true)
		expect(services.has("Prime Video")).toBe(true)
		expect(services.has("iCloud+")).toBe(true)
	})
})

describe("suggestPlans", () => {
	it("lists every known plan for an empty query", () => {
		expect(suggestPlans("", ["Gym"])).toHaveLength(knownPlans.length)
	})

	it("puts names that start with the query before names that only contain it", () => {
		const result = labels("p")
		const prime = result.indexOf("Prime Video Monthly")
		const netflixPremium = result.indexOf("Netflix Premium")
		expect(prime).toBeGreaterThanOrEqual(0)
		expect(netflixPremium).toBeGreaterThan(prime)
		expect(result.every((label) => label.toLowerCase().includes("p"))).toBe(true)
	})

	it("puts a match at the start of a later word before a match inside a word", () => {
		const result = labels("vid")
		expect(result[0]).toBe("Prime Video Monthly")
	})

	it("matches without regard to case", () => {
		expect(labels("NETFLIX")).toEqual([
			"Netflix Mobile",
			"Netflix Basic",
			"Netflix Standard",
			"Netflix Premium",
		])
	})

	it("adds saved names after known plans and drops duplicates", () => {
		const result = suggestPlans("net", ["Network Home", "netflix standard", "Network Home", "Gym"])
		expect(result.slice(-1)).toEqual([{ _tag: "Previous", name: "Network Home" }])
		expect(
			result.filter((item) => suggestionLabel(item).toLowerCase() === "netflix standard"),
		).toHaveLength(1)
		expect(labels("net", ["Gym"])).not.toContain("Gym")
	})

	it("applies the limit", () => {
		expect(suggestPlans("", [], 3)).toHaveLength(3)
	})
})
