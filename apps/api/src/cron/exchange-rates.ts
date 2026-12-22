/**
 * Exchange Rates Refresh Cron Job
 * 
 * Runs every 6 hours
 * Fetches latest FX rates and upserts into exchange_rates table.
 */
import { Effect, pipe } from "effect"
import { refreshExchangeRates } from "../repositories/exchange-rates.js"

const BASE_CURRENCIES = ["USD", "EUR", "GBP"]

export const processExchangeRatesRefresh = Effect.gen(function* () {
	const results = yield* Effect.all(
		BASE_CURRENCIES.map((baseCurrency) =>
			pipe(
				refreshExchangeRates(baseCurrency),
				Effect.catch((e: unknown) => Effect.succeed({ refreshed: 0, baseCurrency, error: String(e) })),
			),
		),
	)

	const errors = results
		.filter((r): r is { refreshed: number; baseCurrency: string; error: string } => "error" in r)
		.map((r) => `${r.baseCurrency}: ${r.error}`)

	const totalRefreshed = results.reduce((sum, r) => sum + r.refreshed, 0)

	return {
		totalRefreshed,
		baseCurrencies: BASE_CURRENCIES,
		errors: errors.length > 0 ? errors : undefined,
		timestamp: new Date().toISOString(),
	}
})
