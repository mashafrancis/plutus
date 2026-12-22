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
import { requireOwned, updateRecord } from "../lib/ownership.js"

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

		const changes = updateRecord(input, { name: "name", avatar: "avatar" })

		if (Object.keys(changes).length === 0) {
			return existing
		}

		changes.updated_at = new Date().toISOString()

		const rows = yield* sql`
			UPDATE user_profiles
			SET ${sql.update(changes)}
			WHERE user_id = ${userId}
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateUserProfile", message: String(e) })))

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

		yield* requireOwned(userId, "accounts", input.defaultAccountId)

		const changes = updateRecord(input, {
			baseCurrency: "base_currency",
			defaultAccountId: "default_account_id",
			notificationsEnabled: "notifications_enabled",
			emailNotifications: "email_notifications",
			dashboardDateRange: "dashboard_date_range",
			onboardingCompleted: "onboarding_completed",
			onboardingStep: "onboarding_step",
		})

		if (Object.keys(changes).length === 0) {
			return existing
		}

		changes.updated_at = new Date().toISOString()

		const rows = yield* sql`
			UPDATE user_settings
			SET ${sql.update(changes)}
			WHERE user_id = ${userId}
			RETURNING *
		`.pipe(Effect.mapError((e) => new DatabaseError({ operation: "updateUserSettings", message: String(e) })))

		yield* createActivity({
			userId,
			type: "settings.updated",
			entityId: existing.id,
			entityType: "user_settings",
			description: "Updated settings",
		})

		return mapSettingsRow(rows[0])
	})
