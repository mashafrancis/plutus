/**
 * Exchange Rates Repository
 * 
 * Operations for exchange rates (readable by all authenticated users).
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { ExchangeRate } from "@plutus/db/schema"
import { DatabaseError, ExternalServiceError } from "../lib/errors.js"

const mapRow = (row: Record<string, unknown>): ExchangeRate => ({
	id: row.id as string,
	baseCurrency: row.base_currency as string,
	targetCurrency: row.target_currency as string,
	rate: Number(row.rate),
	timestamp: new Date(row.timestamp as string),
	createdAt: new Date(row.created_at as string),
})

export const listExchangeRates = (baseCurrency?: string, limit = 100) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const rows = baseCurrency
			? yield* sql`
					SELECT DISTINCT ON (base_currency, target_currency) *
					FROM exchange_rates
					WHERE base_currency = ${baseCurrency}
					ORDER BY base_currency, target_currency, timestamp DESC
					LIMIT ${limit}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listExchangeRates", message: String(e) })))
			: yield* sql`
					SELECT DISTINCT ON (base_currency, target_currency) *
					FROM exchange_rates
					ORDER BY base_currency, target_currency, timestamp DESC
					LIMIT ${limit}
				`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "listExchangeRates", message: String(e) })))

		return rows.map(mapRow)
	})

export const getExchangeRate = (baseCurrency: string, targetCurrency: string) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		if (baseCurrency === targetCurrency) {
			return { rate: 1, timestamp: new Date() }
		}

		const rows = yield* sql`
			SELECT * FROM exchange_rates
			WHERE base_currency = ${baseCurrency} AND target_currency = ${targetCurrency}
			ORDER BY timestamp DESC
			LIMIT 1
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getExchangeRate", message: String(e) })))

		if (rows.length === 0) {
			const reverseRows = yield* sql`
				SELECT * FROM exchange_rates
				WHERE base_currency = ${targetCurrency} AND target_currency = ${baseCurrency}
				ORDER BY timestamp DESC
				LIMIT 1
			`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getExchangeRate", message: String(e) })))

			if (reverseRows.length > 0) {
				return { rate: 1 / Number(reverseRows[0].rate), timestamp: new Date(reverseRows[0].timestamp as string) }
			}

			return { rate: 1, timestamp: new Date() }
		}

		return { rate: Number(rows[0].rate), timestamp: new Date(rows[0].timestamp as string) }
	})

export const convertAmount = (amount: number, fromCurrency: string, toCurrency: string) =>
	Effect.gen(function* () {
		if (fromCurrency === toCurrency) {
			return amount
		}

		const { rate } = yield* getExchangeRate(fromCurrency, toCurrency)
		return amount * rate
	})

export const upsertExchangeRate = (baseCurrency: string, targetCurrency: string, rate: number) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const id = crypto.randomUUID()
		const now = new Date().toISOString()

		yield* sql`
			INSERT INTO exchange_rates (id, base_currency, target_currency, rate, timestamp, created_at)
			VALUES (${id}, ${baseCurrency}, ${targetCurrency}, ${rate}, ${now}, ${now})
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "upsertExchangeRate", message: String(e) })))

		return { id, baseCurrency, targetCurrency, rate, timestamp: new Date() }
	})

export const fetchExternalRates = (baseCurrency = "USD") =>
	Effect.gen(function* () {
		const url = `https://api.exchangerate-api.com/v4/latest/${baseCurrency}`

		const response = yield* Effect.tryPromise({
			try: () => fetch(url),
			catch: (e) => new ExternalServiceError({ service: "exchangerate-api", message: String(e) }),
		})

		if (!response.ok) {
			return yield* Effect.fail(
				new ExternalServiceError({
					service: "exchangerate-api",
					message: `HTTP ${response.status}: ${response.statusText}`,
				}),
			)
		}

		const data = yield* Effect.tryPromise({
			try: () => response.json() as Promise<{ rates: Record<string, number>; date: string }>,
			catch: (e) => new ExternalServiceError({ service: "exchangerate-api", message: String(e) }),
		})

		return data.rates
	})

export const refreshExchangeRates = (baseCurrency = "USD") =>
	Effect.gen(function* () {
		const rates = yield* fetchExternalRates(baseCurrency)

		let count = 0
		for (const [targetCurrency, rate] of Object.entries(rates)) {
			if (targetCurrency !== baseCurrency) {
				yield* upsertExchangeRate(baseCurrency, targetCurrency, rate)
				count++
			}
		}

		return { refreshed: count, baseCurrency }
	})

export const getHistoricalRates = (baseCurrency: string, targetCurrency: string, days = 30) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const startDate = new Date()
		startDate.setDate(startDate.getDate() - days)

		const rows = yield* sql`
			SELECT DATE(timestamp) as date, AVG(rate) as rate
			FROM exchange_rates
			WHERE base_currency = ${baseCurrency} 
				AND target_currency = ${targetCurrency}
				AND timestamp >= ${startDate.toISOString()}
			GROUP BY DATE(timestamp)
			ORDER BY date ASC
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getHistoricalRates", message: String(e) })))

		return rows.map((r) => ({
			date: new Date(r.date as string),
			rate: Number(r.rate),
		}))
	})
