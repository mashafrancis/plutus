/**
 * Health Check Route
 * 
 * GET /api/health - Returns API health status
 */
import { Effect } from "effect"

export const handleHealth = Effect.sync(() => ({
	status: "ok",
	timestamp: new Date().toISOString(),
	version: "0.0.1",
}))
