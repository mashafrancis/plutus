import { afterEach, describe, expect, it, vi } from "vitest"
import { transactions } from "./client"
import { clearQueryCache, setCacheUser } from "./query-cache"

describe("transaction paging", () => {
	afterEach(() => {
		vi.unstubAllGlobals()
		clearQueryCache()
	})

	it("loads every page so search can see rows past the first 500", async () => {
		setCacheUser("user-a")
		const rows = Array.from({ length: 1200 }, (_, index) => ({ id: String(index) }))
		vi.stubGlobal(
			"fetch",
			vi.fn(async (url: string) => {
				const parsed = new URL(url, "http://plutus.test")
				const offset = Number(parsed.searchParams.get("offset") ?? 0)
				const limit = Number(parsed.searchParams.get("limit") ?? 50)
				return new Response(
					JSON.stringify({
						transactions: rows.slice(offset, offset + limit),
						total: rows.length,
					}),
					{ status: 200, headers: { "Content-Type": "application/json" } },
				)
			}),
		)
		const result = await transactions.listAll()
		expect(result.transactions).toHaveLength(1200)
		expect(result.transactions.at(-1)).toEqual({ id: "1199" })
		expect(result.total).toBe(1200)
	})
})
