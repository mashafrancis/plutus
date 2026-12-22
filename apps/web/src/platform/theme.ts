export type ThemePreference = "light" | "dark" | "system"

export const THEME_STORAGE_KEY = "plutus-theme"
export const THEME_EVENT = "plutus-theme-change"

export const readTheme = (): ThemePreference => {
	try {
		const stored = localStorage.getItem(THEME_STORAGE_KEY)
		if (stored === "light" || stored === "dark" || stored === "system") return stored
	} catch {
		// Storage can be unavailable in private browsing.
	}
	return "system"
}

export const isDarkTheme = (preference: ThemePreference): boolean =>
	preference === "dark" ||
	(preference === "system" &&
		typeof window !== "undefined" &&
		window.matchMedia("(prefers-color-scheme: dark)").matches)

export const applyTheme = (preference: ThemePreference): void => {
	const dark = isDarkTheme(preference)
	document.documentElement.classList.toggle("dark", dark)
	document.documentElement.style.colorScheme = dark ? "dark" : "light"
	const meta = document.querySelector('meta[name="theme-color"]')
	if (meta) meta.setAttribute("content", dark ? "#0b1215" : "#ffffff")
}

export const saveTheme = (preference: ThemePreference): void => {
	try {
		localStorage.setItem(THEME_STORAGE_KEY, preference)
	} catch {
		// Keep the visual change even if storage fails.
	}
	applyTheme(preference)
	window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: preference }))
}
