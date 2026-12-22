/**
 * User Profile & Settings Repository
 * 
 * CRUD operations for user profiles and settings with tenant scoping.
 */
import { Effect } from "effect"
import * as PgClient from "@effect/sql-pg/PgClient"
import type { UserId, AccountId, UserProfile, UserSettings } from "@plutus/db/schema"
import { DatabaseError } from "../lib/errors.js"
import { createActivity } from "../lib/activity.js"
import type { UpdateUserProfileInput, UpdateUserSettingsInput } from "../lib/schemas.js"

const mapProfileRow = (row: object): UserProfile => {
	const r = row as Record<string, unknown>
	return {
		id: r.id as string,
		userId: r.user_id as UserId,
		name: r.name as string | null,
		avatar: r.avatar as string | null,
		createdAt: new Date(r.created_at as string),
		updatedAt: new Date(r.updated_at as string),
	}
}

const mapSettingsRow = (row: object): UserSettings => {
	const r = row as Record<string, unknown>
	return {
		id: r.id as string,
		userId: r.user_id as UserId,
		baseCurrency: r.base_currency as string,
		defaultAccountId: r.default_account_id as AccountId | null,
		notificationsEnabled: r.notifications_enabled as boolean,
		emailNotifications: r.email_notifications as boolean,
		dashboardDateRange: Number(r.dashboard_date_range),
		onboardingCompleted: r.onboarding_completed as boolean,
		onboardingStep: Number(r.onboarding_step),
		createdAt: new Date(r.created_at as string),
		updatedAt: new Date(r.updated_at as string),
	}
}

export const getUserProfile = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM user_profiles
			WHERE user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getUserProfile", message: String(e) })))

		if (rows.length === 0) {
			const id = crypto.randomUUID()
			const now = new Date().toISOString()
			const newRows = yield* sql`
				INSERT INTO user_profiles (id, user_id, created_at, updated_at)
				VALUES (${id}, ${userId}, ${now}, ${now})
				ON CONFLICT (user_id) DO UPDATE SET updated_at = ${now}
				RETURNING *
			`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getUserProfile", message: String(e) })))
			return mapProfileRow(newRows[0])
		}

		return mapProfileRow(rows[0])
	})

export const updateUserProfile = (userId: UserId, input: UpdateUserProfileInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getUserProfile(userId)

		const setClauses: string[] = []
		if (input.name !== undefined) setClauses.push(`name = ${input.name === null ? "NULL" : `'${input.name.replace(/'/g, "''")}'`}`)
		if (input.avatar !== undefined) setClauses.push(`avatar = ${input.avatar === null ? "NULL" : `'${input.avatar}'`}`)

		if (setClauses.length === 0) {
			return existing
		}

		setClauses.push(`updated_at = '${new Date().toISOString()}'`)

		const rows = yield* sql.unsafe(`
			UPDATE user_profiles
			SET ${setClauses.join(", ")}
			WHERE user_id = '${userId}'
			RETURNING *
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateUserProfile", message: String(e) })))

		yield* createActivity({
			userId,
			type: "profile.updated",
			entityId: existing.id,
			entityType: "user_profile",
			description: "Updated profile",
		})

		return mapProfileRow(rows[0])
	})

export const getUserSettings = (userId: UserId) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient
		const rows = yield* sql`
			SELECT * FROM user_settings
			WHERE user_id = ${userId}
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getUserSettings", message: String(e) })))

		if (rows.length === 0) {
			const id = crypto.randomUUID()
			const now = new Date().toISOString()
			const newRows = yield* sql`
				INSERT INTO user_settings (id, user_id, base_currency, notifications_enabled, email_notifications, dashboard_date_range, onboarding_completed, onboarding_step, created_at, updated_at)
				VALUES (${id}, ${userId}, 'USD', true, true, 30, false, 0, ${now}, ${now})
				ON CONFLICT (user_id) DO UPDATE SET updated_at = ${now}
				RETURNING *
			`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "getUserSettings", message: String(e) })))
			return mapSettingsRow(newRows[0])
		}

		return mapSettingsRow(rows[0])
	})

export const updateUserSettings = (userId: UserId, input: UpdateUserSettingsInput) =>
	Effect.gen(function* () {
		const sql = yield* PgClient.PgClient

		const existing = yield* getUserSettings(userId)

		const setClauses: string[] = []
		if (input.baseCurrency !== undefined) setClauses.push(`base_currency = '${input.baseCurrency}'`)
		if (input.defaultAccountId !== undefined) setClauses.push(`default_account_id = ${input.defaultAccountId === null ? "NULL" : `'${input.defaultAccountId}'`}`)
		if (input.notificationsEnabled !== undefined) setClauses.push(`notifications_enabled = ${input.notificationsEnabled}`)
		if (input.emailNotifications !== undefined) setClauses.push(`email_notifications = ${input.emailNotifications}`)
		if (input.dashboardDateRange !== undefined) setClauses.push(`dashboard_date_range = ${input.dashboardDateRange}`)
		if (input.onboardingCompleted !== undefined) setClauses.push(`onboarding_completed = ${input.onboardingCompleted}`)
		if (input.onboardingStep !== undefined) setClauses.push(`onboarding_step = ${input.onboardingStep}`)

		if (setClauses.length === 0) {
			return existing
		}

		setClauses.push(`updated_at = '${new Date().toISOString()}'`)

		const rows = yield* sql.unsafe(`
			UPDATE user_settings
			SET ${setClauses.join(", ")}
			WHERE user_id = '${userId}'
			RETURNING *
		`).pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateUserSettings", message: String(e) })))

		yield* createActivity({
			userId,
			type: "settings.updated",
			entityId: existing.id,
			entityType: "user_settings",
			description: "Updated settings",
		})

		return mapSettingsRow(rows[0])
	})
