/**
 * Investment Snapshots Cron Job
 * 
 * Runs at 0 0 * * * (midnight daily)
 * Snapshots daily portfolio/position valuations into investment_snapshots.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, InvestmentId } from "@plutus/db/schema"

interface InvestmentRow {
	id: InvestmentId
	userId: UserId
	currentPrice: number
	quantity: number
}

export const processInvestmentSnapshots = Effect.gen(function* () {
	const sql = yield* PgClient.PgClient
	const now = new Date().toISOString()
	const today = now.split("T")[0]

	const existingSnapshots = yield* sql`
		SELECT DISTINCT investment_id
		FROM investment_snapshots
		WHERE DATE(date) = ${today}::date
	`.pipe(Effect.mapError((e) => new Error(`Failed to check existing snapshots: ${String(e)}`)))

	const existingIds = new Set(existingSnapshots.map((r) => r.investment_id as string))

	const investments = yield* sql`
		SELECT id, user_id, current_price, quantity
		FROM investments
		WHERE deleted_at IS NULL
	`.pipe(Effect.mapError((e) => new Error(`Failed to fetch investments: ${String(e)}`)))

	let created = 0
	let skipped = 0

	for (const row of investments) {
		const inv: InvestmentRow = {
			id: row.id as InvestmentId,
			userId: row.user_id as UserId,
			currentPrice: Number(row.current_price),
			quantity: Number(row.quantity),
		}

		if (existingIds.has(inv.id)) {
			skipped++
			continue
		}

		const totalValue = inv.currentPrice * inv.quantity
		const snapshotId = crypto.randomUUID()

		yield* sql`
			INSERT INTO investment_snapshots (id, investment_id, user_id, price, total_value, date, created_at)
			VALUES (${snapshotId}, ${inv.id}, ${inv.userId}, ${inv.currentPrice}, ${totalValue}, ${now}, ${now})
		`.pipe(Effect.mapError((e) => new Error(`Failed to create snapshot: ${String(e)}`)))

		created++
	}

	return {
		created,
		skipped,
		total: investments.length,
		date: today,
	}
})
