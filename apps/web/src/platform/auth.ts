/**
 * Auth Platform Service
 * 
 * Client-side auth operations against the API.
 */
import { clearQueryCache, setCacheUser } from "../data/query-cache"

export interface User {
	readonly id: string
	readonly email: string
	readonly name: string | null
	readonly avatarUrl: string | null
}

const API_BASE = ""

interface FetchUserResult {
	user: User | null
}

export const fetchCurrentUser = async (): Promise<User | null> => {
	try {
		const response = await fetch(`${API_BASE}/api/auth/me`, {
			credentials: "include",
		})

		if (!response.ok) {
			return null
		}

		const data: FetchUserResult = await response.json()
		setCacheUser(data.user?.id ?? null)
		return data.user
	} catch {
		return null
	}
}

export const signOut = async (): Promise<void> => {
	try {
		await fetch(`${API_BASE}/api/auth/logout`, {
			method: "POST",
			credentials: "include",
		})
	} catch {
		// Ignore errors
	}
	clearQueryCache()
	setCacheUser(null)
}

export const getGoogleAuthUrl = (): string => `${API_BASE}/api/auth/google`
