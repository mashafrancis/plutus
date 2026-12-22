/**
 * Session cookie tests
 */
import { describe, it, expect } from "vitest"
import { createLogoutCookie, createSessionCookie } from "./session.js"
import type { Session, SessionId, UserId } from "@plutus/db/schema"

const session = {
	id: "11111111-1111-1111-1111-111111111111" as SessionId,
	userId: "22222222-2222-2222-2222-222222222222" as UserId,
	expiresAt: new Date("2026-01-21T07:28:00.000Z"),
	createdAt: new Date("2025-12-22T07:28:00.000Z"),
} as Session

describe("session cookies", () => {
	it("sets HttpOnly, Secure, SameSite=Lax, and Path=/ on the session cookie", () => {
		const cookie = createSessionCookie(session)

		expect(cookie.startsWith("plutus_session=11111111-1111-1111-1111-111111111111;")).toBe(true)
		expect(cookie).toContain("HttpOnly")
		expect(cookie).toContain("Secure")
		expect(cookie).toContain("SameSite=Lax")
		expect(cookie).toContain("Path=/")
		expect(cookie).toContain("Expires=")
	})

	it("clears the session cookie with the same flags", () => {
		const cookie = createLogoutCookie()

		expect(cookie).toContain("plutus_session=")
		expect(cookie).toContain("HttpOnly")
		expect(cookie).toContain("Secure")
		expect(cookie).toContain("SameSite=Lax")
		expect(cookie).toContain("Path=/")
		expect(cookie).toContain("Max-Age=0")
	})
})
