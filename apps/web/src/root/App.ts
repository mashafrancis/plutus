import { Effect, Queue, Schema, Stream } from "effect"
import { Command, Component, Head, Router, Subscription, UiSchema } from "effect/ui"
import { Html } from "effect/ui/html"
import {
	activities,
	notifications,
	user,
	type Activity,
	type Notification,
} from "../data/client"
import { readCachedUser } from "../data/query-cache"
import {
	TOAST_EVENT,
	announceDataChanged,
	rememberChange,
	rollbackCached,
	showToast,
	takeChange,
	forgetCached,
	patchCached,
	type ToastDetail,
} from "../data/optimistic"
import {
	accounts,
	budgets,
	categories,
	goals,
	investments,
	quickAdd,
	subscriptions,
	transactions,
} from "../data/client"
import { cn } from "../kit/cn"
import { formatRelativeDate, initialsOf, setAmountPreferences, getAmountPreferences } from "../kit/format"
import { Icon, type IconName } from "../kit/Icon"
import { Logo } from "../kit/Logo"
import { Button, buttonClass } from "../kit/primitives/Button"
import { Avatar } from "../kit/primitives/Controls"
import { MenuView } from "../kit/primitives/Menu"
import { PopoverView } from "../kit/primitives/Popover"
import { Separator } from "../kit/primitives/Skeleton"
import { PageSkeleton, PopoverSkeleton, type SkeletonPage } from "../kit/composites/page-skeleton"
import { DRAWING_READY_EVENT } from "../kit/lazy-drawing"
import { loadedPage, loadedView, loadRouteModule } from "../pages/route-modules"
import { fetchCurrentUser, signOut, type User } from "../platform/auth"
import {
	applyTheme,
	isDarkTheme,
	readTheme,
	saveTheme,
	THEME_EVENT,
	type ThemePreference,
} from "../platform/theme"
import { AppRoute, href, isAuthRequired, routeTitle, type RouteTag } from "../route"
import { SHORTCUT_EVENT, SHORTCUT_STORAGE } from "../platform/shortcuts"
import { loadStream, PAGE_READY_EVENT, valueOf, type Loaded } from "../pages/data"
import { AsyncResult } from "effect/reactivity"

interface ShellData {
	readonly notifications: ReadonlyArray<Notification>
	readonly activities: ReadonlyArray<Activity>
}

const UserSchema = Schema.Struct({
	id: Schema.String,
	email: Schema.String,
	name: Schema.NullOr(Schema.String),
	avatarUrl: Schema.NullOr(Schema.String),
})

const Model = Schema.Struct({
	route: Schema.Unknown,
	session: Schema.Literals(["resolving", "signed-in", "signed-out"]),
	user: Schema.NullOr(UserSchema),
	mobileOpen: Schema.Boolean,
	userMenuOpen: Schema.Boolean,
	notificationsOpen: Schema.Boolean,
	activityOpen: Schema.Boolean,
	themeMenuOpen: Schema.Boolean,
	theme: Schema.Literals(["light", "dark", "system"]),
	shell: AsyncResult.Schema({ success: Schema.Unknown, error: Schema.String }),
	preferencesKey: Schema.String,
	shownRoute: Schema.Unknown,
	navPending: Schema.Boolean,
	progressVisible: Schema.Boolean,
	pageEpoch: Schema.Number,
	routeError: Schema.NullOr(Schema.String),
	toast: Schema.NullOr(Schema.String),
	toastUndo: Schema.NullOr(Schema.Struct({ resource: Schema.String, id: Schema.String })),
})
type Model = typeof Model.Type

const Message = UiSchema.TaggedEnum({
	Navigated: { route: Schema.Unknown },
	SessionResolved: { user: Schema.NullOr(UserSchema) },
	SignedOut: {},
	SignOut: {},
	MobileChanged: { open: Schema.Boolean },
	UserMenuChanged: { open: Schema.Boolean },
	NotificationsChanged: { open: Schema.Boolean },
	ActivityChanged: { open: Schema.Boolean },
	ThemeMenuChanged: { open: Schema.Boolean },
	ThemeSelected: { theme: Schema.String },
	ThemeSynced: { theme: Schema.String },
	SystemThemeChanged: {},
	ShellLoaded: { result: Schema.Unknown },
	MarkRead: { id: Schema.String },
	MarkAllRead: {},
	DeleteNotification: { id: Schema.String },
	PreferencesLoaded: { key: Schema.String },
	ShortcutNewExpense: {},
	PageReady: {},
	ProgressShown: {},
	RouteModuleLoaded: {},
	RouteModuleFailed: {},
	RetryRoute: {},
	ToastShown: { message: Schema.String, undo: Schema.NullOr(Schema.Struct({ resource: Schema.String, id: Schema.String })) },
	ToastCleared: {},
	RestoreFinished: {},
	UndoDelete: {},
	NotificationFailed: {},
})
type Message = typeof Message.Type

const routeOf = (model: Model): AppRoute => model.route as AppRoute

const skeletonFor = (route: AppRoute): SkeletonPage => {
	if (route._tag === "Transactions") return "transactions"
	if (route._tag === "Accounts") return "accounts"
	if (route._tag === "AccountDetail") return "account"
	if (route._tag === "Insights") return "insights"
	if (route._tag === "Budgets") return "budgets"
	if (route._tag === "Categories") return "categories"
	if (route._tag === "QuickAdd") return "quick-add"
	if (route._tag === "Subscriptions") return "subscriptions"
	if (route._tag === "Investments") return "investments"
	if (route._tag === "Goals") return "goals"
	if (route._tag === "Settings") return "settings"
	return "dashboard"
}

const routeKey = (route: AppRoute): string =>
	route._tag === "AccountDetail" ? `AccountDetail:${route.params.accountId}` : route._tag

const LoadRoute = Command.make("LoadRoute", { args: { tag: Schema.String } }, ({ tag }) =>
	Effect.promise(async () => {
		try {
			await loadRouteModule(tag)
			return Message.RouteModuleLoaded()
		} catch {
			return Message.RouteModuleFailed()
		}
	}),
)

const LoadSession = Command.make("LoadSession", {}, () =>
	Effect.promise(async () => Message.SessionResolved({ user: await fetchCurrentUser() })),
)

const SignOut = Command.make("SignOut", {}, () =>
	Effect.promise(async () => {
		await signOut()
		return Message.SignedOut()
	}),
)

const navigate = (route: AppRoute) => Command.asNoop(Router.replace(AppRoute, route))

const loadShell = async (): Promise<ShellData> => {
	const [notificationResult, activityResult] = await Promise.all([
		notifications.list(false, 50),
		activities.list(20),
	])
	return {
		notifications: notificationResult.notifications,
		activities: activityResult.activities,
	}
}

const NotificationAction = Command.make(
	"NotificationAction",
	{ args: { action: Schema.String, id: Schema.String } },
	({ action, id }) =>
		Effect.promise(async () => {
			try {
				if (action === "read") await notifications.markRead([id])
				if (action === "all") await notifications.markAllRead()
				if (action === "delete") await notifications.delete(id)
				forgetCached("notifications")
				takeChange("notifications")
			} catch (error) {
				rollbackCached("notifications")
				showToast(error instanceof Error ? error.message : "Could not update notifications.")
				return Message.NotificationFailed()
			}
			return LoadShellMessage()
		}),
)

const restoreByResource = async (resource: string, id: string): Promise<void> => {
	if (resource === "transactions") await transactions.restore(id)
	else if (resource === "accounts") await accounts.restore(id)
	else if (resource === "categories") await categories.restore(id)
	else if (resource === "budgets") await budgets.restore(id)
	else if (resource === "goals") await goals.restore(id)
	else if (resource === "subscriptions") await subscriptions.restore(id)
	else if (resource === "investments") await investments.restore(id)
	else if (resource === "quick-add") await quickAdd.restore(id)
}

const RestoreDeleted = Command.make(
	"RestoreDeleted",
	{ args: { resource: Schema.String, id: Schema.String } },
	({ resource, id }) =>
		Effect.promise(async () => {
			try {
				await restoreByResource(resource, id)
				announceDataChanged()
				return Message.RestoreFinished()
			} catch (error) {
				showToast(error instanceof Error ? error.message : "Could not undo that delete.")
				return Message.RestoreFinished()
			}
		}),
)

const loadedShell = (shell: ShellData) => AsyncResult.success<ShellData, string>(shell)

const optimisticShell = (shell: ShellData, action: "read" | "all" | "delete", id: string): ShellData => {
	rememberChange("notifications", shell)
	const notificationsNext =
		action === "delete"
			? shell.notifications.filter((item) => item.id !== id)
			: shell.notifications.map((item) =>
					action === "all" || item.id === id ? { ...item, isRead: true } : item,
				)
	patchCached("notifications", (key) => key.startsWith("GET /api/notifications"), (value) => {
		const current = value as { notifications?: Notification[] }
		if (!Array.isArray(current.notifications)) return value
		return {
			...current,
			notifications:
				action === "delete"
					? current.notifications.filter((item) => item.id !== id)
					: current.notifications.map((item) =>
							action === "all" || item.id === id ? { ...item, isRead: true } : item,
						),
		}
	})
	return { ...shell, notifications: notificationsNext }
}

const LoadShellMessage = async (): Promise<Message> => {
	try {
		return Message.ShellLoaded({
			result: AsyncResult.success<ShellData, string>(await loadShell()),
		})
	} catch {
		return Message.ShellLoaded({
			result: AsyncResult.success<ShellData, string>({ notifications: [], activities: [] }),
		})
	}
}

const ApplyTheme = Command.make("ApplyRootTheme", { args: { theme: Schema.String } }, ({ theme }) =>
	Effect.sync(() => {
		saveTheme(theme === "light" || theme === "dark" ? theme : "system")
		return Message.ThemeSynced({ theme })
	}),
)

const asTheme = (value: string): ThemePreference =>
	value === "light" || value === "dark" ? value : "system"

const navLinks: ReadonlyArray<{ tag: RouteTag; href: string; label: string; icon: IconName }> = [
	{ tag: "Dashboard", href: href.dashboard, label: "Dashboard", icon: "squares-four" },
	{ tag: "Transactions", href: href.transactions, label: "Transactions", icon: "receipt" },
	{ tag: "Insights", href: href.insights, label: "Insights", icon: "chart-line-up" },
	{ tag: "Budgets", href: href.budgets, label: "Budgets", icon: "chart-pie-slice" },
	{ tag: "Categories", href: href.categories, label: "Categories", icon: "tag" },
	{ tag: "Accounts", href: href.accounts, label: "Accounts", icon: "bank" },
	{ tag: "Subscriptions", href: href.subscriptions, label: "Subscriptions", icon: "repeat" },
	{ tag: "Investments", href: href.investments, label: "Investments", icon: "trend-up" },
	{ tag: "Goals", href: href.goals, label: "Goals", icon: "target" },
]

const linkClass = (active: boolean) =>
	cn(
		"flex min-h-11 items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
		active ? "bg-primary/10 font-medium text-primary" : "text-sidebar-foreground/70",
	)

const tabLinks = navLinks.filter((link) =>
	link.tag === "Dashboard" || link.tag === "Transactions" || link.tag === "Insights" || link.tag === "Budgets",
)

const isActive = (route: AppRoute, tag: RouteTag): boolean =>
	route._tag === tag || (tag === "Accounts" && route._tag === "AccountDetail")

const notificationIcon = (type: Notification["type"]): IconName => {
	switch (type) {
		case "subscription_renewal":
			return "arrows-clockwise"
		case "goal_reached":
			return "target"
		case "budget_exceeded":
			return "chart-pie-slice"
		default:
			return "info"
	}
}

const notificationColor = (type: Notification["type"]): string => {
	switch (type) {
		case "subscription_renewal":
			return "text-chart-5 bg-chart-5/10"
		case "goal_reached":
			return "text-chart-2 bg-chart-2/10"
		case "budget_exceeded":
			return "text-destructive bg-destructive/10"
		default:
			return "text-primary bg-primary/10"
	}
}

const activityIcon = (activity: Activity): IconName => {
	if (activity.type.startsWith("delete_")) return "trash"
	switch (activity.entityType) {
		case "account":
			return "bank"
		case "transaction":
			return "arrow-up-right"
		case "investment":
			return "trend-up"
		case "goal":
			return "target"
		case "subscription":
			return "arrows-clockwise"
		default:
			return "lightning"
	}
}

const activityColor = (activity: Activity): string => {
	if (activity.type.startsWith("delete_")) return "text-destructive bg-destructive/10"
	switch (activity.entityType) {
		case "account":
			return "text-primary bg-primary/10"
		case "transaction":
			return "text-chart-2 bg-chart-2/10"
		case "investment":
			return "text-chart-4 bg-chart-4/10"
		case "goal":
			return "text-chart-3 bg-chart-3/10"
		case "subscription":
			return "text-chart-5 bg-chart-5/10"
		default:
			return "text-primary bg-primary/10"
	}
}

const guard = (route: AppRoute, session: Model["session"]): AppRoute | null => {
	if (session === "resolving") return null
	if (session === "signed-out" && isAuthRequired(route)) return AppRoute.SignIn()
	if (session === "signed-in" && route._tag === "SignIn") return AppRoute.Dashboard()
	return null
}

const AppComponent = Html.component({
	name: "PlutusApp",
	props: Schema.Struct({ route: Schema.Unknown }),
	model: Model,
	message: Message,
	children: ({ model }) => {
		const route = (model as Model).route as AppRoute
		const shown = ((model as Model).shownRoute as AppRoute | undefined) ?? route
		const signedIn = (model as Model).session === "signed-in"
		const userKey = (model as Model).user?.id ?? ""
		const wants = (tag: AppRoute["_tag"]) =>
			signedIn && (route._tag === tag || shown._tag === tag)
		const detailId =
			route._tag === "AccountDetail"
				? route.params.accountId
				: shown._tag === "AccountDetail"
					? shown.params.accountId
					: ""
		void (model as Model).pageEpoch
		const child = (tag: AppRoute["_tag"], key: string, props?: { accountId: string }) => {
			const page = loadedPage(tag)
			if (!wants(tag) || !page) return null
			return props
				? Component.child(page as typeof import("../pages/AccountDetail").AccountDetailPage, { key, props })
				: Component.child(page as typeof import("../pages/Dashboard").DashboardPage, { key })
		}
		return {
			dashboard: child("Dashboard", `dashboard-${userKey}`),
			accounts: child("Accounts", `accounts-${userKey}`),
			accountDetail: child("AccountDetail", `account-${userKey}-${detailId}`, { accountId: detailId }),
			transactions: child("Transactions", `transactions-${userKey}`),
			insights: child("Insights", `insights-${userKey}`),
			budgets: child("Budgets", `budgets-${userKey}`),
			categories: child("Categories", `categories-${userKey}`),
			quickAdd: child("QuickAdd", `quick-add-${userKey}-${(model as Model).preferencesKey}`),
			subscriptions: child("Subscriptions", `subscriptions-${userKey}`),
			investments: child("Investments", `investments-${userKey}`),
			goals: child("Goals", `goals-${userKey}`),
			settings: child("Settings", `settings-${userKey}`),
		}
	},
}).make({
	init: ($) => {
		const cached = readCachedUser()
		return $.set({
			route: $.props.route,
			session: cached ? "signed-in" : "resolving",
			user: cached as User | null,
			mobileOpen: false,
			userMenuOpen: false,
			notificationsOpen: false,
			activityOpen: false,
			themeMenuOpen: false,
			theme: readTheme(),
			shell: AsyncResult.initial<ShellData, string>(true),
			preferencesKey: "",
			shownRoute: $.props.route,
			navPending: false,
			progressVisible: false,
			pageEpoch: 0,
			routeError: null,
			toast: null,
			toastUndo: null,
		})
			.run(LoadSession.make())
			.run(LoadRoute.make({ tag: (($.props.route as AppRoute)._tag) }))
	},
	update: {
		Navigated: ($, { route }) => {
			const next = route as AppRoute
			const redirect = guard(next, $.model.session)
			const resolved = redirect ?? next
			const pending = $.model.session === "signed-in" && routeKey(resolved) !== routeKey($.model.shownRoute as AppRoute)
			const updated = $.evolve({
				route: resolved,
				mobileOpen: false,
				notificationsOpen: false,
				activityOpen: false,
				userMenuOpen: false,
				navPending: pending,
				progressVisible: false,
				routeError: null,
			})
			const withRoute = updated.run(LoadRoute.make({ tag: resolved._tag }))
			return redirect ? withRoute.run(navigate(redirect)) : withRoute
		},
		SessionResolved: ($, { user }) => {
			const session = user ? "signed-in" : "signed-out"
			const redirect = guard(routeOf($.model), session)
			const updated = $.evolve({
				session,
				user,
				route: redirect ?? $.model.route,
			})
			if (redirect) return updated.run(navigate(redirect))
			return updated
		},
		SignOut: ($) => $.evolve({ userMenuOpen: false }).run(SignOut.make()),
		SignedOut: ($) =>
			$.evolve({
				session: "signed-out",
				user: null,
				route: AppRoute.Home(),
			}).run(navigate(AppRoute.Home())),
		MobileChanged: ($, { open }) => $.evolve({ mobileOpen: open }),
		UserMenuChanged: ($, { open }) => $.evolve({ userMenuOpen: open }),
		NotificationsChanged: ($, { open }) => $.evolve({ notificationsOpen: open }),
		ActivityChanged: ($, { open }) => $.evolve({ activityOpen: open }),
		ThemeMenuChanged: ($, { open }) => $.evolve({ themeMenuOpen: open }),
		ThemeSelected: ($, { theme }) =>
			$.evolve({ theme: asTheme(theme), themeMenuOpen: false }).run(ApplyTheme.make({ theme })),
		ThemeSynced: ($, { theme }) => $.evolve({ theme: asTheme(theme) }),
		SystemThemeChanged: ($) => {
			if ($.model.theme === "system") applyTheme("system")
			return $.model
		},
		ShellLoaded: ($, { result }) => $.evolve({ shell: result as Loaded<ShellData> }),
		MarkRead: ($, { id }) => {
			const shell = valueOf($.model.shell as Loaded<ShellData>)
			const next = shell ? $.evolve({ shell: loadedShell(optimisticShell(shell, "read", id)) }) : $
			return next.run(NotificationAction.make({ action: "read", id }))
		},
		MarkAllRead: ($) => {
			const shell = valueOf($.model.shell as Loaded<ShellData>)
			const next = shell ? $.evolve({ shell: loadedShell(optimisticShell(shell, "all", "")) }) : $
			return next.run(NotificationAction.make({ action: "all", id: "" }))
		},
		DeleteNotification: ($, { id }) => {
			const shell = valueOf($.model.shell as Loaded<ShellData>)
			const next = shell ? $.evolve({ shell: loadedShell(optimisticShell(shell, "delete", id)) }) : $
			return next.run(NotificationAction.make({ action: "delete", id }))
		},
		NotificationFailed: ($) => {
			const previous = takeChange<ShellData>("notifications")
			return previous ? $.evolve({ shell: loadedShell(previous) }) : $.model
		},
		ToastShown: ($, { message, undo }) => $.evolve({ toast: message, toastUndo: undo }),
		ToastCleared: ($) => $.evolve({ toast: null, toastUndo: null }),
		RestoreFinished: ($) => $.model,
		UndoDelete: ($) => {
			const undo = $.model.toastUndo
			if (!undo) return $.evolve({ toast: null, toastUndo: null })
			return $.evolve({ toast: null, toastUndo: null }).run(RestoreDeleted.make({ resource: undo.resource, id: undo.id }))
		},
		PreferencesLoaded: ($, { key }) => $.evolve({ preferencesKey: key }),
		ShortcutNewExpense: ($) => $.run(navigate(AppRoute.Transactions())),
		PageReady: ($) =>
			$.evolve({
				shownRoute: $.model.route,
				navPending: false,
				progressVisible: false,
			}),
		ProgressShown: ($) => ($.model.navPending ? $.evolve({ progressVisible: true }) : $.model),
		RouteModuleLoaded: ($) => $.evolve({ pageEpoch: $.model.pageEpoch + 1, routeError: null }),
		RouteModuleFailed: ($) =>
			$.evolve({
				routeError: "This screen could not be loaded.",
				navPending: false,
				progressVisible: false,
			}),
		RetryRoute: ($) =>
			$.evolve({ routeError: null }).run(LoadRoute.make({ tag: routeOf($.model)._tag })),
	},
	subscriptions: ({ model }) => {
		const route = routeOf(model)
		const list = [
			Router.subscription(AppRoute, route, (next) => Message.Navigated({ route: next })),
			Subscription.make(
				"theme-events",
				Stream.callback<Message>((queue) =>
					Effect.gen(function* () {
						const onTheme = () => Queue.offerUnsafe(queue, Message.ThemeSynced({ theme: readTheme() }))
						const media = window.matchMedia("(prefers-color-scheme: dark)")
						const onSystem = () => Queue.offerUnsafe(queue, Message.SystemThemeChanged())
						window.addEventListener(THEME_EVENT, onTheme)
						media.addEventListener("change", onSystem)
						yield* Effect.addFinalizer(() =>
							Effect.sync(() => {
								window.removeEventListener(THEME_EVENT, onTheme)
								media.removeEventListener("change", onSystem)
							}),
						)
					}),
				),
			),
		]
		list.push(
			Subscription.make(
				"toast",
				Stream.callback<Message>((queue) =>
					Effect.gen(function* () {
						let timer: ReturnType<typeof setTimeout> | undefined
						const onToast = (event: Event) => {
							const detail = (event as CustomEvent<ToastDetail | string>).detail
							const message = typeof detail === "string" ? detail : detail?.message
							const undo = typeof detail === "string" ? null : (detail?.undo ?? null)
							if (!message) return
							Queue.offerUnsafe(queue, Message.ToastShown({ message, undo }))
							if (timer) clearTimeout(timer)
							timer = setTimeout(() => Queue.offerUnsafe(queue, Message.ToastCleared()), undo ? 5000 : 4000)
						}
						window.addEventListener(TOAST_EVENT, onToast)
						yield* Effect.addFinalizer(() =>
							Effect.sync(() => {
								if (timer) clearTimeout(timer)
								window.removeEventListener(TOAST_EVENT, onToast)
							}),
						)
					}),
				),
			),
		)
		list.push(
			Subscription.make(
				"page-ready",
				Stream.callback<Message>((queue) =>
					Effect.gen(function* () {
						const onReady = () => Queue.offerUnsafe(queue, Message.PageReady())
						const onDrawing = () => Queue.offerUnsafe(queue, Message.RouteModuleLoaded())
						window.addEventListener(PAGE_READY_EVENT, onReady)
						window.addEventListener(DRAWING_READY_EVENT, onDrawing)
						yield* Effect.addFinalizer(() =>
							Effect.sync(() => {
								window.removeEventListener(PAGE_READY_EVENT, onReady)
								window.removeEventListener(DRAWING_READY_EVENT, onDrawing)
							}),
						)
					}),
				),
			),
		)
		if (model.navPending) {
			list.push(
				Subscription.make(
					"nav-progress",
					Stream.callback<Message>((queue) =>
						Effect.gen(function* () {
							const timer = setTimeout(() => Queue.offerUnsafe(queue, Message.ProgressShown()), 300)
							yield* Effect.addFinalizer(() => Effect.sync(() => clearTimeout(timer)))
						}),
					),
				),
			)
		}
		list.push(
			Subscription.make(
				"keyboard-shortcuts",
				Stream.callback<Message>((queue) =>
					Effect.gen(function* () {
						const onKey = (event: KeyboardEvent) => {
							if (event.metaKey || event.ctrlKey || event.altKey || event.defaultPrevented) return
							const target = event.target as HTMLElement | null
							const typing =
								target !== null &&
								(target.tagName === "INPUT" ||
									target.tagName === "TEXTAREA" ||
									target.tagName === "SELECT" ||
									target.isContentEditable)
							if (typing) return
							if (window.location.pathname === "/" || window.location.pathname === "/login") return
							if (document.querySelector('[role="dialog"]')) return
							if (event.key === "n" || event.key === "N") {
								event.preventDefault()
								if (window.location.pathname === href.transactions) {
									window.dispatchEvent(new CustomEvent(SHORTCUT_EVENT, { detail: "new" }))
									return
								}
								sessionStorage.setItem(SHORTCUT_STORAGE, "new")
								Queue.offerUnsafe(queue, Message.ShortcutNewExpense())
							} else if (event.key === "/") {
								event.preventDefault()
								const search = document.querySelector<HTMLInputElement>('input[name="search"]')
								if (search) {
									search.focus()
									return
								}
								if (window.location.pathname === href.transactions) {
									window.dispatchEvent(new CustomEvent(SHORTCUT_EVENT, { detail: "search" }))
									return
								}
								sessionStorage.setItem(SHORTCUT_STORAGE, "search")
								Queue.offerUnsafe(queue, Message.ShortcutNewExpense())
							}
						}
						window.addEventListener("keydown", onKey)
						yield* Effect.addFinalizer(() => Effect.sync(() => window.removeEventListener("keydown", onKey)))
					}),
				),
			),
		)
		if (model.session === "signed-in") {
			list.push(
				Subscription.make(
					"amount-preferences",
					loadStream(async () => {
						const { settings } = await user.settings()
						setAmountPreferences({
							showCents: settings.showCents,
							showSign: settings.showSign,
							privacyMode: settings.privacyMode,
						})
						const preferences = getAmountPreferences()
						return `${preferences.showCents}:${preferences.showSign}:${preferences.privacyMode}`
					}, ["user_settings"], { page: false }).pipe(
						Stream.map((result) => Message.PreferencesLoaded({ key: valueOf(result) ?? "" })),
					),
				),
			)
			list.push(
				Subscription.make(
					"shell-data",
					loadStream(loadShell, ["notifications", "activities"], { page: false }).pipe(
						Stream.map((result) => Message.ShellLoaded({ result })),
					),
				),
			)
		}
		return list
	},
	head: ({ model }) => [Head.title(`${routeTitle(routeOf(model))} | Plutus`)],
	view: (h, model) => {
		const route = routeOf(model)
		const shown = (model.shownRoute as AppRoute | undefined) ?? route
		const signedIn = model.session === "signed-in"

		if (model.session === "resolving") {
			return h.div
				.class("flex h-svh bg-muted/20")
				.children(
					h.div.attrs({
						class:
							"fixed top-0 right-0 left-0 z-40 h-[calc(3.5rem+env(safe-area-inset-top))] border-b bg-sidebar lg:hidden",
						"aria-hidden": "true",
					}),
					h.aside.attrs({
						class: "hidden w-56 shrink-0 border-r bg-sidebar lg:block",
						"aria-hidden": "true",
					}),
					h.main
						.class("flex flex-1 flex-col overflow-hidden pb-[calc(3.5rem+1px+env(safe-area-inset-bottom))] lg:pb-0")
						.children(
							h.header.attrs({
								class: "flex h-14 shrink-0 items-center border-b bg-background/95 px-4 lg:px-6",
								"aria-hidden": "true",
							}),
							h.div.class("flex flex-1 flex-col overflow-auto").children(PageSkeleton(h, { page: skeletonFor(route) })),
						),
				)
		}

		const routeErrorView = model.routeError
			? h.div
					.class("flex flex-col items-start gap-2 p-4 lg:p-6")
					.children(
						h.p.class("text-sm").children(model.routeError),
						Button(h, { variant: "outline" }, ["Try again"]).on("click", Message.RetryRoute()),
					)
			: null

		if (route._tag === "Home") {
			const landing = loadedView("Home")
			if (landing) return landing(h, { signedIn })
			return routeErrorView ?? PageSkeleton(h, { page: "dashboard" })
		}
		if (route._tag === "SignIn") {
			if (signedIn) {
				return h.div.class("flex min-h-screen items-center justify-center").children("Redirecting…")
			}
			const login = loadedView("SignIn")
			if (login) return login(h, { signedIn })
			return routeErrorView ?? PageSkeleton(h, { page: "dashboard" })
		}
		if (!signedIn && isAuthRequired(route)) {
			return h.div.class("flex min-h-screen items-center justify-center").children("Redirecting…")
		}

		const shell = valueOf(model.shell as Loaded<ShellData>)
		const unread = shell?.notifications.filter((notification) => !notification.isRead).length ?? 0
		const user = model.user

		const pageFor = (target: AppRoute) =>
			target._tag === "Dashboard"
				? h.children.dashboard()
				: target._tag === "Accounts"
					? h.children.accounts()
					: target._tag === "AccountDetail"
						? h.children.accountDetail()
						: target._tag === "Transactions"
							? h.children.transactions()
							: target._tag === "Insights"
								? h.children.insights()
								: target._tag === "Budgets"
									? h.children.budgets()
									: target._tag === "Categories"
										? h.children.categories()
										: target._tag === "QuickAdd"
											? h.children.quickAdd()
											: target._tag === "Subscriptions"
												? h.children.subscriptions()
												: target._tag === "Investments"
													? h.children.investments()
													: target._tag === "Goals"
														? h.children.goals()
														: target._tag === "Settings"
															? h.children.settings()
															: target._tag === "ServerError"
																? (loadedView("ServerError")?.(h, { signedIn }) ??
																	routeErrorView ??
																	PageSkeleton(h, { page: skeletonFor(target) }))
																: (loadedView("NotFound")?.(h, { signedIn }) ??
																	routeErrorView ??
																	PageSkeleton(h, { page: skeletonFor(target) }))

		const missingPage = routeErrorView ?? PageSkeleton(h, { page: skeletonFor(shown) })
		const page = pageFor(shown) ?? missingPage
		const pendingPage =
			model.navPending && routeKey(route) !== routeKey(shown)
				? h.div.attrs({ class: "hidden", "aria-hidden": "true" }).children(pageFor(route) ?? missingPage)
				: null

		const crumbs: Array<{ name: string; path: string; current: boolean }> =
			route._tag === "Dashboard"
				? [{ name: "Dashboard", path: href.dashboard, current: true }]
				: route._tag === "AccountDetail"
					? [
							{ name: "Accounts", path: href.accounts, current: false },
							{ name: "Account", path: href.account(route.params.accountId), current: true },
						]
					: [{ name: routeTitle(route), path: window.location.pathname, current: true }]

		const themeOptions: ReadonlyArray<{ value: ThemePreference; label: string; icon: IconName }> = [
			{ value: "light", label: "Light", icon: "sun" },
			{ value: "dark", label: "Dark", icon: "moon" },
			{ value: "system", label: "System", icon: "monitor" },
		]

		return h.div
			.class("flex h-svh bg-muted/20")
			.children(
				model.progressVisible
					? h.div.attrs({
							class: "fixed top-0 right-0 left-0 z-50 h-0.5 bg-primary",
							role: "progressbar",
							"aria-label": "Loading",
						})
					: null,
				model.toast
					? h.div
							.attrs({
								class: "fixed right-4 bottom-20 z-50 rounded-lg border bg-background px-3 py-2 text-sm shadow-sm lg:bottom-4",
								role: "status",
							})
							.children([
								h.span.children(model.toast),
								model.toastUndo
									? h.button
											.attrs({ type: "button", class: "ml-3 font-medium underline" })
											.on("click", Message.UndoDelete())
											.children("Undo")
									: null,
							])
					: null,
				signedIn
					? [
							h.div
								.class(
									"fixed top-0 right-0 left-0 z-40 flex h-[calc(3.5rem+env(safe-area-inset-top))] items-center border-b bg-sidebar px-4 pt-[env(safe-area-inset-top)] lg:hidden",
								)
								.children(
									h.a
										.attrs({ href: href.home, class: "flex min-h-11 items-center gap-2" })
										.children(
											Logo(h),
											h.span.class("text-sm font-medium").children("Plutus"),
										),
								),
							model.mobileOpen
								? h.button
										.attrs({
											type: "button",
											"aria-label": "Close navigation menu",
											class: "fixed inset-0 z-50 bg-black/50 lg:hidden",
										})
										.on("click", Message.MobileChanged({ open: false }))
								: null,
							h.aside
								.class(
									cn(
										"fixed top-0 left-0 z-50 flex h-svh w-56 flex-col border-r bg-sidebar transition-transform duration-200 lg:relative lg:translate-x-0",
										model.mobileOpen ? "translate-x-0" : "-translate-x-full",
									),
								)
								.children(
									h.div
										.class("absolute top-3 right-3 lg:hidden")
										.children(
											Button(h, {
												variant: "ghost",
												size: "icon",
												label: "Close navigation menu",
											}, [Icon(h, { name: "x", weight: "bold" })]).on(
												"click",
												Message.MobileChanged({ open: false }),
											),
										),
									h.a
										.attrs({ href: href.home, class: "flex h-14 items-center gap-2 px-4" })
										.children(
											Logo(h),
											h.span.class("text-sm font-medium").children("Plutus"),
										),
									Separator(h),
									h.nav
										.attrs({ class: "flex flex-1 flex-col gap-1 p-2", "aria-label": "Main" })
										.children(
											navLinks.map((link) =>
												h.a
													.key(link.tag)
													.attrs({
														href: link.href,
														class: linkClass(isActive(route, link.tag)),
														"aria-current": isActive(route, link.tag) ? "page" : undefined,
													})
													.children(Icon(h, { name: link.icon }), h.span.children(link.label)),
											),
										),
									h.div
										.class("mt-auto")
										.children(
											Separator(h),
											h.div
												.class("flex flex-col gap-1 p-2")
												.children(
													h.a
														.attrs({
															href: href.settings,
															class: linkClass(route._tag === "Settings"),
															"aria-current": route._tag === "Settings" ? "page" : undefined,
														})
														.children(Icon(h, { name: "gear" }), h.span.children("Settings")),
												),
											Separator(h),
											h.div.class("p-2").children(
												MenuView(h, {
													key: "user-menu",
													open: model.userMenuOpen,
													align: "start",
													side: "top",
													label: "My Account",
													className: "w-56",
													triggerClassName:
														"flex min-h-11 w-full items-center gap-2 rounded-md p-2 text-left transition-colors hover:bg-sidebar-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
													triggerLabel: "Account menu",
													trigger: [
														Avatar(h, {
															initials: initialsOf(user?.name, user?.email),
															src: user?.avatarUrl,
															className: "bg-primary text-primary-foreground",
														}),
														h.div
															.class("flex-1 overflow-hidden")
															.children(
																h.p
																	.class("truncate text-sm")
																	.children(user?.name ?? ""),
																h.p
																	.class("truncate text-muted-foreground text-xs")
																	.children(user?.email ?? ""),
															),
													],
													items: [
														{
															value: "sign-out",
															label: "Sign Out",
															icon: "sign-out",
															destructive: true,
														},
													],
													onOpenChange: (open) => Message.UserMenuChanged({ open }),
													onPick: () => Message.SignOut(),
												}),
											),
										),
								),
							h.div.class("h-[calc(3.5rem+env(safe-area-inset-top))] lg:hidden"),
							h.nav
								.attrs({
									class:
										"fixed right-0 bottom-0 left-0 z-40 grid grid-cols-5 border-t bg-sidebar pb-[env(safe-area-inset-bottom)] lg:hidden",
									"aria-label": "Primary",
								})
								.children(
									tabLinks.map((link) =>
										h.a
											.key(link.tag)
											.attrs({
												href: link.href,
												class: cn(
													"flex min-h-14 flex-col items-center justify-center gap-0.5 text-caption",
													isActive(route, link.tag) ? "text-primary" : "text-sidebar-foreground/70",
												),
												"aria-current": isActive(route, link.tag) ? "page" : undefined,
											})
											.children(Icon(h, { name: link.icon }), h.span.children(link.label)),
									),
									h.button
										.attrs({
											type: "button",
											class:
												"flex min-h-14 flex-col items-center justify-center gap-0.5 text-caption text-sidebar-foreground/70",
											"aria-label": "More",
										})
										.children(Icon(h, { name: "list" }), h.span.children("More"))
										.on("click", Message.MobileChanged({ open: true })),
								),
						]
					: null,
				h.main
					.class(
						cn(
							"flex flex-1 flex-col overflow-hidden",
							signedIn ? "pb-[calc(3.5rem+1px+env(safe-area-inset-bottom))] lg:pb-0" : "",
						),
					)
					.children(
						signedIn
							? h.header
									.class(
										"flex h-14 shrink-0 items-center gap-4 border-b bg-background/95 px-4 backdrop-blur-sm lg:px-6",
									)
									.children(
										h.div
											.class("flex flex-1 items-center gap-2")
											.children(
												h.p
													.class("truncate text-sm font-medium lg:hidden")
													.children(crumbs.at(-1)?.name ?? "Plutus"),
												h.nav
													.attrs({ "aria-label": "breadcrumb", class: "hidden lg:block" })
													.children(
														h.ol
															.class(
																"wrap-break-word flex flex-wrap items-center gap-1.5 text-muted-foreground text-sm",
															)
															.children(
																crumbs[0]?.path !== href.dashboard
																	? [
																			h.li
																				.class("inline-flex items-center gap-1")
																				.children(
																					h.a
																						.attrs({
																							href: href.dashboard,
																							"aria-label": "Go to dashboard",
																							class:
																								"inline-flex min-h-11 min-w-11 items-center justify-center transition-colors hover:text-foreground",
																						})
																						.children(
																							Icon(h, { name: "house", weight: "bold" }),
																						),
																				),
																			h.li
																				.attrs({
																					"aria-hidden": "true",
																					role: "presentation",
																					class: "[&>svg]:size-3",
																				})
																				.children(Icon(h, { name: "caret-right", className: "size-3" })),
																		]
																	: null,
																crumbs.flatMap((crumb, index) => [
																	index > 0
																		? h.li
																				.key(`sep-${crumb.path}`)
																				.attrs({
																					"aria-hidden": "true",
																					role: "presentation",
																					class: "[&>svg]:size-3",
																				})
																				.children(Icon(h, { name: "caret-right", className: "size-3" }))
																		: null,
																	h.li
																		.key(crumb.path)
																		.class("inline-flex items-center gap-1")
																		.children(
																			crumb.current
																				? h.span
																						.attrs({
																							"aria-current": "page",
																							class: "text-foreground",
																						})
																						.children(crumb.name)
																				: h.a
																						.attrs({
																							href: crumb.path,
																							class:
																								"inline-flex min-h-11 items-center transition-colors hover:text-foreground",
																						})
																						.children(crumb.name),
																		),
																]),
															),
													),
											),
										h.div
											.class("flex items-center gap-2")
											.children(
												MenuView(h, {
													key: "theme-menu",
													open: model.themeMenuOpen,
													triggerLabel: "Change theme",
													triggerClassName: buttonClass({ variant: "outline", size: "icon" }),
													trigger: Icon(h, {
														name: isDarkTheme(model.theme) ? "moon" : "sun",
														weight: "bold",
													}),
													items: themeOptions.map((option) => ({
														value: option.value,
														label: option.label,
														icon: option.icon,
													})),
													onOpenChange: (open) => Message.ThemeMenuChanged({ open }),
													onPick: (theme) => Message.ThemeSelected({ theme }),
												}),
												PopoverView(h, {
													key: "notifications-popover",
													open: model.notificationsOpen,
													triggerLabel: "Notifications",
													triggerClassName: cn(
														buttonClass({ variant: "outline", size: "icon" }),
														"relative",
													),
													className: "w-80 p-0",
													trigger: [
														Icon(h, { name: "bell", weight: "bold" }),
														unread > 0
															? h.span
																	.class(
																		"absolute -top-1 -right-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1 text-xs text-primary-foreground",
																	)
																	.children(unread > 9 ? "9+" : String(unread))
															: null,
													],
													onOpenChange: (open) => Message.NotificationsChanged({ open }),
													content: [
														h.div
															.class("flex items-center justify-between border-b px-4 py-3")
															.children(
																h.h4.class("text-title").children("Notifications"),
																unread > 0
																	? Button(h, {
																			variant: "ghost",
																			size: "sm",
																			className: "gap-1 lg:h-7",
																		}, [
																			Icon(h, { name: "check-circle", weight: "fill" }),
																			"Mark all read",
																		]).on("click", Message.MarkAllRead())
																	: null,
															),
														h.div
															.class("h-[320px] overflow-y-auto")
															.children(
																!shell
																	? PopoverSkeleton(h)
																	: shell.notifications.length === 0
																		? h.div
																				.class(
																					"flex h-[100px] flex-col items-center justify-center gap-2 text-muted-foreground text-sm",
																				)
																				.children("No notifications")
																		: h.div
																				.class("flex flex-col")
																				.children(
																					shell.notifications.map((notification) =>
																						h.div
																							.key(notification.id)
																							.class(
																								cn(
																									"flex gap-3 border-b px-4 py-3 transition-colors last:border-0 hover:bg-muted/50",
																									!notification.isRead && "bg-muted/30",
																								),
																							)
																							.children(
																								h.div
																									.class(
																										cn(
																											"mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
																											notificationColor(notification.type),
																										),
																									)
																									.children(
																										Icon(h, {
																											name: notificationIcon(notification.type),
																										}),
																									),
																								h.div
																									.class("flex min-w-0 flex-1 flex-col gap-1")
																									.children(
																										h.p
																											.class("text-sm leading-normal")
																											.children(notification.title),
																										h.p
																											.class(
																												"text-muted-foreground text-xs leading-normal",
																											)
																											.children(notification.message),
																										h.span
																											.class(
																												"text-caption text-muted-foreground",
																											)
																											.children(
																												formatRelativeDate(notification.createdAt),
																											),
																									),
																								h.div
																									.class("flex shrink-0 gap-1")
																									.children(
																										!notification.isRead
																											? Button(h, {
																													variant: "ghost",
																													size: "icon-sm",
																													label: "Mark notification as read",
																												}, [
																													Icon(h, { name: "check" }),
																												]).on(
																													"click",
																													Message.MarkRead({
																														id: notification.id,
																													}),
																												)
																											: null,
																										Button(h, {
																											variant: "ghost",
																											size: "icon-sm",
																											className:
																												"text-destructive hover:text-destructive",
																											label: "Delete notification",
																										}, [
																											Icon(h, { name: "trash" }),
																										]).on(
																											"click",
																											Message.DeleteNotification({
																												id: notification.id,
																											}),
																										),
																									),
																							),
																					),
																				),
															),
													],
												}),
												PopoverView(h, {
													key: "activity-popover",
													open: model.activityOpen,
													triggerLabel: "Toggle activity feed",
													triggerClassName: buttonClass({ variant: "outline", size: "icon" }),
													className: "w-80 p-0",
													trigger: Icon(h, { name: "lightning", weight: "bold" }),
													onOpenChange: (open) => Message.ActivityChanged({ open }),
													content: [
														h.div
															.class("flex items-center justify-between border-b px-4 py-3")
															.children(
																h.h4.class("text-title").children("Activity"),
																h.span
																	.class("text-muted-foreground text-xs")
																	.children("Recent actions"),
															),
														h.div
															.class("h-[320px] overflow-y-auto")
															.children(
																!shell
																	? PopoverSkeleton(h)
																	: shell.activities.length === 0
																		? h.div
																				.class(
																					"flex h-[100px] items-center justify-center text-muted-foreground text-sm",
																				)
																				.children("No recent activity")
																		: h.div
																				.class("flex flex-col")
																				.children(
																					shell.activities.map((activity) => {
																						const parts = activity.description.split(" ")
																						return h.div
																							.key(activity.id)
																							.class(
																								"flex gap-3 border-b px-4 py-3 transition-colors last:border-0 hover:bg-muted/50",
																							)
																							.children(
																								h.div
																									.class(
																										cn(
																											"mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full",
																											activityColor(activity),
																										),
																									)
																									.children(
																										Icon(h, { name: activityIcon(activity) }),
																									),
																								h.div
																									.class("flex min-w-0 flex-1 flex-col gap-1")
																									.children(
																										h.p
																											.class(
																												"text-muted-foreground text-sm leading-normal",
																											)
																											.children(
																												parts.length > 2
																													? [
																															`${parts.slice(0, 2).join(" ")} `,
																															h.span
																																.class(
																																	"text-foreground",
																																)
																																.children(parts.slice(2).join(" ")),
																														]
																													: activity.description,
																											),
																										h.span
																											.class(
																												"text-caption text-muted-foreground",
																											)
																											.children(
																												formatRelativeDate(activity.timestamp),
																											),
																									),
																							)
																					}),
																				),
															),
													],
												}),
											),
									)
							: null,
						h.div
							.class("flex flex-1 flex-col overflow-auto")
							.children(
								model.routeError && pageFor(shown) ? routeErrorView : null,
								page,
								pendingPage,
							),
					),
			)
	},
})

// The entry point provides BrowserRouter once, so the initial route and the
// mounted application share the same document router.
export const App = AppComponent
export const initialRoute = Router.currentRoute(AppRoute)

export const resolveSessionOnStart = LoadSession
export { LoadSession }
