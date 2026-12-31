import { beforeEach, describe, expect, it } from "vitest"
import { clearQueryCache, peekQuery, setCacheUser, writeQuery } from "./query-cache"
import { forgetCached, patchCached, rememberChange, rollbackCached, takeChange } from "./optimistic"

describe("optimistic cache", () => {
	beforeEach(() => {
		clearQueryCache()
		setCacheUser("user-a")
	})

	it("rolls back only the patched query when the save fails", () => {
		writeQuery("GET /api/transactions", { transactions: [{ id: "1" }] })
		writeQuery("GET /api/accounts", { accounts: [{ id: "a" }] })
		patchCached("tx", (key) => key.startsWith("GET /api/transactions"), (value) => ({
			...(value as { transactions: unknown[] }),
			transactions: [{ id: "optimistic" }],
		}))
		expect(peekQuery("GET /api/transactions")).toEqual({ transactions: [{ id: "optimistic" }] })
		rollbackCached("tx")
		expect(peekQuery("GET /api/transactions")).toEqual({ transactions: [{ id: "1" }] })
		expect(peekQuery("GET /api/accounts")).toEqual({ accounts: [{ id: "a" }] })
	})

	it("leaves a newer cache value alone when rolling back", () => {
		writeQuery("GET /api/goals", { goals: [{ id: "g", currentAmount: 1 }] })
		patchCached("goal", (key) => key.startsWith("GET /api/goals"), () => ({
			goals: [{ id: "g", currentAmount: 5 }],
		}))
		writeQuery("GET /api/goals", { goals: [{ id: "g", currentAmount: 9 }] })
		rollbackCached("goal")
		expect(peekQuery("GET /api/goals")).toEqual({ goals: [{ id: "g", currentAmount: 9 }] })
	})

	it("restores the remembered screen snapshot", () => {
		rememberChange("settings", { notificationsEnabled: true })
		expect(takeChange("settings")).toEqual({ notificationsEnabled: true })
		expect(takeChange("settings")).toBeUndefined()
		forgetCached("settings")
	})
})
