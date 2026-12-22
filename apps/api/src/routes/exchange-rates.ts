/**
 * Exchange Rates API Routes
 * 
 * Note: Exchange rates are readable by any authenticated user.
 */
import { Effect } from "effect"
import * as Repo from "../repositories/exchange-rates.js"

export const handleListExchangeRates = (url: URL) =>
	Effect.gen(function* () {
		const baseCurrency = url.searchParams.get("base") ?? undefined
		const rates = yield* Repo.listExchangeRates(baseCurrency)
		return new Response(JSON.stringify({ rates }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetExchangeRate = (url: URL) =>
	Effect.gen(function* () {
		const base = url.searchParams.get("base") ?? "USD"
		const target = url.searchParams.get("target") ?? "EUR"
		const result = yield* Repo.getExchangeRate(base, target)
		return new Response(JSON.stringify({ base, target, ...result }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleConvertAmount = (url: URL) =>
	Effect.gen(function* () {
		const amount = Number(url.searchParams.get("amount") ?? 1)
		const from = url.searchParams.get("from") ?? "USD"
		const to = url.searchParams.get("to") ?? "EUR"
		const converted = yield* Repo.convertAmount(amount, from, to)
		return new Response(JSON.stringify({ amount, from, to, converted }), {
			headers: { "Content-Type": "application/json" },
		})
	})

export const handleGetHistoricalRates = (url: URL) =>
	Effect.gen(function* () {
		const base = url.searchParams.get("base") ?? "USD"
		const target = url.searchParams.get("target") ?? "EUR"
		const days = Number(url.searchParams.get("days") ?? 30)
		const history = yield* Repo.getHistoricalRates(base, target, days)
		return new Response(JSON.stringify({ base, target, history }), {
			headers: { "Content-Type": "application/json" },
		})
	})
