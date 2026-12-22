/**
 * CORS header copy tests
 */
import { describe, it, expect } from "vitest"
import { withCorsHeaders } from "./http.js"

describe("withCorsHeaders", () => {
	it("preserves both the session cookie and the cleared OAuth state cookie", () => {
		const headers = new Headers({ Location: "https://plutus.francismasha.dev/dashboard" })
		headers.append(
			"Set-Cookie",
			"plutus_session=abc; HttpOnly; Secure; SameSite=Lax; Path=/; Expires=Wed, 21 Jan 2026 07:28:00 GMT",
		)
		headers.append("Set-Cookie", "oauth_state=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0")

		const wrapped = withCorsHeaders(new Response(null, { status: 302, headers }))
		const cookies = wrapped.headers.getSetCookie()

		expect(wrapped.status).toBe(302)
		expect(wrapped.headers.get("Location")).toBe("https://plutus.francismasha.dev/dashboard")
		expect(wrapped.headers.get("Access-Control-Allow-Origin")).toBe("*")
		expect(cookies).toHaveLength(2)
		expect(cookies[0]).toContain("plutus_session=abc")
		expect(cookies[0]).toContain("SameSite=Lax")
		expect(cookies[0]).toContain("Secure")
		expect(cookies[0]).toContain("HttpOnly")
		expect(cookies[0]).toContain("Path=/")
		expect(cookies[1]).toContain("oauth_state=")
	})
})
