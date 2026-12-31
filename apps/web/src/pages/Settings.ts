import { Effect, Queue, Schema, Stream } from "effect"
import type { View } from "effect/ui"
import { AsyncResult } from "effect/reactivity"
import { Command, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	accounts,
	user,
	type Account,
	type UpdateUserSettingsInput,
	type UserSettings,
} from "../data/client"
import { cn } from "../kit/cn"
import { Icon, type IconName } from "../kit/Icon"
import { Button } from "../kit/primitives/Button"
import { Card, CardContent, CardHeader, CardTitle } from "../kit/primitives/Card"
import { CheckboxView, NativeSelect } from "../kit/primitives/Controls"
import { Alert, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Label } from "../kit/primitives/Input"
import { Skeleton } from "../kit/primitives/Skeleton"
import { currencies, ErrorState } from "../kit/composites/shared"
import { drawingReadySubscription } from "../kit/lazy-drawing"
import {
	applyTheme,
	readTheme,
	saveTheme,
	THEME_EVENT,
	type ThemePreference,
} from "../platform/theme"
import { attempt, errorMessage, loaded, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"
import { forgetCached, patchCached, rememberChange, rollbackCached, showToast, takeChange } from "../data/optimistic"
import {
	DataMessage,
	DataModel,
	dataActions,
	dataDialogs,
	exportMessage,
	initialDataModel,
	updateData,
} from "./SettingsData"

interface SettingsData {
	readonly settings: UserSettings
	readonly accounts: ReadonlyArray<Account>
}

const Model = Schema.Struct({
	data: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	drawingEpoch: Schema.Number,
	theme: Schema.Literals(["light", "dark", "system"]),
	status: Schema.NullOr(Schema.String),
	statusTone: Schema.Literals(["success", "error"]),
	detecting: Schema.Boolean,
	dataTools: DataModel,
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Data: { message: DataMessage },
	Loaded: { result: Schema.Unknown },
	Retry: {},
	CurrencyChanged: { value: Schema.String },
	AccountChanged: { value: Schema.String },
	DateRangeChanged: { value: Schema.String },
	NotificationsChanged: { checked: Schema.Boolean },
	EmailChanged: { checked: Schema.Boolean },
	DetectCurrency: {},
	SettingsSaved: { message: Schema.String },
	SettingsFailed: { message: Schema.String },
	ThemeChanged: { theme: Schema.String },
	ThemeSynced: { theme: Schema.String },
	PreferenceChanged: { name: Schema.String, value: Schema.String },
	DrawingReady: {},
})
type Message = typeof Message.Type

const loadData = async (): Promise<SettingsData> => {
	const [settingsResult, accountResult] = await Promise.all([user.settings(), accounts.list()])
	return { settings: settingsResult.settings, accounts: accountResult.accounts }
}

const Load = Command.make("LoadSettings", {}, () =>
	attempt(loadData).pipe(Effect.map((result) => Message.Loaded({ result }))),
)

const Save = Command.make(
	"UpdateSettings",
	{ args: { input: Schema.Unknown, message: Schema.String } },
	({ input, message }) =>
		Effect.promise(async () => {
			try {
				await user.updateSettings(input as UpdateUserSettingsInput)
				return Message.SettingsSaved({ message })
			} catch (error) {
				rollbackCached("settings")
				return Message.SettingsFailed({ message: errorMessage(error) })
			} finally {
				settingsSaving = false
			}
		}),
)

const localeCurrencies: Record<string, string> = {
	KE: "KES",
	US: "USD",
	GB: "GBP",
	JP: "JPY",
	CA: "CAD",
	AU: "AUD",
	CH: "CHF",
	BR: "BRL",
	IN: "INR",
	CN: "CNY",
	DE: "EUR",
	FR: "EUR",
	ES: "EUR",
	IT: "EUR",
	NL: "EUR",
	IE: "EUR",
}

const currencyTimeZones: Record<string, ReadonlyArray<string>> = {
	KES: ["Africa/Nairobi"],
	USD: [
		"America/New_York",
		"America/Detroit",
		"America/Kentucky/Louisville",
		"America/Kentucky/Monticello",
		"America/Louisville",
		"America/Indiana/Indianapolis",
		"America/Indianapolis",
		"America/Indiana/Vincennes",
		"America/Indiana/Winamac",
		"America/Indiana/Marengo",
		"America/Indiana/Petersburg",
		"America/Indiana/Vevay",
		"America/Chicago",
		"America/Indiana/Tell_City",
		"America/Indiana/Knox",
		"America/Menominee",
		"America/North_Dakota/Center",
		"America/North_Dakota/New_Salem",
		"America/North_Dakota/Beulah",
		"America/Denver",
		"America/Boise",
		"America/Phoenix",
		"America/Los_Angeles",
		"America/Anchorage",
		"America/Juneau",
		"America/Sitka",
		"America/Metlakatla",
		"America/Yakutat",
		"America/Nome",
		"America/Adak",
		"Pacific/Honolulu",
		"America/Puerto_Rico",
		"America/St_Thomas",
		"Pacific/Guam",
		"Pacific/Saipan",
		"Pacific/Pago_Pago",
		"Pacific/Midway",
		"Pacific/Wake",
		"America/Guayaquil",
		"Pacific/Galapagos",
		"America/El_Salvador",
		"America/Panama",
		"Asia/Dili",
		"America/Kralendijk",
		"America/Tortola",
		"America/Grand_Turk",
		"Indian/Chagos",
		"Pacific/Chuuk",
		"Pacific/Kosrae",
		"Pacific/Pohnpei",
		"Pacific/Kwajalein",
		"Pacific/Majuro",
		"Pacific/Palau",
	],
	CAD: [
		"America/St_Johns",
		"America/Halifax",
		"America/Glace_Bay",
		"America/Moncton",
		"America/Goose_Bay",
		"America/Blanc-Sablon",
		"America/Toronto",
		"America/Iqaluit",
		"America/Atikokan",
		"America/Coral_Harbour",
		"America/Winnipeg",
		"America/Resolute",
		"America/Rankin_Inlet",
		"America/Regina",
		"America/Swift_Current",
		"America/Edmonton",
		"America/Cambridge_Bay",
		"America/Inuvik",
		"America/Vancouver",
		"America/Creston",
		"America/Dawson_Creek",
		"America/Fort_Nelson",
		"America/Whitehorse",
		"America/Dawson",
	],
	BRL: [
		"America/Noronha",
		"America/Belem",
		"America/Fortaleza",
		"America/Recife",
		"America/Araguaina",
		"America/Maceio",
		"America/Bahia",
		"America/Sao_Paulo",
		"America/Campo_Grande",
		"America/Cuiaba",
		"America/Santarem",
		"America/Porto_Velho",
		"America/Boa_Vista",
		"America/Manaus",
		"America/Eirunepe",
		"America/Rio_Branco",
	],
	GBP: ["Europe/London", "Europe/Guernsey", "Europe/Jersey", "Europe/Isle_of_Man"],
	CHF: ["Europe/Zurich", "Europe/Busingen", "Europe/Vaduz"],
	JPY: ["Asia/Tokyo"],
	INR: ["Asia/Kolkata", "Asia/Calcutta"],
	CNY: ["Asia/Shanghai", "Asia/Urumqi"],
	AUD: [
		"Antarctica/Macquarie",
		"Indian/Cocos",
		"Indian/Christmas",
		"Pacific/Norfolk",
	],
	EUR: [
		"Europe/Andorra",
		"Europe/Vienna",
		"Europe/Mariehamn",
		"Europe/Brussels",
		"Asia/Nicosia",
		"Asia/Famagusta",
		"Europe/Berlin",
		"Europe/Tallinn",
		"Europe/Madrid",
		"Africa/Ceuta",
		"Atlantic/Canary",
		"Europe/Helsinki",
		"Europe/Paris",
		"America/Cayenne",
		"America/Guadeloupe",
		"America/Martinique",
		"America/Marigot",
		"America/St_Barthelemy",
		"America/Miquelon",
		"Indian/Reunion",
		"Indian/Mayotte",
		"Indian/Kerguelen",
		"Europe/Athens",
		"Europe/Zagreb",
		"Europe/Dublin",
		"Europe/Rome",
		"Europe/Vilnius",
		"Europe/Luxembourg",
		"Europe/Riga",
		"Europe/Monaco",
		"Europe/Podgorica",
		"Europe/Malta",
		"Europe/Amsterdam",
		"Europe/Lisbon",
		"Atlantic/Madeira",
		"Atlantic/Azores",
		"Europe/Ljubljana",
		"Europe/Bratislava",
		"Europe/San_Marino",
		"Europe/Vatican",
	],
}

const timeZoneCurrencies = new Map(
	Object.entries(currencyTimeZones).flatMap(([currency, zones]) =>
		zones.map((zone) => [zone, currency] as const),
	),
)

export const detectCurrency = (timeZone: string, language: string): string => {
	const fromTimeZone = timeZoneCurrencies.get(timeZone)
	if (fromTimeZone) return fromTimeZone
	if (timeZone.startsWith("Australia/")) return "AUD"
	if (timeZone.startsWith("Europe/")) return "EUR"
	const region = language.split("-")[1]?.toUpperCase()
	if (region && localeCurrencies[region]) return localeCurrencies[region]
	return "KES"
}

const Detect = Command.make("DetectCurrency", {}, () =>
	Effect.promise(async () => {
		try {
			const detected = detectCurrency(
				Intl.DateTimeFormat().resolvedOptions().timeZone,
				navigator.language,
			)
			await user.updateSettings({ baseCurrency: detected })
			return Message.SettingsSaved({ message: `Currency auto-detected: ${detected}` })
		} catch (error) {
			return Message.SettingsFailed({ message: errorMessage(error) })
		}
	}),
)

const ApplyTheme = Command.make("ApplyTheme", { args: { theme: Schema.String } }, ({ theme }) =>
	Effect.sync(() => {
		saveTheme(theme === "light" || theme === "dark" ? theme : "system")
		return Message.ThemeSynced({ theme })
	}),
)

const dateRanges = [
	{ value: "7", label: "Last 7 days" },
	{ value: "14", label: "Last 14 days" },
	{ value: "30", label: "Last 30 days" },
	{ value: "60", label: "Last 60 days" },
	{ value: "90", label: "Last 90 days" },
]

const weekdayOptions = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"].map(
	(label, index) => ({ value: String(index), label }),
)

const ordinal = (day: number): string => {
	const suffix = day % 10 === 1 && day !== 11 ? "st" : day % 10 === 2 && day !== 12 ? "nd" : day % 10 === 3 && day !== 13 ? "rd" : "th"
	return `${day}${suffix}`
}

const monthStartOptions = [
	...Array.from({ length: 28 }, (_, index) => ({ value: String(index + 1), label: ordinal(index + 1) })),
	{ value: "31", label: "Last day of month" },
]

const booleanPreferences = new Set([
	"showCents",
	"showSign",
	"privacyMode",
	"calculatorEnabled",
	"incomeTracking",
	"noteSuggestions",
	"dailyCheckIn",
])
const numberPreferences = new Set([
	"firstWeekday",
	"firstDayOfMonth",
	"dailyCheckInHour",
	"upcomingChargeDays",
])

const preferenceUpdate = (
	name: string,
	value: string,
): { input: UpdateUserSettingsInput; message: string } | null => {
	if (booleanPreferences.has(name)) return { input: { [name]: value === "true" }, message: "Preference updated" }
	if (numberPreferences.has(name)) return { input: { [name]: numberFrom(value) }, message: "Preference updated" }
	if (name === "goalReminderDay") {
		return { input: { goalReminderDay: value === "" ? null : numberFrom(value) }, message: "Goal reminder updated" }
	}
	if (name === "numberEntry") {
		return { input: { numberEntry: value === "pre-dotted" ? "pre-dotted" : "standard" }, message: "Number entry updated" }
	}
	return null
}

const preferenceRow = (
	h: Html.H<Message>,
	options: {
		name: string
		label: string
		value: string
		options?: ReadonlyArray<{ value: string; label: string }>
		checked?: boolean
		description?: string
	},
) =>
	h.div
		.class("flex items-center justify-between gap-4")
		.children(
			options.checked === undefined
				? [
						Label(h, { for: options.name }, [options.label]),
						h.div.class("w-[200px]").children(
							NativeSelect(h, {
								name: options.name,
								value: options.value,
								options: options.options ?? [],
								onChange: (value) => Message.PreferenceChanged({ name: options.name, value }),
							}),
						),
					]
				: [
						CheckboxView(h, {
							key: options.name,
							checked: options.checked,
							label: options.label,
							description: options.description,
							onToggle: (checked) =>
								Message.PreferenceChanged({ name: options.name, value: String(checked) }),
						}),
					],
		)

const asTheme = (value: string): ThemePreference =>
	value === "light" || value === "dark" ? value : "system"

let settingsSaving = false

const prepareSettings = (model: Model, input: UpdateUserSettingsInput, message: string) => {
	if (settingsSaving) return null
	const data = valueOf(model.data as Loaded<SettingsData>)
	if (!data) return null
	settingsSaving = true
	rememberChange("settings", data)
	const next = { ...data, settings: { ...data.settings, ...input } }
	patchCached("settings", (key) => key.startsWith("GET /api/user/settings"), (value) => {
		const current = value as { settings?: UserSettings }
		return current.settings ? { ...current, settings: { ...current.settings, ...input } } : value
	})
	return { data: loaded(next), status: message, statusTone: "success" as const }
}

const settingsCard = <M, const C extends View.Children<M, never>>(
	h: Html.H<M>,
	options: { icon: IconName; title: string },
	content: C,
) =>
	Card(h, {}, [
		CardHeader(h, {}, [
			h.div
				.class("flex items-center gap-2")
				.children(
					Icon(h, {
						name: options.icon,
						className: "size-5",
					}),
					CardTitle(h, {}, [options.title]),
				),
		]),
		CardContent(h, { className: "flex flex-col gap-4" }, content),
	])

export const SettingsPage = Html.component({
	name: "SettingsPage",
	model: Model,
	message: Message,
}).make({
	init: () => ({
		data: loading<SettingsData>(),
		theme: readTheme(),
		status: null,
		statusTone: "success",
		detecting: false,
		dataTools: initialDataModel(),
			drawingEpoch: 0,
	}),
	update: {
		DrawingReady: ($) => $.evolve({ drawingEpoch: $.model.drawingEpoch + 1 }),
		Data: ($, { message }) => {
			const settings = valueOf($.model.data as Loaded<SettingsData>)?.settings
			const result = updateData($.model.dataTools, message, {
				defaultAccountId: settings?.defaultAccountId ?? null,
			})
			const commands = result.commands as ReadonlyArray<never>
			let next = $.evolve({ dataTools: result.model }).run(...commands)
			if (message._tag === "ExportFinished") {
				next = next.evolve({
					status: exportMessage(message.format, message.count),
					statusTone: "success",
				})
			}
			if (message._tag === "EraseFinished") {
				next = next
					.evolve({ status: "All your data has been erased.", statusTone: "success" })
					.run(Load.make())
			}
			if (message._tag === "ImportFinished") {
				next = next.evolve({
					status: `Imported ${message.result.imported} transaction${message.result.imported === 1 ? "" : "s"}.`,
					statusTone: "success",
				})
			}
			if (message._tag === "DataFailed" && $.model.dataTools.dialog === "none") {
				next = next.evolve({ status: message.message, statusTone: "error" })
			}
			return next
		},
		Loaded: ($, { result }) => $.evolve({ data: result as Loaded<SettingsData> }),
		Retry: ($) => $.evolve({ data: loading<SettingsData>() }).run(Load.make()),
		CurrencyChanged: ($, { value }) => {
			if (!value) return $.model
			const next = prepareSettings($.model, { baseCurrency: value }, "Currency updated")
			return next ? $.evolve(next).run(Save.make({ input: { baseCurrency: value }, message: "Currency updated" })) : $.model
		},
		AccountChanged: ($, { value }) => {
			if (!value) return $.model
			const next = prepareSettings($.model, { defaultAccountId: value }, "Default account updated")
			return next
				? $.evolve(next).run(Save.make({ input: { defaultAccountId: value }, message: "Default account updated" }))
				: $.model
		},
		DateRangeChanged: ($, { value }) => {
			const input = { dashboardDateRange: numberFrom(value, 30) }
			const next = prepareSettings($.model, input, "Dashboard date range updated")
			return next ? $.evolve(next).run(Save.make({ input, message: "Dashboard date range updated" })) : $.model
		},
		NotificationsChanged: ($, { checked }) => {
			const input = { notificationsEnabled: checked }
			const message = checked ? "Notifications enabled" : "Notifications disabled"
			const next = prepareSettings($.model, input, message)
			return next ? $.evolve(next).run(Save.make({ input, message })) : $.model
		},
		EmailChanged: ($, { checked }) => {
			const input = { emailNotifications: checked }
			const message = checked ? "Email notifications enabled" : "Email notifications disabled"
			const next = prepareSettings($.model, input, message)
			return next ? $.evolve(next).run(Save.make({ input, message })) : $.model
		},
		DetectCurrency: ($) => $.evolve({ detecting: true }).run(Detect.make()),
		SettingsSaved: ($, { message }) => {
			settingsSaving = false
			forgetCached("settings")
			takeChange("settings")
			return $.evolve({ status: message, statusTone: "success", detecting: false }).run(Load.make())
		},
		SettingsFailed: ($, { message }) => {
			settingsSaving = false
			const previous = takeChange<SettingsData>("settings")
			rollbackCached("settings")
			showToast(message)
			return $.evolve({
				status: message,
				statusTone: "error",
				detecting: false,
				data: previous ? loaded(previous) : $.model.data,
			})
		},
		ThemeChanged: ($, { theme }) =>
			$.evolve({ theme: asTheme(theme) }).run(ApplyTheme.make({ theme })),
		ThemeSynced: ($, { theme }) => $.evolve({ theme: asTheme(theme) }),
		PreferenceChanged: ($, { name, value }) => {
			const change = preferenceUpdate(name, value)
			if (!change) return $.model
			const next = prepareSettings($.model, change.input, change.message)
			return next ? $.evolve(next).run(Save.make({ input: change.input, message: change.message })) : $.model
		},
	},
	subscriptions: () => [
		drawingReadySubscription(Message.DrawingReady()),
		Subscription.make(
			"settings-data",
			loadStream(loadData, ["user_settings", "accounts"]).pipe(
				Stream.map((result) => Message.Loaded({ result })),
			),
		),
		Subscription.make(
			"settings-theme",
			Stream.callback<Message>((queue) =>
				Effect.gen(function* () {
					const onChange = () => {
						Queue.offerUnsafe(queue, Message.ThemeSynced({ theme: readTheme() }))
					}
					window.addEventListener(THEME_EVENT, onChange)
					yield* Effect.addFinalizer(() =>
						Effect.sync(() => window.removeEventListener(THEME_EVENT, onChange)),
					)
				}),
			),
		),
	],
	view: (h, model) => {
		const data = valueOf(model.data as Loaded<SettingsData>)
		if (!data) {
			if (AsyncResult.isFailure(model.data)) {
				return ErrorState(h, {
					message: "We couldn't load your settings.",
					onRetry: Message.Retry(),
				})
			}
			return Page(h, [
				PageHeader(h, {
					title: "Settings",
				}),
				...Array.from({ length: 4 }, (_, index) =>
					Card(h, {}, [
						CardHeader(h, {}, [
							h.div
								.class("flex items-center gap-2")
								.children(Skeleton(h, "h-5 w-5"), Skeleton(h, "h-5 w-24")),
							Skeleton(h, "h-4 w-64"),
						]),
						CardContent(h, {}, [
							h.div
								.class("flex items-center justify-between")
								.children(Skeleton(h, "h-4 w-32"), Skeleton(h, "h-8 w-[200px]")),
						]),
					]).key(String(index)),
				),
			])
		}

		const settings = data.settings
		const themeOptions: ReadonlyArray<{ value: ThemePreference; label: string; icon: IconName }> = [
			{ value: "light", label: "Light", icon: "sun" },
			{ value: "dark", label: "Dark", icon: "moon" },
			{ value: "system", label: "System", icon: "monitor" },
		]

		return Page(h, [
			PageHeader(h, {
				title: "Settings",
			}),
			model.status
				? Alert(h, {
						tone: model.statusTone === "error" ? "error" : "success",
						message: model.status,
					})
				: null,
			settingsCard(
				h,
				{
					icon: "currency-dollar",
					title: "Currency",
				},
				[
					h.div
						.class("flex items-center justify-between gap-4")
						.children(
							Label(h, { for: "currency" }, ["Base Currency"]),
							h.div.class("w-[200px]").children(
								NativeSelect(h, {
									name: "currency",
									value: settings.baseCurrency || "KES",
									options: currencies,
									onChange: (value) => Message.CurrencyChanged({ value }),
								}),
							),
						),
					h.div
						.class("flex justify-end")
						.children(
							Button(h, { variant: "outline", disabled: model.detecting }, [
								model.detecting ? "Detecting..." : "Auto-detect currency",
							]).on("click", Message.DetectCurrency()),
						),
				],
			),
			settingsCard(
				h,
				{
					icon: "wallet",
					title: "Accounts",
				},
				[
					h.div
						.class("flex items-center justify-between gap-4")
						.children(
							Label(h, { for: "defaultAccount" }, ["Default Account"]),
							h.div.class("w-[200px]").children(
								NativeSelect(h, {
									name: "defaultAccount",
									value: settings.defaultAccountId ?? "",
									placeholder: "Select account",
									options: data.accounts.map((account) => ({ value: account.id, label: account.name })),
									onChange: (value) => Message.AccountChanged({ value }),
								}),
							),
						),
				],
			),
			settingsCard(
				h,
				{
					icon: "gear",
					title: "Dashboard",
				},
				[
					h.div
						.class("flex items-center justify-between gap-4")
						.children(
							Label(h, { for: "dateRange" }, ["Default Date Range"]),
							h.div.class("w-[200px]").children(
								NativeSelect(h, {
									name: "dateRange",
									value: String(settings.dashboardDateRange),
									options: dateRanges,
									onChange: (value) => Message.DateRangeChanged({ value }),
								}),
							),
						),
				],
			),
			settingsCard(
				h,
				{
					icon: "calendar",
					title: "Time Frames",
				},
				[
					preferenceRow(h, {
						name: "firstWeekday",
						label: "Start of Week",
						value: String(settings.firstWeekday ?? 1),
						options: weekdayOptions,
					}),
					preferenceRow(h, {
						name: "firstDayOfMonth",
						label: "Start of Month",
						value: String(settings.firstDayOfMonth ?? 1),
						options: monthStartOptions,
					}),
				],
			),
			settingsCard(
				h,
				{
					icon: "currency-dollar",
					title: "Number Entry and Display",
				},
				[
					preferenceRow(h, {
						name: "numberEntry",
						label: "Number Entry",
						value: settings.numberEntry ?? "standard",
						options: [
							{ value: "standard", label: "Standard" },
							{ value: "pre-dotted", label: "Pre-dotted (cents shift in)" },
						],
					}),
					preferenceRow(h, {
						name: "calculatorEnabled",
						label: "Calculator",
						value: "",
						checked: settings.calculatorEnabled === true,
					}),
					preferenceRow(h, {
						name: "showCents",
						label: "Display Cents",
						value: "",
						checked: settings.showCents !== false,
					}),
					preferenceRow(h, {
						name: "showSign",
						label: "Display +/- Symbol",
						value: "",
						checked: settings.showSign !== false,
					}),
					preferenceRow(h, {
						name: "privacyMode",
						label: "Hide Amounts",
						value: "",
						checked: settings.privacyMode === true,
					}),
					preferenceRow(h, {
						name: "incomeTracking",
						label: "Income Tracking",
						value: "",
						checked: settings.incomeTracking !== false,
					}),
					preferenceRow(h, {
						name: "noteSuggestions",
						label: "Note Suggestions",
						value: "",
						checked: settings.noteSuggestions !== false,
					}),
				],
			),
			settingsCard(
				h,
				{
					icon: "bell",
					title: "Notifications",
				},
				[
					h.div
						.class("flex items-center justify-between")
						.children(
							CheckboxView(h, {
								key: "notifications",
								checked: settings.notificationsEnabled,
								label: "In-App Notifications",
								onToggle: (checked) => Message.NotificationsChanged({ checked }),
							}),
						),
					h.div
						.class("flex items-center justify-between")
						.children(
							CheckboxView(h, {
								key: "emailNotifications",
								checked: settings.emailNotifications,
								label: "Email Notifications",
								onToggle: (checked) => Message.EmailChanged({ checked }),
							}),
						),
					preferenceRow(h, {
						name: "dailyCheckIn",
						label: "Daily Check-in",
						value: "",
						checked: settings.dailyCheckIn === true,
					}),
					preferenceRow(h, {
						name: "dailyCheckInHour",
						label: "Check-in Time",
						value: String(settings.dailyCheckInHour ?? 20),
						options: Array.from({ length: 24 }, (_, hour) => ({
							value: String(hour),
							label: `${String(hour).padStart(2, "0")}:00 UTC`,
						})),
					}),
					preferenceRow(h, {
						name: "upcomingChargeDays",
						label: "Upcoming Charges Alert",
						value: String(settings.upcomingChargeDays ?? 3),
						options: [
							{ value: "0", label: "Off" },
							...Array.from({ length: 7 }, (_, index) => ({
								value: String(index + 1),
								label: `${index + 1} day${index === 0 ? "" : "s"} ahead`,
							})),
						],
					}),
					preferenceRow(h, {
						name: "goalReminderDay",
						label: "Goal and Debt Reminder",
						value: settings.goalReminderDay == null ? "" : String(settings.goalReminderDay),
						options: [
							{ value: "", label: "Off" },
							...Array.from({ length: 28 }, (_, index) => ({
								value: String(index + 1),
								label: `Day ${index + 1} of each month`,
							})),
						],
					}),
				],
			),
			settingsCard(
				h,
				{
					icon: "tag",
					title: "Categories and Quick Add",
				},
				[
					h.div
						.class("flex flex-wrap gap-2")
						.children(
							h.a
								.attrs({ href: "/categories", class: "inline-flex min-h-11 items-center rounded-md bg-muted px-3 text-sm font-medium hover:bg-muted/80" })
								.children("Manage categories"),
							h.a
								.attrs({ href: "/quick-add", class: "inline-flex min-h-11 items-center rounded-md bg-muted px-3 text-sm font-medium hover:bg-muted/80" })
								.children("Manage Quick Add"),
						),
				],
			),
			settingsCard(
				h,
				{
					icon: "sun",
					title: "Appearance",
				},
				[
					h.div
						.attrs({ class: "flex flex-wrap gap-2", role: "radiogroup", "aria-label": "Theme" })
						.children(
							themeOptions.map((option) =>
								Button(
									h,
									{
										variant: model.theme === option.value ? "default" : "outline",
										className: cn(model.theme === option.value && "pointer-events-none"),
									},
									[Icon(h, { name: option.icon }), option.label],
								)
									.key(option.value)
									.attrs({
										role: "radio",
										"aria-checked": model.theme === option.value ? "true" : "false",
									})
									.on("click", Message.ThemeChanged({ theme: option.value })),
							),
						),
				],
			),
			settingsCard(
				h,
				{
					icon: "download",
					title: "Data",
				},
				[dataActions(h, (message) => Message.Data({ message }))],
			),
			...dataDialogs(h, model.dataTools, (message) => Message.Data({ message })),
		])
	},
})

export const initializeTheme = (): void => applyTheme(readTheme())
