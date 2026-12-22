/**
 * Settings Page
 * 
 * User profile, preferences, notifications, and danger zone actions.
 */
import { html, cx } from "../kit/primitives/html"
import { Card, CardHeader, CardTitle, CardDescription, CardContent, CardFooter } from "../kit/primitives/Frame"
import { Badge } from "../kit/primitives/Badge"
import { Button } from "../kit/primitives/Button"
import { Input, Select, type SelectOption } from "../kit/primitives/Input"
import { Skeleton } from "../kit/primitives/Skeleton"
import { Dialog, DialogBackdrop, DialogHeader, DialogTitle, DialogContent, DialogFooter } from "../kit/primitives/Dialog"
import {
	userStore,
	loadUser,
	client,
	type UserProfile,
	type UserSettings,
	type LoadingState,
} from "../data"

const currencyOptions: SelectOption[] = [
	{ value: "USD", label: "US Dollar (USD)" },
	{ value: "EUR", label: "Euro (EUR)" },
	{ value: "GBP", label: "British Pound (GBP)" },
	{ value: "JPY", label: "Japanese Yen (JPY)" },
	{ value: "CAD", label: "Canadian Dollar (CAD)" },
	{ value: "AUD", label: "Australian Dollar (AUD)" },
	{ value: "CHF", label: "Swiss Franc (CHF)" },
]

const dateRangeOptions: SelectOption[] = [
	{ value: "7", label: "Last 7 days" },
	{ value: "14", label: "Last 14 days" },
	{ value: "30", label: "Last 30 days" },
	{ value: "60", label: "Last 60 days" },
	{ value: "90", label: "Last 90 days" },
]

interface SettingsModel {
	profile: UserProfile | null
	settings: UserSettings | null
	loading: LoadingState
	error: string | null
	dirty: boolean
	saving: boolean
	dialogOpen: "export" | "delete" | null
	exportLoading: boolean
}

let model: SettingsModel = {
	profile: null,
	settings: null,
	loading: "idle",
	error: null,
	dirty: false,
	saving: false,
	dialogOpen: null,
	exportLoading: false,
}

const renderProfileSection = (): string => {
	if (!model.profile) return ""

	return Card(
		{ class: "mb-6" },
		CardHeader(
			{},
			CardTitle({}, "Profile"),
			CardDescription({}, "Your personal information linked from your Google account."),
		),
		CardContent(
			{},
			html(
				"div",
				{ class: "flex items-center gap-4 mb-6" },
				model.profile.avatar
					? html("img", {
							src: model.profile.avatar,
							alt: "Avatar",
							class: "size-16 rounded-full",
						})
					: html(
							"div",
							{ class: "size-16 rounded-full bg-primary/10 flex items-center justify-center text-2xl font-bold text-primary" },
							model.profile.name?.[0]?.toUpperCase() || "?",
						),
				html(
					"div",
					{},
					html("h3", { class: "font-semibold text-lg" }, model.profile.name || "Unknown"),
					html("p", { class: "text-muted-foreground text-sm" }, `User ID: ${model.profile.id}`),
				),
			),
			html(
				"form",
				{ class: "space-y-4", "data-form": "profile" },
				html(
					"div",
					{ class: "space-y-2" },
					html("label", { class: "text-sm font-medium" }, "Display Name"),
					Input({
						name: "name",
						placeholder: "Your name",
						value: model.profile.name ?? "",
					}),
				),
			),
		),
	)
}

const renderPreferencesSection = (): string => {
	if (!model.settings) return ""

	return Card(
		{ class: "mb-6" },
		CardHeader(
			{},
			CardTitle({}, "Preferences"),
			CardDescription({}, "Customize your experience with display and regional settings."),
		),
		CardContent(
			{},
			html(
				"form",
				{ class: "space-y-6", "data-form": "preferences" },
				html(
					"div",
					{ class: "grid gap-4 sm:grid-cols-2" },
					html(
						"div",
						{ class: "space-y-2" },
						html("label", { class: "text-sm font-medium" }, "Base Currency"),
						Select({
							name: "baseCurrency",
							options: currencyOptions,
							value: model.settings.baseCurrency,
						}),
						html("p", { class: "text-xs text-muted-foreground" }, "Default currency for new accounts and transactions"),
					),
					html(
						"div",
						{ class: "space-y-2" },
						html("label", { class: "text-sm font-medium" }, "Dashboard Date Range"),
						Select({
							name: "dashboardDateRange",
							options: dateRangeOptions,
							value: String(model.settings.dashboardDateRange),
						}),
						html("p", { class: "text-xs text-muted-foreground" }, "Default time period for dashboard charts"),
					),
				),
			),
		),
	)
}

const renderNotificationsSection = (): string => {
	if (!model.settings) return ""

	const renderToggle = (name: string, label: string, description: string, checked: boolean): string => {
		return html(
			"div",
			{ class: "flex items-center justify-between p-4 border rounded-lg" },
			html(
				"div",
				{},
				html("h4", { class: "font-medium" }, label),
				html("p", { class: "text-sm text-muted-foreground" }, description),
			),
			html(
				"label",
				{ class: "relative inline-flex items-center cursor-pointer" },
				html("input", {
					type: "checkbox",
					name,
					class: "sr-only peer",
					...(checked ? { checked: "checked" } : {}),
				}),
				html(
					"div",
					{
						class: cx(
							"w-11 h-6 bg-muted rounded-full peer",
							"peer-checked:after:translate-x-full peer-checked:after:border-white",
							"after:content-[''] after:absolute after:top-0.5 after:left-[2px]",
							"after:bg-white after:rounded-full after:h-5 after:w-5 after:transition-all",
							"peer-checked:bg-primary",
						),
					},
				),
			),
		)
	}

	return Card(
		{ class: "mb-6" },
		CardHeader(
			{},
			CardTitle({}, "Notifications"),
			CardDescription({}, "Choose what you want to be notified about."),
		),
		CardContent(
			{},
			html(
				"form",
				{ class: "space-y-4", "data-form": "notifications" },
				renderToggle("notificationsEnabled", "In-App Notifications", "Receive notifications within the app", model.settings.notificationsEnabled),
				renderToggle("emailNotifications", "Email Notifications", "Receive important updates via email", model.settings.emailNotifications),
			),
		),
	)
}

const renderOnboardingSection = (): string => {
	if (!model.settings) return ""

	return Card(
		{ class: "mb-6" },
		CardHeader(
			{},
			CardTitle({}, "Onboarding"),
			CardDescription({}, "Track your setup progress."),
		),
		CardContent(
			{},
			html(
				"div",
				{ class: "flex items-center justify-between p-4 border rounded-lg" },
				html(
					"div",
					{},
					html("h4", { class: "font-medium" }, "Setup Complete"),
					html("p", { class: "text-sm text-muted-foreground" }, `Step ${model.settings.onboardingStep} of onboarding`),
				),
				model.settings.onboardingCompleted
					? Badge({ variant: "success" }, "Completed")
					: Badge({ variant: "warning" }, "In Progress"),
			),
		),
	)
}

const renderDangerZone = (): string => {
	return Card(
		{ class: "border-destructive/50" },
		CardHeader(
			{},
			CardTitle({}, "Danger Zone"),
			CardDescription({}, "Irreversible actions. Proceed with caution."),
		),
		CardContent(
			{},
			html(
				"div",
				{ class: "space-y-4" },
				html(
					"div",
					{ class: "flex items-center justify-between p-4 border border-muted rounded-lg" },
					html(
						"div",
						{},
						html("h4", { class: "font-medium" }, "Export Data"),
						html("p", { class: "text-sm text-muted-foreground" }, "Download all your financial data as a JSON file."),
					),
					Button({ variant: "outline", "data-action": "export-data" }, "Export"),
				),
				html(
					"div",
					{ class: "flex items-center justify-between p-4 border border-destructive/30 rounded-lg bg-destructive/5" },
					html(
						"div",
						{},
						html("h4", { class: "font-medium text-destructive" }, "Delete Account"),
						html("p", { class: "text-sm text-muted-foreground" }, "Permanently delete your account and all associated data."),
					),
					Button({ variant: "destructive", "data-action": "delete-account" }, "Delete"),
				),
			),
		),
	)
}

const renderExportDialog = (): string => {
	return Dialog(
		{ open: true },
		DialogBackdrop({ "data-action": "close-dialog" }),
		DialogHeader({}, DialogTitle({}, "Export Your Data")),
		DialogContent(
			{},
			html(
				"div",
				{ class: "space-y-4" },
				html("p", {}, "Your data export will include:"),
				html(
					"ul",
					{ class: "list-disc list-inside space-y-1 text-sm text-muted-foreground" },
					html("li", {}, "All accounts and balances"),
					html("li", {}, "All transactions"),
					html("li", {}, "All categories"),
					html("li", {}, "All subscriptions"),
					html("li", {}, "All investments"),
					html("li", {}, "All goals"),
					html("li", {}, "Your profile and settings"),
				),
				html("p", { class: "text-sm text-muted-foreground" }, "The download will start automatically after preparing your data."),
			),
		),
		DialogFooter(
			{},
			Button({ variant: "outline", "data-action": "close-dialog" }, "Cancel"),
			Button(
				{ variant: "default", "data-action": "confirm-export", ...(model.exportLoading ? { disabled: true } : {}) },
				model.exportLoading ? "Preparing..." : "Download Export",
			),
		),
	)
}

const renderDeleteDialog = (): string => {
	return Dialog(
		{ open: true },
		DialogBackdrop({ "data-action": "close-dialog" }),
		DialogHeader({}, DialogTitle({}, "Delete Account")),
		DialogContent(
			{},
			html(
				"div",
				{ class: "space-y-4" },
				html(
					"div",
					{ class: "p-4 bg-destructive/10 border border-destructive/30 rounded-lg" },
					html("p", { class: "text-destructive font-medium" }, "⚠️ This action cannot be undone"),
				),
				html("p", {}, "Deleting your account will permanently remove:"),
				html(
					"ul",
					{ class: "list-disc list-inside space-y-1 text-sm text-muted-foreground" },
					html("li", {}, "Your profile and authentication data"),
					html("li", {}, "All accounts, transactions, and financial data"),
					html("li", {}, "All goals, investments, and subscriptions"),
					html("li", {}, "All settings and preferences"),
				),
				html(
					"div",
					{ class: "space-y-2" },
					html("label", { class: "text-sm font-medium" }, 'Type "DELETE" to confirm'),
					Input({ name: "deleteConfirm", placeholder: "DELETE" }),
				),
			),
		),
		DialogFooter(
			{},
			Button({ variant: "outline", "data-action": "close-dialog" }, "Cancel"),
			Button({ variant: "destructive", "data-action": "confirm-delete" }, "Delete My Account"),
		),
	)
}

const renderDialog = (): string => {
	if (model.dialogOpen === "export") return renderExportDialog()
	if (model.dialogOpen === "delete") return renderDeleteDialog()
	return ""
}

export const renderSettingsPage = (): string => {
	if (model.loading === "loading" || model.loading === "idle") {
		return html(
			"div",
			{},
			html("h1", { class: "text-2xl font-bold mb-6" }, "Settings"),
			html(
				"div",
				{ class: "space-y-6" },
				...Array(3).fill(null).map(() =>
					html(
						"div",
						{ class: "border rounded-lg p-6 space-y-4" },
						Skeleton({ class: "h-6 w-32" }),
						Skeleton({ class: "h-4 w-64" }),
						html("div", { class: "grid gap-4 sm:grid-cols-2" }, Skeleton({ class: "h-10" }), Skeleton({ class: "h-10" })),
					),
				),
			),
		)
	}

	return html(
		"div",
		{ class: "space-y-8" },
		html(
			"div",
			{ class: "flex items-center justify-between" },
			html("h1", { class: "text-2xl font-bold" }, "Settings"),
			html(
				"div",
				{ class: "flex items-center gap-2" },
				model.dirty
					? html("span", { class: "text-sm text-muted-foreground" }, "Unsaved changes")
					: "",
				Button(
					{
						variant: "default",
						"data-action": "save-settings",
						...(!model.dirty || model.saving ? { disabled: true } : {}),
					},
					model.saving ? "Saving..." : "Save Changes",
				),
			),
		),
		renderProfileSection(),
		renderPreferencesSection(),
		renderNotificationsSection(),
		renderOnboardingSection(),
		renderDangerZone(),
		renderDialog(),
	)
}

export const initSettings = async (): Promise<void> => {
	model.loading = "loading"

	userStore.subscribe((state) => {
		if (state.data?.profile) model.profile = state.data.profile
		if (state.data?.settings) model.settings = state.data.settings
		model.loading = state.loading
		model.error = state.error
	})

	await loadUser()

	document.addEventListener("input", () => {
		model.dirty = true
	})
}

export const handleSettingsAction = async (action: string): Promise<void> => {
	if (action === "save-settings") {
		model.saving = true
		try {
			const profileForm = document.querySelector('[data-form="profile"]') as HTMLFormElement
			if (profileForm) {
				const formData = new FormData(profileForm)
				await client.user.updateProfile({
					name: (formData.get("name") as string) || null,
				})
			}

			const prefsForm = document.querySelector('[data-form="preferences"]') as HTMLFormElement
			const notifsForm = document.querySelector('[data-form="notifications"]') as HTMLFormElement

			const settingsUpdate: Partial<UserSettings> = {}

			if (prefsForm) {
				const formData = new FormData(prefsForm)
				settingsUpdate.baseCurrency = formData.get("baseCurrency") as string
				settingsUpdate.dashboardDateRange = parseInt(formData.get("dashboardDateRange") as string, 10) || 30
			}

			if (notifsForm) {
				const getCheckboxValue = (name: string): boolean => {
					const checkbox = notifsForm.querySelector(`[name="${name}"]`) as HTMLInputElement
					return checkbox?.checked ?? false
				}
				settingsUpdate.notificationsEnabled = getCheckboxValue("notificationsEnabled")
				settingsUpdate.emailNotifications = getCheckboxValue("emailNotifications")
			}

			if (Object.keys(settingsUpdate).length > 0) {
				await client.user.updateSettings(settingsUpdate)
			}

			model.dirty = false
			await loadUser()
		} catch (e) {
			console.error("Failed to save settings:", e)
			model.error = "Failed to save settings"
		} finally {
			model.saving = false
		}
	}
	if (action === "export-data") {
		model.dialogOpen = "export"
	}
	if (action === "delete-account") {
		model.dialogOpen = "delete"
	}
	if (action === "close-dialog") {
		model.dialogOpen = null
	}
	if (action === "confirm-export") {
		model.exportLoading = true
		try {
			const [
				accountsRes,
				transactionsRes,
				categoriesRes,
				subscriptionsRes,
				investmentsRes,
				goalsRes,
				profileRes,
				settingsRes,
			] = await Promise.all([
				client.accounts.list(),
				client.transactions.list(),
				client.categories.list(),
				client.subscriptions.list(),
				client.investments.list(),
				client.goals.list(true),
				client.user.profile(),
				client.user.settings(),
			])

			const exportData = {
				exportedAt: new Date().toISOString(),
				accounts: accountsRes.accounts,
				transactions: transactionsRes.transactions,
				categories: categoriesRes.categories,
				subscriptions: subscriptionsRes.subscriptions,
				investments: investmentsRes.investments,
				goals: goalsRes.goals,
				profile: profileRes.profile,
				settings: settingsRes.settings,
			}

			const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" })
			const url = URL.createObjectURL(blob)
			const a = document.createElement("a")
			a.href = url
			a.download = `plutus-export-${new Date().toISOString().split("T")[0]}.json`
			a.click()
			URL.revokeObjectURL(url)
			model.dialogOpen = null
		} catch (e) {
			console.error("Export failed:", e)
		} finally {
			model.exportLoading = false
		}
	}
	if (action === "confirm-delete") {
		const input = document.querySelector('[name="deleteConfirm"]') as HTMLInputElement
		if (input?.value === "DELETE") {
			alert("Account deletion is not implemented in this demo")
		} else {
			alert('Please type "DELETE" to confirm')
		}
	}
}
