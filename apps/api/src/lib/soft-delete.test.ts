import { describe, expect, it } from "vitest"
import { electricLivePredicate, isSoftDeleteTable, purgeCutoff, PURGE_AFTER_DAYS } from "./soft-delete.js"

describe("soft delete", () => {
	it("purges rows deleted more than 30 days ago", () => {
		const now = new Date("2026-12-31T00:00:00.000Z")
		expect(PURGE_AFTER_DAYS).toBe(30)
		expect(purgeCutoff(now).toISOString()).toBe("2026-12-01T00:00:00.000Z")
	})

	it("keeps a row deleted inside the undo window", () => {
		const now = new Date("2026-12-31T00:00:00.000Z")
		const deletedAt = new Date("2026-12-20T00:00:00.000Z")
		expect(deletedAt.getTime() > purgeCutoff(now).getTime()).toBe(true)
	})

	it("excludes deleted rows from Electric shapes for soft-delete tables", () => {
		expect(isSoftDeleteTable("transactions")).toBe(true)
		expect(electricLivePredicate("transactions")).toBe(`"deleted_at" IS NULL`)
		expect(electricLivePredicate("notifications")).toBeNull()
	})
})
