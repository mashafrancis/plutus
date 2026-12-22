export const SHORTCUT_EVENT = "plutus:shortcut"
export const SHORTCUT_STORAGE = "plutus-shortcut"

/** Reads and clears a shortcut that was requested before the transactions page mounted. */
export const takePendingShortcut = (): string | null => {
	if (typeof window === "undefined") return null
	const params = new URLSearchParams(window.location.search)
	const fromQuery = params.get("new") === "expense" ? "new" : params.get("focus") === "search" ? "search" : null
	if (fromQuery) {
		params.delete("new")
		params.delete("focus")
		const query = params.toString()
		window.history.replaceState(window.history.state, "", `${window.location.pathname}${query ? `?${query}` : ""}`)
	}
	try {
		const stored = sessionStorage.getItem(SHORTCUT_STORAGE)
		sessionStorage.removeItem(SHORTCUT_STORAGE)
		return stored ?? fromQuery
	} catch {
		return fromQuery
	}
}
