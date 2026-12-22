/**
 * Google OAuth redirect URI tests
 */
import { Effect } from "effect"
import { afterEach, describe, it, expect, vi } from "vitest"
import {
	GOOGLE_CALLBACK_ALIAS_PATH,
	GOOGLE_CALLBACK_PATH,
	exchangeCodeForTokens,
	getAuthorizationUrl,
	googleRedirectUri,
	isGoogleCallbackPath,
} from "./google.js"

const PRODUCTION_ORIGIN = "https://plutus.francismasha.dev"
const REGISTERED_REDIRECT_URI = `${PRODUCTION_ORIGIN}/api/auth/callback/google`

describe("Google OAuth callback path", () => {
	it("uses the registered /api/auth/callback/google path", () => {
		expect(GOOGLE_CALLBACK_PATH).toBe("/api/auth/callback/google")
		expect(googleRedirectUri(PRODUCTION_ORIGIN)).toBe(REGISTERED_REDIRECT_URI)
		expect(googleRedirectUri("https://plutus.francismasha.com")).toBe(
			"https://plutus.francismasha.com/api/auth/callback/google",
		)
	})

	it("treats the previous callback path as an alias", () => {
		expect(isGoogleCallbackPath(GOOGLE_CALLBACK_PATH)).toBe(true)
		expect(isGoogleCallbackPath(GOOGLE_CALLBACK_ALIAS_PATH)).toBe(true)
		expect(isGoogleCallbackPath("/api/auth/google")).toBe(false)
	})

	it("sends the registered redirect_uri on the Google authorization URL", () => {
		const url = new URL(
			getAuthorizationUrl(
				{
					clientId: "753433725981-hrfqu5e4ds8ptur0f5gbvtvv9fra4m3o.apps.googleusercontent.com",
					clientSecret: "secret",
					redirectUri: googleRedirectUri(PRODUCTION_ORIGIN),
				},
				"state-123",
			),
		)

		expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth")
		expect(url.searchParams.get("redirect_uri")).toBe(REGISTERED_REDIRECT_URI)
		expect(url.searchParams.get("state")).toBe("state-123")
	})
})

describe("Google token exchange", () => {
	afterEach(() => {
		vi.unstubAllGlobals()
	})

	it("posts the same registered redirect_uri used during authorization", async () => {
		const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
			const body = new URLSearchParams(String(init?.body ?? ""))
			expect(body.get("redirect_uri")).toBe(REGISTERED_REDIRECT_URI)
			expect(body.get("grant_type")).toBe("authorization_code")
			expect(body.get("code")).toBe("auth-code")

			return new Response(
				JSON.stringify({
					access_token: "token",
					token_type: "Bearer",
					expires_in: 3600,
					scope: "openid email profile",
				}),
				{ status: 200, headers: { "Content-Type": "application/json" } },
			)
		})
		vi.stubGlobal("fetch", fetchMock)

		const tokens = await Effect.runPromise(
			exchangeCodeForTokens(
				{
					clientId: "753433725981-hrfqu5e4ds8ptur0f5gbvtvv9fra4m3o.apps.googleusercontent.com",
					clientSecret: "secret",
					redirectUri: googleRedirectUri(PRODUCTION_ORIGIN),
				},
				"auth-code",
			),
		)

		expect(tokens.access_token).toBe("token")
		expect(fetchMock).toHaveBeenCalledOnce()
	})
})
