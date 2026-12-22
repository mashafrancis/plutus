/**
 * Plutus API Worker
 * 
 * Effect-based Cloudflare Worker with:
 * - Google OAuth authentication
 * - Postgres-backed sessions via Hyperdrive
 * - Health check endpoint
 * 
 * Routes:
 * - GET /api/health
 * - GET /api/auth/google
 * - GET /api/auth/google/callback
 * - GET /api/auth/me
 * - POST /api/auth/logout
 */
import { Effect, Option, Redacted, Exit } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { GoogleAuthConfig } from "./auth/google.js"
import { getSessionFromCookie, validateSession } from "./auth/session.js"
import { handleHealth } from "./routes/health.js"
import { handleGoogleLogin, handleGoogleCallback, handleGetMe, handleLogout } from "./routes/auth.js"
import type { SessionId } from "@plutus/db/schema"

interface Env {
	HYPERDRIVE: Hyperdrive
	DATABASE_URL?: string
	GOOGLE_CLIENT_ID: string
	GOOGLE_CLIENT_SECRET: string
	ENVIRONMENT: string
}

function getOrigin(request: Request, env: Env): string {
	const url = new URL(request.url)
	if (env.ENVIRONMENT === "production") {
		return "https://plutus.money"
	}
	return url.origin
}

function getCookie(request: Request, name: string): string | null {
	const cookieHeader = request.headers.get("Cookie")
	if (!cookieHeader) return null

	const cookies = cookieHeader.split(";").map((c) => c.trim())
	const cookie = cookies.find((c) => c.startsWith(`${name}=`))
	if (!cookie) return null

	return cookie.split("=")[1] || null
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
	const url = new URL(request.url)
	const path = url.pathname
	const method = request.method

	const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL

	if (!connectionString) {
		return new Response(JSON.stringify({ error: "Database not configured" }), {
			status: 500,
			headers: { "Content-Type": "application/json" },
		})
	}

	const origin = getOrigin(request, env)
	const redirectUri = `${origin}/api/auth/google/callback`

	const googleConfig: GoogleAuthConfig = {
		clientId: env.GOOGLE_CLIENT_ID,
		clientSecret: env.GOOGLE_CLIENT_SECRET,
		redirectUri,
	}

	const PgLive = PgClient.layer({
		url: Redacted.make(connectionString),
	})

	const handleRoute = Effect.gen(function* () {
		const sessionId = getSessionFromCookie(request.headers.get("Cookie"))
		const currentUser = yield* Option.match(sessionId, {
			onNone: () => Effect.succeed(Option.none()),
			onSome: (id) => validateSession(id),
		})

		if (method === "GET" && path === "/api/health") {
			const result = yield* handleHealth
			return new Response(JSON.stringify(result), {
				headers: { "Content-Type": "application/json" },
			})
		}

		if (method === "GET" && path === "/api/auth/google") {
			return yield* handleGoogleLogin(googleConfig)
		}

		if (method === "GET" && path === "/api/auth/google/callback") {
			const code = url.searchParams.get("code")
			const state = url.searchParams.get("state")
			const storedState = getCookie(request, "oauth_state")
			return yield* handleGoogleCallback(googleConfig, code, state, storedState, origin)
		}

		if (method === "GET" && path === "/api/auth/me") {
			return yield* handleGetMe(currentUser)
		}

		if (method === "POST" && path === "/api/auth/logout") {
			return yield* handleLogout(sessionId as Option.Option<SessionId>, origin)
		}

		return new Response(JSON.stringify({ error: "Not found" }), {
			status: 404,
			headers: { "Content-Type": "application/json" },
		})
	})

	const exit = await Effect.runPromiseExit(handleRoute.pipe(Effect.provide(PgLive)))

	if (Exit.isFailure(exit)) {
		return new Response(JSON.stringify({ error: String(exit.cause) }), {
			status: 500,
			headers: { "Content-Type": "application/json" },
		})
	}

	return exit.value
}

export default {
	async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
		const response = await handleRequest(request, env)

		return new Response(response.body, {
			status: response.status,
			headers: {
				...Object.fromEntries(response.headers.entries()),
				"Access-Control-Allow-Origin": "*",
				"Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
				"Access-Control-Allow-Headers": "Content-Type, Authorization",
			},
		})
	},
}
