/**
 * Hard-deletes rows that were soft-deleted more than 30 days ago.
 * Runs with the daily midnight investment-snapshots cron.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import { purgeCutoff, PURGE_AFTER_DAYS } from "../lib/soft-delete.js"

export const processDeletedRowPurge = Effect.gen(function* () {
	const sql = yield* PgClient.PgClient
	const cutoff = purgeCutoff().toISOString()

	const count = (rows: ReadonlyArray<{ count?: unknown }>) => Number(rows[0]?.count ?? 0)

	const transactions = yield* sql`
		SELECT COUNT(*) AS count FROM transactions
		WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}
	`
	const quickAdd = yield* sql`
		SELECT COUNT(*) AS count FROM quick_add_templates
		WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}
	`
	const budgets = yield* sql`
		SELECT COUNT(*) AS count FROM budgets
		WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}
	`
	const subscriptions = yield* sql`
		SELECT COUNT(*) AS count FROM subscriptions
		WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}
	`
	const investments = yield* sql`
		SELECT COUNT(*) AS count FROM investments
		WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}
	`
	const goals = yield* sql`
		SELECT COUNT(*) AS count FROM goals
		WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}
	`
	const accounts = yield* sql`
		SELECT COUNT(*) AS count FROM accounts a
		WHERE a.deleted_at IS NOT NULL AND a.deleted_at < ${cutoff}
			AND NOT EXISTS (
				SELECT 1 FROM transactions t
				WHERE t.account_id = a.id OR t.to_account_id = a.id
			)
			AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.account_id = a.id)
			AND NOT EXISTS (SELECT 1 FROM quick_add_templates q WHERE q.account_id = a.id)
			AND NOT EXISTS (SELECT 1 FROM goals g WHERE g.account_id = a.id)
			AND NOT EXISTS (SELECT 1 FROM investments i WHERE i.account_id = a.id)
	`
	const categories = yield* sql`
		SELECT COUNT(*) AS count FROM categories c
		WHERE c.deleted_at IS NOT NULL AND c.deleted_at < ${cutoff}
			AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.category_id = c.id)
			AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.category_id = c.id)
			AND NOT EXISTS (SELECT 1 FROM quick_add_templates q WHERE q.category_id = c.id)
			AND NOT EXISTS (SELECT 1 FROM budgets b WHERE b.category_id = c.id)
	`

	yield* sql`DELETE FROM transactions WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}`
	yield* sql`DELETE FROM quick_add_templates WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}`
	yield* sql`DELETE FROM budgets WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}`
	yield* sql`DELETE FROM subscriptions WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}`
	yield* sql`DELETE FROM investments WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}`
	yield* sql`DELETE FROM goals WHERE deleted_at IS NOT NULL AND deleted_at < ${cutoff}`
	yield* sql`
		DELETE FROM accounts a
		WHERE a.deleted_at IS NOT NULL AND a.deleted_at < ${cutoff}
			AND NOT EXISTS (
				SELECT 1 FROM transactions t
				WHERE t.account_id = a.id OR t.to_account_id = a.id
			)
			AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.account_id = a.id)
			AND NOT EXISTS (SELECT 1 FROM quick_add_templates q WHERE q.account_id = a.id)
			AND NOT EXISTS (SELECT 1 FROM goals g WHERE g.account_id = a.id)
			AND NOT EXISTS (SELECT 1 FROM investments i WHERE i.account_id = a.id)
	`
	yield* sql`
		DELETE FROM categories c
		WHERE c.deleted_at IS NOT NULL AND c.deleted_at < ${cutoff}
			AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.category_id = c.id)
			AND NOT EXISTS (SELECT 1 FROM subscriptions s WHERE s.category_id = c.id)
			AND NOT EXISTS (SELECT 1 FROM quick_add_templates q WHERE q.category_id = c.id)
			AND NOT EXISTS (SELECT 1 FROM budgets b WHERE b.category_id = c.id)
	`

	return {
		purged:
			count(transactions) +
			count(quickAdd) +
			count(budgets) +
			count(subscriptions) +
			count(investments) +
			count(goals) +
			count(accounts) +
			count(categories),
		retentionDays: PURGE_AFTER_DAYS,
		cutoffDate: cutoff,
	}
})
