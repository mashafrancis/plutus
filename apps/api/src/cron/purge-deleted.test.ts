import { describe, expect, it } from "vitest"
import { purgeCutoff } from "../lib/soft-delete.js"

describe("deleted row purge", () => {
	it("uses a cutoff 30 days before the run", () => {
		const cutoff = purgeCutoff(new Date("2026-03-31T03:00:00.000Z"))
		expect(cutoff.toISOString()).toBe("2026-03-01T03:00:00.000Z")
	})

	it("does not purge a row deleted 29 days ago", () => {
		const now = new Date("2026-03-31T03:00:00.000Z")
		const deletedAt = new Date("2026-03-02T03:00:00.000Z")
		expect(deletedAt.getTime() < purgeCutoff(now).getTime()).toBe(false)
	})

	it("purges a row deleted 31 days ago", () => {
		const now = new Date("2026-03-31T03:00:00.000Z")
		const deletedAt = new Date("2026-02-28T03:00:00.000Z")
		expect(deletedAt.getTime() < purgeCutoff(now).getTime()).toBe(true)
	})
})
