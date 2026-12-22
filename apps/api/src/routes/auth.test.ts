/**
 * Auth route cookie and redirect tests
 */
import { Effect, Redacted } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import { describe, it, expect } from "vitest"
import { googleRedirectUri } from "../auth/google.js"
import {
	clearOAuthStateCookie,
	createOAuthStateCookie,
	handleGoogleCallback,
	handleGoogleLogin,
} from "./auth.js"

const origin = "https://plutus.francismasha.dev"
const config = {
	clientId: "753433725981-hrfqu5e4ds8ptur0f5gbvtvv9fra4m3o.apps.googleusercontent.com",
	clientSecret: "secret",
	redirectUri: googleRedirectUri(origin),
}

describe("Google login redirect", () => {
	it("redirects to Google with /api/auth/callback/google and a Path=/ state cookie", async () => {
		const response = await Effect.runPromise(handleGoogleLogin(config))
		const location = response.headers.get("Location")
		const cookies = response.headers.getSetCookie()

		expect(response.status).toBe(302)
		expect(location).toBeTruthy()

		const authUrl = new URL(location ?? "")
		expect(authUrl.searchParams.get("redirect_uri")).toBe(`${origin}/api/auth/callback/google`)

		expect(cookies).toHaveLength(1)
		expect(cookies[0]).toContain("oauth_state=")
		expect(cookies[0]).toContain("HttpOnly")
		expect(cookies[0]).toContain("Secure")
		expect(cookies[0]).toContain("SameSite=Lax")
		expect(cookies[0]).toContain("Path=/")
		expect(cookies[0]).toContain("Max-Age=600")
	})
})

describe("OAuth state cookie", () => {
	it("uses Path=/ so /api/auth/callback/google receives the cookie", () => {
		expect(createOAuthStateCookie("abc")).toContain("Path=/")
		expect(clearOAuthStateCookie()).toContain("Path=/")
		expect(clearOAuthStateCookie()).toContain("Max-Age=0")
	})
})

describe("Google callback guards", () => {
	it("rejects a missing authorization code", async () => {
		const response = await Effect.runPromise(
			handleGoogleCallback(config, null, "state", "state", origin).pipe(
				Effect.provide(PgClient.layer({ url: Redacted.make("postgres://localhost/unused") })),
			),
		)
		expect(response.status).toBe(400)
	})

	it("rejects a mismatched state cookie", async () => {
		const response = await Effect.runPromise(
			handleGoogleCallback(config, "code", "state", "other", origin).pipe(
				Effect.provide(PgClient.layer({ url: Redacted.make("postgres://localhost/unused") })),
			),
		)
		expect(response.status).toBe(400)
	})
})
