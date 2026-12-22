/**
 * Root Commands
 * 
 * Side effects triggered by root updates.
 */
import { fetchCurrentUser, signOut as signOutApi } from "../platform/auth"
import { RootMessage } from "./model"
import type { AppRoute } from "../route"
import { urlToAppRoute } from "../route"

export const checkSession = async (): Promise<RootMessage> => {
	const user = await fetchCurrentUser()
	return RootMessage.SessionResolved({ user })
}

export const signOut = async (): Promise<RootMessage> => {
	await signOutApi()
	return RootMessage.SessionResolved({ user: null })
}

export const navigate = (path: string): void => {
	window.history.pushState(null, "", path)
}

export const listenToPopState = (
	onPopState: (route: AppRoute) => void,
): (() => void) => {
	const handler = (): void => {
		onPopState(urlToAppRoute(new URL(window.location.href)))
	}
	window.addEventListener("popstate", handler)
	return () => window.removeEventListener("popstate", handler)
}
