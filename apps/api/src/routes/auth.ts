/**
 * Auth Routes
 * 
 * GET /api/auth/google - Redirect to Google OAuth
 * GET /api/auth/callback/google - Handle OAuth callback
 * GET /api/auth/google/callback - Alias for the OAuth callback
 * GET /api/auth/me - Get current user
 * POST /api/auth/logout - Log out
 */
import { Effect, Option, Exit } from "effect"
import {
	type GoogleAuthConfig,
	getAuthorizationUrl,
	exchangeCodeForTokens,
	getUserInfo,
	findOrCreateUser,
} from "../auth/google.js"
import {
	createSession,
	deleteSession,
	createSessionCookie,
	createLogoutCookie,
} from "../auth/session.js"
import type { User, Session, SessionId } from "@plutus/db/schema"

const STATE_COOKIE_NAME = "oauth_state"

export const createOAuthStateCookie = (state: string): string =>
	`${STATE_COOKIE_NAME}=${state}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=600`

export const clearOAuthStateCookie = (): string =>
	`${STATE_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`

export const handleGoogleLogin = (config: GoogleAuthConfig) =>
	Effect.sync(() => {
		const state = crypto.randomUUID()
		const authUrl = getAuthorizationUrl(config, state)

		const headers = new Headers({ Location: authUrl })
		headers.append("Set-Cookie", createOAuthStateCookie(state))

		return new Response(null, {
			status: 302,
			headers,
		})
	})

export const handleGoogleCallback = (
	config: GoogleAuthConfig,
	code: string | null,
	state: string | null,
	storedState: string | null,
	origin: string,
) =>
	Effect.gen(function* () {
		if (!code) {
			return new Response("Missing authorization code", { status: 400 })
		}

		if (!state || !storedState || state !== storedState) {
			return new Response("Invalid state parameter", { status: 400 })
		}

		const tokensExit = yield* Effect.exit(exchangeCodeForTokens(config, code))
		if (Exit.isFailure(tokensExit)) {
			yield* Effect.logError(`Token exchange failed: ${tokensExit.cause}`)
			return new Response(null, {
				status: 302,
				headers: { Location: `${origin}/login?error=token_exchange_failed` },
			})
		}
		const tokens = tokensExit.value

		const userInfoExit = yield* Effect.exit(getUserInfo(tokens.access_token))
		if (Exit.isFailure(userInfoExit)) {
			yield* Effect.logError(`User info fetch failed: ${userInfoExit.cause}`)
			return new Response(null, {
				status: 302,
				headers: { Location: `${origin}/login?error=user_info_failed` },
			})
		}
		const userInfo = userInfoExit.value

		const user = yield* findOrCreateUser(userInfo)
		const session = yield* createSession(user.id)
		const sessionCookie = createSessionCookie(session)
		const headers = new Headers({ Location: `${origin}/dashboard` })
		headers.append("Set-Cookie", sessionCookie)
		headers.append("Set-Cookie", clearOAuthStateCookie())

		return new Response(null, {
			status: 302,
			headers,
		})
	})

export const handleGetMe = (currentUser: Option.Option<{ user: User; session: Session }>) =>
	Effect.sync(() =>
		Option.match(currentUser, {
			onNone: () =>
				new Response(JSON.stringify({ user: null }), {
					status: 200,
					headers: { "Content-Type": "application/json" },
				}),
			onSome: ({ user }) =>
				new Response(
					JSON.stringify({
						user: {
							id: user.id,
							email: user.email,
							name: user.name,
							avatarUrl: user.avatarUrl,
						},
					}),
					{
						status: 200,
						headers: { "Content-Type": "application/json" },
					},
				),
		}),
	)

export const handleLogout = (sessionId: Option.Option<SessionId>, origin: string) =>
	Effect.gen(function* () {
		if (Option.isSome(sessionId)) {
			yield* Effect.exit(deleteSession(sessionId.value))
		}

		const logoutCookie = createLogoutCookie()

		return new Response(null, {
			status: 302,
			headers: {
				Location: `${origin}/`,
				"Set-Cookie": logoutCookie,
			},
		})
	})
