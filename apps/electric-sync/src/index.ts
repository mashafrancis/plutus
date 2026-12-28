/**
 * Plutus ElectricSQL Shape Proxy
 *
 * Auth-gated proxy for ElectricSQL shapes.
 * Validates user session and enforces user_id scoping on all synced shapes.
 *
 * Routes:
 * - GET /v1/shape - Proxied shape subscription with auth enforcement
 */

import { Effect, Metric, Option } from "effect"
import * as HttpHeaders from "effect/http/Headers"
import * as HttpTraceContext from "effect/http/HttpTraceContext"
import * as MapleCloudflareSDK from "@maple-dev/effect-sdk/cloudflare"
import { createWorkerTelemetry } from "../../api/src/lib/worker-otlp"

const telemetry = MapleCloudflareSDK.make({
	serviceName: "plutus-electric-sync",
	serviceVersion: "0.0.0",
	endpoint: "https://ingest.maple.dev",
	ingestKey: "maple_pk_Fm-4vxgt-mPWv39JOBA4jg2oX9_9qiUV",
	repositoryUrl: "https://github.com/mashafrancis/plutus",
})

const shapeRequests = Metric.counter("plutus.shape.requests", { incremental: true })

const knownTables = new Set([
	"exchange_rates",
	"categories",
	"accounts",
	"transactions",
	"subscriptions",
	"investments",
	"investment_snapshots",
	"goals",
	"notifications",
	"activities",
	"user_profiles",
	"user_settings",
])

const workerTelemetry = createWorkerTelemetry({
	maple: telemetry,
	serviceName: "plutus-electric-sync",
	serviceVersion: "0.0.0",
})

const telemetryEnv = (env: Env): Record<string, unknown> => ({
	...env,
	MAPLE_ENVIRONMENT: env.ENVIRONMENT,
})

interface Env {
	ELECTRIC_URL: string
	API_URL: string
	ENVIRONMENT: string
	APP_ORIGIN?: string
}

interface User {
	id: string
	email: string
	name: string | null
	avatarUrl: string | null
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

async function validateSession(request: Request, env: Env): Promise<User | null> {
	const cookie = request.headers.get("Cookie")
	if (!cookie) return null

	try {
		const response = await fetch(`${env.API_URL}/api/auth/me`, {
			headers: { Cookie: cookie },
		})

		if (!response.ok) return null

		const data = (await response.json()) as { user: User | null }
		return data.user
	} catch {
		return null
	}
}

function hasBalancedParentheses(expression: string): boolean {
	let depth = 0
	let quote: string | null = null
	for (let index = 0; index < expression.length; index++) {
		const char = expression[index]
		if (quote) {
			if (char === quote) {
				if (expression[index + 1] === quote) index++
				else quote = null
			}
			continue
		}
		if (char === "'" || char === '"') quote = char
		else if (char === "(") depth++
		else if (char === ")") {
			depth--
			if (depth < 0) return false
		}
	}
	return depth === 0 && quote === null
}

function enforceUserScope(url: URL, userId: string): URL {
	const enforcedUrl = new URL(url.toString())
	const userIdCondition = `"user_id" = '${userId}'`
	const existingWhere = enforcedUrl.searchParams.get("where")

	// The tenant predicate always wraps the client predicate. A client clause
	// that mentions user_id still stays inside its own parentheses.
	enforcedUrl.searchParams.set(
		"where",
		existingWhere ? `(${existingWhere}) AND (${userIdCondition})` : userIdCondition,
	)

	return enforcedUrl
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
	const origin = request.headers.get("Origin")
	const allowed = env.APP_ORIGIN?.trim()
	const headers: Record<string, string> = {
		"Access-Control-Allow-Methods": "GET, OPTIONS",
		"Access-Control-Allow-Headers": "Content-Type, traceparent",
		Vary: "Origin",
	}
	if (origin && allowed && origin === allowed) {
		headers["Access-Control-Allow-Origin"] = origin
		headers["Access-Control-Allow-Credentials"] = "true"
	}
	return headers
}

function jsonError(status: number, error: string, request: Request, env: Env): Response {
	return new Response(JSON.stringify({ error }), {
		status,
		headers: { "Content-Type": "application/json", ...corsHeaders(request, env) },
	})
}

async function handleShapeRequest(
	request: Request,
	env: Env,
	user: User,
): Promise<Response> {
	const url = new URL(request.url)

	const publicTables = ["exchange_rates"]
	const userScopedTables = [
		"categories",
		"accounts",
		"transactions",
		"subscriptions",
		"investments",
		"investment_snapshots",
		"goals",
		"notifications",
		"activities",
		"user_profiles",
		"user_settings",
		"budgets",
		"quick_add_templates",
	]

	const tables = url.searchParams.getAll("table")
	if (tables.length === 0 || !tables[0]) {
		return jsonError(400, "Missing table parameter", request, env)
	}
	if (tables.length > 1) {
		return jsonError(400, "Duplicate table parameter", request, env)
	}
	if (url.searchParams.getAll("where").length > 1) {
		return jsonError(400, "Duplicate where parameter", request, env)
	}

	const clientWhere = url.searchParams.get("where") ?? ""
	// Comments, statement separators, and unbalanced parentheses can escape the
	// parentheses that wrap the client predicate, which would detach the tenant
	// condition that follows it.
	if (/--|\/\*|\*\/|;|\\/.test(clientWhere) || !hasBalancedParentheses(clientWhere)) {
		return jsonError(400, "Invalid where parameter", request, env)
	}
	if (/\buser_id\b/i.test(clientWhere)) {
		return jsonError(400, "where parameter cannot reference user_id", request, env)
	}

	const table = tables[0]
	const isPublic = publicTables.includes(table)
	const isUserScoped = userScopedTables.includes(table)

	if (!isPublic && !isUserScoped) {
		return jsonError(400, "Invalid table", request, env)
	}

	if (!UUID_PATTERN.test(user.id)) {
		return jsonError(401, "Unauthorized", request, env)
	}

	let targetUrl = new URL(`${env.ELECTRIC_URL}/v1/shape`)

	for (const [key, value] of url.searchParams.entries()) {
		if (!targetUrl.searchParams.has(key)) targetUrl.searchParams.append(key, value)
	}
	targetUrl.searchParams.set("table", table)
	// Full rows keep unchanged columns on update messages.
	targetUrl.searchParams.set("replica", "full")

	if (isUserScoped) {
		targetUrl = enforceUserScope(targetUrl, user.id)
	}

	const proxyRequest = new Request(targetUrl.toString(), {
		method: request.method,
		headers: {
			Accept: "application/json",
		},
	})

	const response = await fetch(proxyRequest)

	const headers = new Headers(response.headers)
	headers.delete("Access-Control-Allow-Origin")
	headers.delete("Access-Control-Allow-Credentials")
	for (const [key, value] of Object.entries(corsHeaders(request, env))) headers.set(key, value)

	return new Response(response.body, {
		status: response.status,
		headers,
	})
}

const handleFetch = (request: Request, env: Env): Effect.Effect<Response, unknown> =>
	Effect.gen(function* () {
		const url = new URL(request.url)

		if (request.method === "OPTIONS") {
			return new Response(null, { headers: corsHeaders(request, env) })
		}

		if (request.method !== "GET" || !url.pathname.startsWith("/v1/shape")) {
			return jsonError(404, "Not found", request, env)
		}

		const user = yield* Effect.tryPromise(() => validateSession(request, env)).pipe(
			Effect.withSpan("session.validate"),
		)

		if (!user) {
			return jsonError(401, "Unauthorized", request, env)
		}

		return yield* Effect.tryPromise(() => handleShapeRequest(request, env, user))
	})

export default {
	async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url)
		const requestedTable = url.searchParams.get("table") ?? ""
		const table = knownTables.has(requestedTable) ? requestedTable : "invalid"
		const parent = Option.getOrUndefined(
			HttpTraceContext.fromHeaders(HttpHeaders.fromInput(request.headers)),
		)

		try {
			return await workerTelemetry.runPromise(
				env,
				handleFetch(request, env).pipe(
					Effect.tap((response) =>
						Effect.gen(function* () {
							const outcome =
								response.status < 400
									? "success"
									: response.status === 401
										? "unauthorized"
										: "rejected"
							yield* Effect.annotateCurrentSpan({
								"http.response.status_code": response.status,
								"shape.outcome": outcome,
							})
							yield* Metric.update(Metric.withAttributes(shapeRequests, { table, outcome }), 1)
						}),
					),
					Effect.flatMap((response) =>
						Effect.currentSpan.pipe(
							Effect.option,
							Effect.map((span) => {
								if (Option.isNone(span)) return response
								const headers = new Headers(response.headers)
								headers.set("traceparent", `00-${span.value.traceId}-${span.value.spanId}-01`)
								headers.append("Access-Control-Expose-Headers", "traceparent")
								return new Response(response.body, {
									status: response.status,
									statusText: response.statusText,
									headers,
								})
							}),
						),
					),
					Effect.withSpan("shape.proxy", {
						kind: "server",
						parent,
						attributes: {
							"http.request.method": request.method,
							"url.path": url.pathname,
							"shape.table": table,
							"shape.public": requestedTable === "exchange_rates",
						},
					}),
				),
			)
		} catch (error) {
			await workerTelemetry.recordUnhandled(env, error)
			throw error
		} finally {
			ctx.waitUntil(workerTelemetry.flush(env, telemetryEnv(env)))
		}
	},
}
