/**
 * Session Management
 * 
 * Postgres-backed HTTP-only cookie sessions.
 */
import { Effect, Option } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, SessionId, User, Session } from "@plutus/db/schema"

const SESSION_COOKIE_NAME = "plutus_session"
const SESSION_DURATION_MS = 30 * 24 * 60 * 60 * 1000

export const createSession = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const sessionId = crypto.randomUUID() as SessionId
		const expiresAt = new Date(Date.now() + SESSION_DURATION_MS)
		const now = new Date()

		const result = yield* sql`
			INSERT INTO sessions (id, user_id, expires_at, created_at)
			VALUES (${sessionId}, ${userId}, ${expiresAt.toISOString()}, ${now.toISOString()})
			RETURNING id, user_id, expires_at, created_at
		`.pipe(Effect.mapError((e) => new Error(`Failed to create session: ${String(e)}`)))

		return {
			id: result[0].id as SessionId,
			userId: result[0].user_id as UserId,
			expiresAt: new Date(result[0].expires_at as string),
			createdAt: new Date(result[0].created_at as string),
		} as Session
	})

export const validateSession = (sessionId: SessionId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const now = new Date()

		if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sessionId)) {
			return Option.none<{ user: User; session: Session }>()
		}

		const result = yield* sql`
			SELECT 
				s.id as session_id,
				s.user_id as session_user_id,
				s.expires_at as session_expires_at,
				s.created_at as session_created_at,
				u.id as user_id,
				u.email,
				u.google_id,
				u.name,
				u.avatar_url,
				u.created_at as user_created_at,
				u.updated_at as user_updated_at
			FROM sessions s
			JOIN users u ON s.user_id = u.id
			WHERE s.id = ${sessionId} AND s.expires_at > ${now.toISOString()}
		`.pipe(Effect.mapError((e) => new Error(`Failed to validate session: ${String(e)}`)))

		if (result.length === 0) {
			return Option.none<{ user: User; session: Session }>()
		}

		const row = result[0]
		const session: Session = {
			id: row.session_id as SessionId,
			userId: row.session_user_id as UserId,
			expiresAt: new Date(row.session_expires_at as string),
			createdAt: new Date(row.session_created_at as string),
		}
		const user: User = {
			id: row.user_id as UserId,
			email: row.email as string,
			googleId: row.google_id as string,
			name: row.name as string | null,
			avatarUrl: row.avatar_url as string | null,
			createdAt: new Date(row.user_created_at as string),
			updatedAt: new Date(row.user_updated_at as string),
		}

		return Option.some({ user, session })
	})

export const deleteSession = (sessionId: SessionId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		yield* sql`DELETE FROM sessions WHERE id = ${sessionId}`.pipe(
			Effect.mapError((e) => new Error(`Failed to delete session: ${String(e)}`)),
		)
	})

export const getSessionFromCookie = (cookieHeader: string | null): Option.Option<SessionId> => {
	if (!cookieHeader) return Option.none()

	const cookies = cookieHeader.split(";").map((c) => c.trim())
	const sessionCookie = cookies.find((c) => c.startsWith(`${SESSION_COOKIE_NAME}=`))

	if (!sessionCookie) return Option.none()

	const sessionId = sessionCookie.split("=")[1]
	if (!sessionId) return Option.none()

	return Option.some(sessionId as SessionId)
}

export const createSessionCookie = (session: Session): string => {
	const expiresDate = session.expiresAt.toUTCString()
	return `${SESSION_COOKIE_NAME}=${session.id}; HttpOnly; Secure; SameSite=Lax; Path=/; Expires=${expiresDate}`
}

export const createLogoutCookie = (): string => {
	return `${SESSION_COOKIE_NAME}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0`
}
