/**
 * Google OAuth
 * 
 * First-party Google OAuth implementation with Postgres-backed user storage.
 */
import { Effect, Schema } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, User } from "@plutus/db/schema"

export interface GoogleAuthConfig {
	clientId: string
	clientSecret: string
	redirectUri: string
}

/** Registered Google OAuth callback path. Must match the OAuth client's authorized redirect URI. */
export const GOOGLE_CALLBACK_PATH = "/api/auth/callback/google"

/** Previous callback path kept as an alias so existing links still complete sign-in. */
export const GOOGLE_CALLBACK_ALIAS_PATH = "/api/auth/google/callback"

export const googleRedirectUri = (origin: string): string => `${origin}${GOOGLE_CALLBACK_PATH}`

export const isGoogleCallbackPath = (path: string): boolean =>
	path === GOOGLE_CALLBACK_PATH || path === GOOGLE_CALLBACK_ALIAS_PATH

const GoogleUserInfo = Schema.Struct({
	id: Schema.String,
	email: Schema.String,
	name: Schema.optional(Schema.String),
	picture: Schema.optional(Schema.String),
})

type GoogleUserInfo = typeof GoogleUserInfo.Type

const TokenResponse = Schema.Struct({
	access_token: Schema.String,
	token_type: Schema.String,
	expires_in: Schema.Number,
	id_token: Schema.optional(Schema.String),
	scope: Schema.String,
})

type TokenResponse = typeof TokenResponse.Type

export const getAuthorizationUrl = (config: GoogleAuthConfig, state: string): string => {
	const params = new URLSearchParams({
		client_id: config.clientId,
		redirect_uri: config.redirectUri,
		response_type: "code",
		scope: "openid email profile",
		state,
		access_type: "offline",
		prompt: "consent",
	})
	return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`
}

export const exchangeCodeForTokens = (config: GoogleAuthConfig, code: string) =>
	Effect.gen(function* () {
		const response = yield* Effect.tryPromise({
			try: () =>
				fetch("https://oauth2.googleapis.com/token", {
					method: "POST",
					headers: { "Content-Type": "application/x-www-form-urlencoded" },
					body: new URLSearchParams({
						client_id: config.clientId,
						client_secret: config.clientSecret,
						code,
						grant_type: "authorization_code",
						redirect_uri: config.redirectUri,
					}),
				}),
			catch: (e) => new Error(`Token exchange request failed: ${String(e)}`),
		})

		if (!response.ok) {
			const errorBody = yield* Effect.tryPromise({
				try: () => response.text(),
				catch: () => new Error("Failed to read error response"),
			})
			return yield* Effect.fail(new Error(`Token exchange failed: ${errorBody}`))
		}

		const json = yield* Effect.tryPromise({
			try: () => response.json() as Promise<unknown>,
			catch: (e) => new Error(`Failed to parse token response: ${String(e)}`),
		})

		return json as TokenResponse
	})

export const getUserInfo = (accessToken: string) =>
	Effect.gen(function* () {
		const response = yield* Effect.tryPromise({
			try: () =>
				fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
					headers: { Authorization: `Bearer ${accessToken}` },
				}),
			catch: (e) => new Error(`User info request failed: ${String(e)}`),
		})

		if (!response.ok) {
			return yield* Effect.fail(new Error(`User info request failed: ${response.status}`))
		}

		const json = yield* Effect.tryPromise({
			try: () => response.json() as Promise<unknown>,
			catch: (e) => new Error(`Failed to parse user info: ${String(e)}`),
		})

		return json as GoogleUserInfo
	})

export const findOrCreateUser = (googleUser: GoogleUserInfo) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const now = new Date().toISOString()

		const existing = yield* sql`
			SELECT id, email, google_id, name, avatar_url, created_at, updated_at 
			FROM users 
			WHERE google_id = ${googleUser.id}
		`.pipe(Effect.mapError((e) => new Error(`Failed to find user: ${String(e)}`)))

		if (existing.length > 0) {
			const row = existing[0]
			yield* sql.withTransaction(
				Effect.gen(function* () {
					yield* sql`
						UPDATE users
						SET name = ${googleUser.name ?? null}, avatar_url = ${googleUser.picture ?? null}, updated_at = ${now}
						WHERE id = ${row.id}
					`
					yield* sql`
						INSERT INTO user_profiles (id, user_id, name, avatar, created_at, updated_at)
						VALUES (${crypto.randomUUID()}, ${row.id}, ${googleUser.name ?? null}, ${googleUser.picture ?? null}, ${now}, ${now})
						ON CONFLICT (user_id) DO NOTHING
					`
					yield* sql`
						INSERT INTO user_settings (id, user_id, created_at, updated_at)
						VALUES (${crypto.randomUUID()}, ${row.id}, ${now}, ${now})
						ON CONFLICT (user_id) DO NOTHING
					`
				}),
			).pipe(Effect.mapError((e) => new Error(`Failed to update user: ${String(e)}`)))

			return {
				id: row.id as UserId,
				email: row.email as string,
				googleId: row.google_id as string,
				name: googleUser.name ?? null,
				avatarUrl: googleUser.picture ?? null,
				createdAt: new Date(row.created_at as string),
				updatedAt: new Date(now),
			} as User
		}

		const userId = crypto.randomUUID()
		yield* sql.withTransaction(
			Effect.gen(function* () {
				yield* sql`
					INSERT INTO users (id, email, google_id, name, avatar_url, created_at, updated_at)
					VALUES (${userId}, ${googleUser.email}, ${googleUser.id}, ${googleUser.name ?? null}, ${googleUser.picture ?? null}, ${now}, ${now})
				`

				yield* sql`
					INSERT INTO user_profiles (id, user_id, name, avatar, created_at, updated_at)
					VALUES (${crypto.randomUUID()}, ${userId}, ${googleUser.name ?? null}, ${googleUser.picture ?? null}, ${now}, ${now})
				`

				yield* sql`
					INSERT INTO user_settings (id, user_id, created_at, updated_at)
					VALUES (${crypto.randomUUID()}, ${userId}, ${now}, ${now})
				`
			}),
		).pipe(Effect.mapError((e) => new Error(`Failed to create user: ${String(e)}`)))

		return {
			id: userId as UserId,
			email: googleUser.email,
			googleId: googleUser.id,
			name: googleUser.name ?? null,
			avatarUrl: googleUser.picture ?? null,
			createdAt: new Date(now),
			updatedAt: new Date(now),
		} as User
	})
