/**
 * Plutus ElectricSQL Shape Proxy
 * 
 * Auth-gated proxy for ElectricSQL shapes.
 * Validates user session and enforces user_id scoping on all synced shapes.
 * 
 * Routes:
 * - GET /v1/shape - Proxied shape subscription with auth enforcement
 */

interface Env {
	ELECTRIC_URL: string
	API_URL: string
	ENVIRONMENT: string
}

interface User {
	id: string
	email: string
	name: string | null
	avatarUrl: string | null
}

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

function enforceUserScope(url: URL, userId: string): URL {
	const enforcedUrl = new URL(url.toString())

	const existingWhere = enforcedUrl.searchParams.get("where")

	if (existingWhere) {
		const userIdCondition = `"user_id" = '${userId}'`
		if (!existingWhere.includes("user_id")) {
			enforcedUrl.searchParams.set("where", `(${existingWhere}) AND ${userIdCondition}`)
		}
	} else {
		enforcedUrl.searchParams.set("where", `"user_id" = '${userId}'`)
	}

	return enforcedUrl
}

async function handleShapeRequest(
	request: Request,
	env: Env,
	user: User,
): Promise<Response> {
	const url = new URL(request.url)
	const table = url.searchParams.get("table")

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
	]

	if (!table) {
		return new Response(JSON.stringify({ error: "Missing table parameter" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		})
	}

	const isPublic = publicTables.includes(table)
	const isUserScoped = userScopedTables.includes(table)

	if (!isPublic && !isUserScoped) {
		return new Response(JSON.stringify({ error: "Invalid table" }), {
			status: 400,
			headers: { "Content-Type": "application/json" },
		})
	}

	let targetUrl = new URL(`${env.ELECTRIC_URL}/v1/shape`)

	url.searchParams.forEach((value, key) => {
		targetUrl.searchParams.set(key, value)
	})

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
	headers.set("Access-Control-Allow-Origin", "*")
	headers.set("Access-Control-Allow-Methods", "GET, OPTIONS")
	headers.set("Access-Control-Allow-Headers", "Content-Type")

	return new Response(response.body, {
		status: response.status,
		headers,
	})
}

export default {
	async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
		const url = new URL(request.url)

		if (request.method === "OPTIONS") {
			return new Response(null, {
				headers: {
					"Access-Control-Allow-Origin": "*",
					"Access-Control-Allow-Methods": "GET, OPTIONS",
					"Access-Control-Allow-Headers": "Content-Type",
				},
			})
		}

		if (request.method !== "GET" || !url.pathname.startsWith("/v1/shape")) {
			return new Response(JSON.stringify({ error: "Not found" }), {
				status: 404,
				headers: { "Content-Type": "application/json" },
			})
		}

		const user = await validateSession(request, env)

		if (!user) {
			return new Response(JSON.stringify({ error: "Unauthorized" }), {
				status: 401,
				headers: { "Content-Type": "application/json" },
			})
		}

		return handleShapeRequest(request, env, user)
	},
}
