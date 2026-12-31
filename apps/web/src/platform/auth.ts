/**
 * Auth Platform Service
 * 
 * Client-side auth operations against the API.
 */
import { clearQueryCache, readCachedUser, rememberUser, setCacheUser } from "../data/query-cache"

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

		if (response.status === 401) {
			clearQueryCache()
			setCacheUser(null)
			return null
		}

		if (!response.ok) {
			return readCachedUser()
		}

		const data: FetchUserResult = await response.json()
		if (!data.user) {
			clearQueryCache()
			setCacheUser(null)
			return null
		}
		setCacheUser(data.user.id)
		rememberUser(data.user)
		return data.user
	} catch {
		return readCachedUser()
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
