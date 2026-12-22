/**
 * Plutus Database Client
 * 
 * Effect SQL client for Postgres, compatible with Cloudflare Hyperdrive.
 * Uses @effect/sql-pg for connection pooling and query building.
 */
import * as PgClient from "@effect/sql-pg/PgClient"
import { Config, Effect, Layer, Redacted } from "effect"

export const makePgClient = (connectionString: string) =>
	PgClient.layer({
		url: Redacted.make(connectionString),
	})

export const PgClientFromEnv = Layer.unwrap(
	Effect.gen(function* () {
		const url = yield* Config.String("DATABASE_URL")
		return makePgClient(url)
	}),
)

export const PgClientFromHyperdrive = (hyperdriveConnectionString: string) =>
	makePgClient(hyperdriveConnectionString)

export { PgClient }
