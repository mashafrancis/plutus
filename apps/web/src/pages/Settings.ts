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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../kit/primitives/Card"
import { CheckboxView, NativeSelect } from "../kit/primitives/Controls"
import { Alert, Page, PageHeader } from "../kit/primitives/EmptyState"
import { Label } from "../kit/primitives/Input"
import { Skeleton } from "../kit/primitives/Skeleton"
import { currencies, ErrorState } from "../kit/composites/shared"
import {
	applyTheme,
	readTheme,
	saveTheme,
	THEME_EVENT,
	type ThemePreference,
} from "../platform/theme"
import { attempt, errorMessage, loading, loadStream, numberFrom, valueOf, type Loaded } from "./data"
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
				return Message.SettingsFailed({ message: errorMessage(error) })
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

const asTheme = (value: string): ThemePreference =>
	value === "light" || value === "dark" ? value : "system"

const settingsCard = <M, const C extends View.Children<M, never>>(
	h: Html.H<M>,
	options: { icon: IconName; title: string; description: string; boldIcon?: boolean },
	content: C,
) =>
	Card(h, {}, [
		CardHeader(h, {}, [
			h.div
				.class("flex items-center gap-2")
				.children(
					Icon(h, {
						name: options.icon,
						weight: options.boldIcon ? "bold" : "regular",
						className: "size-5",
					}),
					CardTitle(h, {}, [options.title]),
				),
			CardDescription(h, {}, [options.description]),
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
	}),
	update: {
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
		CurrencyChanged: ($, { value }) =>
			value
				? $.run(Save.make({ input: { baseCurrency: value }, message: "Currency updated" }))
				: $.model,
		AccountChanged: ($, { value }) =>
			value
				? $.run(Save.make({ input: { defaultAccountId: value }, message: "Default account updated" }))
				: $.model,
		DateRangeChanged: ($, { value }) =>
			$.run(
				Save.make({
					input: { dashboardDateRange: numberFrom(value, 30) },
					message: "Dashboard date range updated",
				}),
			),
		NotificationsChanged: ($, { checked }) =>
			$.run(
				Save.make({
					input: { notificationsEnabled: checked },
					message: checked ? "Notifications enabled" : "Notifications disabled",
				}),
			),
		EmailChanged: ($, { checked }) =>
			$.run(
				Save.make({
					input: { emailNotifications: checked },
					message: checked ? "Email notifications enabled" : "Email notifications disabled",
				}),
			),
		DetectCurrency: ($) => $.evolve({ detecting: true }).run(Detect.make()),
		SettingsSaved: ($, { message }) =>
			$.evolve({ status: message, statusTone: "success", detecting: false }).run(Load.make()),
		SettingsFailed: ($, { message }) =>
			$.evolve({ status: message, statusTone: "error", detecting: false }),
		ThemeChanged: ($, { theme }) =>
			$.evolve({ theme: asTheme(theme) }).run(ApplyTheme.make({ theme })),
		ThemeSynced: ($, { theme }) => $.evolve({ theme: asTheme(theme) }),
	},
	subscriptions: () => [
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
					description: "Customize your preferences and notifications",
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
				description: "Customize your preferences and notifications",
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
					description: "Set your base currency for calculations and display",
					boldIcon: true,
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
					description: "Configure your default account for transactions",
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
					description: "Customize your dashboard experience",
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
					icon: "bell",
					title: "Notifications",
					description: "Manage how you receive notifications",
				},
				[
					h.div
						.class("flex items-center justify-between")
						.children(
							CheckboxView(h, {
								key: "notifications",
								checked: settings.notificationsEnabled,
								label: "In-App Notifications",
								description: "Receive notifications within the app",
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
								description: "Receive important updates via email",
								onToggle: (checked) => Message.EmailChanged({ checked }),
							}),
						),
				],
			),
			settingsCard(
				h,
				{
					icon: "sun",
					title: "Appearance",
					description: "Choose how Plutus looks on this device",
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
					description: "Import, export, or erase your financial data",
				},
				[dataActions(h, (message) => Message.Data({ message }))],
			),
			...dataDialogs(h, model.dataTools, (message) => Message.Data({ message })),
		])
	},
})

export const initializeTheme = (): void => applyTheme(readTheme())
