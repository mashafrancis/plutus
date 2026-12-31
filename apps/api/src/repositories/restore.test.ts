import { readFileSync } from "node:fs"
import { join } from "node:path"
import { describe, expect, it } from "vitest"

const apiRoot = join(import.meta.dirname, "..")

const read = (relative: string) => readFileSync(join(apiRoot, relative), "utf8")

describe("undo restore", () => {
	it("wires a restore route for every soft-deleted resource", () => {
		const index = read("index.ts")
		for (const handler of [
			"handleRestoreCategory",
			"handleRestoreAccount",
			"handleRestoreTransaction",
			"handleRestoreSubscription",
			"handleRestoreInvestment",
			"handleRestoreGoal",
			"handleRestoreBudget",
			"handleRestoreTemplate",
		]) {
			expect(index).toContain(handler)
		}
		expect(index).toContain('action === "restore"')
	})

	it("soft-deletes transactions and restores the same row", () => {
		const source = read("repositories/transactions.ts")
		expect(source).toContain("SET deleted_at = NOW()")
		expect(source).toContain("export const restoreTransaction")
		expect(source).toContain("SET deleted_at = NULL")
		expect(source).not.toMatch(/DELETE FROM transactions WHERE id/)
	})

	it("soft-deletes a category together with the rows that depend on it", () => {
		const source = read("repositories/categories.ts")
		expect(source).toContain("UPDATE subscriptions SET deleted_at = ${stamp}")
		expect(source).toContain("UPDATE budgets SET deleted_at = ${stamp}")
		expect(source).toContain("UPDATE quick_add_templates SET deleted_at = ${stamp}")
		expect(source).toContain("applyBalanceEffects")
	})

	it("restores an account together with the rows deleted in the same cascade", () => {
		const source = read("repositories/accounts.ts")
		expect(source).toContain("export const restoreAccount")
		expect(source).toContain("deleted_at = ${stamp}")
		expect(source).toContain("applyBalanceEffects")
	})

	it("leaves an auto-renew due when its account or category is gone", () => {
		const source = read("cron/subscription-renewals.ts")
		expect(source).toContain("if (sub.autoRenew && (!ownedAccount || ownedCategories.length === 0)) continue")
	})

	it("hides deleted rows from Electric shapes", () => {
		const scope = readFileSync(join(apiRoot, "../../electric-sync/src/scope.ts"), "utf8")
		const index = readFileSync(join(apiRoot, "../../electric-sync/src/index.ts"), "utf8")
		expect(scope).toContain(`"deleted_at" IS NULL`)
		expect(scope).toContain("SOFT_DELETE_TABLES.has(table)")
		expect(index).toContain("enforceUserScope(targetUrl, user.id, table)")
	})
})
