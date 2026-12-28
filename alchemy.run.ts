/**
 * Plutus Infrastructure Stack
 * 
 * Cloudflare Workers deployment using Alchemy, following Maple's architecture:
 * - apps/api: Effect HttpApi Worker with Postgres via Hyperdrive
 * - apps/web: Pure effect/ui Vite SPA
 * - apps/electric-sync: Auth-gated ElectricSQL shape proxy
 * 
 * Provisioned Infrastructure:
 * - Neon Project: late-night-33604430
 * - Cloudflare Hyperdrive ID: 7d1c346be9d0495a97e48b226806f77b
 */
import * as Alchemy from "alchemy"
import * as Cloudflare from "@alchemy.run/cloudflare"
import * as Neon from "@alchemy.run/neon"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"

const NEON_PROJECT_ID = process.env.NEON_PROJECT_ID ?? "late-night-33604430"
export const PRODUCTION_HYPERDRIVE_ID = "7d1c346be9d0495a97e48b226806f77b"

type PlutusStage = "prd" | "dev" | `pr-${number}`

const parsePlutusStage = (stage: string): PlutusStage => {
	if (stage === "prd" || stage === "dev") return stage
	const prMatch = stage.match(/^pr-(\d+)$/)
	if (prMatch) return `pr-${Number.parseInt(prMatch[1], 10)}` as PlutusStage
	return "dev"
}

const resolveWorkerName = (app: string, stage: PlutusStage): string => {
	if (stage === "prd") return `plutus-${app}`
	return `plutus-${app}-${stage}`
}

const resolveDomain = (app: string, stage: PlutusStage, baseDomain: string): string | undefined => {
	if (stage === "prd") return `${app}.${baseDomain}`
	if (stage === "dev") return `${app}-dev.${baseDomain}`
	return undefined
}


const providers = Cloudflare.providers().pipe(
	Layer.provideMerge(
		process.env.NEON_API_KEY ? Neon.providers() : Layer.empty,
	),
)

export default Alchemy.Stack(
	"plutus",
	{
		providers,
		state: process.env.ALCHEMY_LOCAL_STATE ? Alchemy.localState() : Cloudflare.state(),
	},
	Effect.gen(function* () {
		const rawStage = yield* Alchemy.Stage
		const stage = parsePlutusStage(rawStage)
		const baseDomain = process.env.PLUTUS_BASE_DOMAIN ?? "plutus.francismasha.dev"

		const domains = {
			api: resolveDomain("api", stage, baseDomain),
			web: resolveDomain("app", stage, baseDomain),
			sync: resolveDomain("sync", stage, baseDomain),
		}

		let hyperdrive: Cloudflare.Hyperdrive.Connection | undefined

		if (stage !== "prd" && process.env.NEON_API_KEY) {
			const branch = yield* Neon.Branch("plutus-db-preview", {
				project: { projectId: NEON_PROJECT_ID },
				name: stage,
				migrations: "packages/db/migrations",
			})
			hyperdrive = yield* Cloudflare.Hyperdrive.Connection("db-preview", {
				name: resolveWorkerName("db", stage),
				origin: branch.origin,
				caching: { disabled: true },
			})
		}

		// Production uses the provisioned Hyperdrive binding directly.
		// Other stages use the Hyperdrive connection for their own Neon branch,
		// and never the production database.
		const database =
			stage === "prd"
				? Cloudflare.Hyperdrive.Connection.lookup({ hyperdriveId: PRODUCTION_HYPERDRIVE_ID })
				: hyperdrive

		const appOrigin = domains.web ? `https://${domains.web}` : ""
		const apiOrigin = domains.api ? `https://${domains.api}` : appOrigin
		const syncOrigin = domains.sync ? `https://${domains.sync}` : ""

		const syncWorker = yield* Cloudflare.Worker("ElectricSync", {
			name: resolveWorkerName("electric-sync", stage),
			main: "./apps/electric-sync/src/index.ts",
			compatibility: { date: "2025-06-01", flags: ["nodejs_compat_v2"] },
			domain: domains.sync,
			env: {
				ENVIRONMENT: stage === "prd" ? "production" : stage,
				ELECTRIC_URL: process.env.ELECTRIC_URL ?? "https://electric.plutus.francismasha.dev",
				API_URL: appOrigin || apiOrigin,
				APP_ORIGIN: appOrigin,
				OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.loglane.dev",
				OTEL_EXPORTER_OTLP_PROTOCOL: "http/protobuf",
				OTEL_TRACES_EXPORTER: "otlp",
				OTEL_LOGS_EXPORTER: "otlp",
				OTEL_METRICS_EXPORTER: "otlp",
				OTEL_SERVICE_NAME: "plutus-electric-sync",
				OTEL_RESOURCE_ATTRIBUTES: `deployment.environment=${stage === "prd" ? "production" : stage},service.version=0.0.0`,
				LOGLANE_DATASET: "my-app",
			},
		})

		const apiWorker = yield* Cloudflare.Worker("Api", {
			name: stage === "prd" ? "plutus" : resolveWorkerName("api", stage),
			main: "./apps/api/src/index.ts",
			compatibility: { date: "2025-06-01", flags: ["nodejs_compat_v2"] },
			domain: stage === "prd" ? undefined : domains.api,
			assets: {
				directory: "./apps/web/dist",
				notFoundHandling: "single-page-application",
				runWorkerFirst: ["/api/*", "/health", "/v1/shape", "/v1/shape/*", "/otlp", "/otlp/*"],
			},
			crons: ["0 6 * * *", "0 */6 * * *", "0 0 * * *", "0 3 * * SUN"],
			env: {
				ENVIRONMENT: stage === "prd" ? "production" : stage,
				APP_ORIGIN: appOrigin,
				GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID ?? "",
				GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET ?? "",
				ELECTRIC_SYNC: syncWorker,
				AI: Cloudflare.Workers.AI(),
				OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.loglane.dev",
				OTEL_EXPORTER_OTLP_PROTOCOL: "http/protobuf",
				OTEL_TRACES_EXPORTER: "otlp",
				OTEL_LOGS_EXPORTER: "otlp",
				OTEL_METRICS_EXPORTER: "otlp",
				OTEL_SERVICE_NAME: "plutus-api",
				OTEL_RESOURCE_ATTRIBUTES: `deployment.environment=${stage === "prd" ? "production" : stage},service.version=0.0.0`,
				LOGLANE_DATASET: "my-app",
				...(database ? { HYPERDRIVE: database } : {}),
			},
		})

		const summary = {
			stage,
			apiUrl: domains.api ? `https://${domains.api}` : "",
			webUrl: domains.web ? `https://${domains.web}` : "",
			syncUrl: syncOrigin,
			hyperdrive: hyperdrive?.name,
			apiWorker: apiWorker.workerName,
			syncWorker: syncWorker.workerName,
		}

		return summary
	}),
)
