/**
 * Plutus Root
 * 
 * Native Effect-based root component.
 * Following Maple's architectural patterns.
 * 
 * This uses a pure DOM approach compatible with the Elm/Effect UI architecture.
 * When effect/ui becomes available, this can be migrated to use the official APIs.
 */
import { Match, pipe } from "effect"
import { AppRoute, urlToAppRoute, routeToUrl, routeTitle, isAuthRequired } from "../route"
import { RootModel, RootMessage, Session, initialModel } from "./model"
import { checkSession, signOut, listenToPopState } from "./commands"
import { initTelemetry } from "../platform/telemetry"
import { getGoogleAuthUrl } from "../platform/auth"
import { renderKitShowcase } from "../kit/showcase"

type Dispatch = (message: RootMessage) => void

const removeBootShell = (container: HTMLElement): void => {
	container.querySelectorAll(":scope > .plutus-bootshell").forEach((shell) => shell.remove())
}

const renderShell = (model: RootModel, dispatch: Dispatch): HTMLElement => {
	const shell = document.createElement("div")
	shell.className = "flex min-h-screen"

	if (model.session._tag === "SignedIn") {
		shell.innerHTML = `
			<nav class="w-64 bg-surface-1 border-r border-slate-700 p-4 flex flex-col">
				<div class="mb-8">
					<h1 class="text-xl font-bold text-primary-500">Plutus</h1>
				</div>
				<div class="flex-1 space-y-2" data-slot="nav-items"></div>
				<div class="mt-auto pt-4 border-t border-slate-700" data-slot="user-section"></div>
			</nav>
			<main class="flex-1 p-6" data-slot="page-content"></main>
		`

		const navItems = shell.querySelector('[data-slot="nav-items"]')
		if (!navItems) return shell
		const links = [
			{ route: AppRoute.Dashboard(), label: "Dashboard", icon: "📊" },
			{ route: AppRoute.Accounts(), label: "Accounts", icon: "💳" },
			{ route: AppRoute.Transactions(), label: "Transactions", icon: "📝" },
			{ route: AppRoute.Subscriptions(), label: "Subscriptions", icon: "🔄" },
			{ route: AppRoute.Investments(), label: "Investments", icon: "📈" },
			{ route: AppRoute.Goals(), label: "Goals", icon: "🎯" },
			{ route: AppRoute.Settings(), label: "Settings", icon: "⚙️" },
		]

		for (const link of links) {
			const isActive = model.route._tag === link.route._tag
			const a = document.createElement("a")
			a.href = routeToUrl(link.route)
			a.className = `flex items-center gap-3 px-3 py-2 rounded-lg transition-colors ${
				isActive
					? "bg-primary-500/20 text-primary-400"
					: "text-slate-300 hover:bg-slate-700 hover:text-white"
			}`
			a.innerHTML = `<span>${link.icon}</span><span>${link.label}</span>`
			a.addEventListener("click", (e) => {
				e.preventDefault()
				dispatch(RootMessage.Navigate({ route: link.route, pushState: true }))
			})
			navItems.appendChild(a)
		}

		const userSection = shell.querySelector('[data-slot="user-section"]')
		if (userSection && model.session._tag === "SignedIn") {
			const user = model.session.user
			userSection.innerHTML = `
				<div class="flex items-center gap-3 mb-3">
					${
						user.avatarUrl
							? `<img src="${user.avatarUrl}" alt="" class="w-8 h-8 rounded-full" />`
							: `<div class="w-8 h-8 rounded-full bg-primary-500 flex items-center justify-center text-white text-sm font-medium">${(user.name ?? user.email)[0].toUpperCase()}</div>`
					}
					<div class="flex-1 min-w-0">
						<div class="text-sm font-medium text-white truncate">${user.name ?? "User"}</div>
						<div class="text-xs text-slate-400 truncate">${user.email}</div>
					</div>
				</div>
				<button data-action="sign-out" class="w-full px-3 py-2 text-sm text-slate-300 hover:text-white hover:bg-slate-700 rounded-lg transition-colors text-left">
					Sign out
				</button>
			`
			userSection.querySelector('[data-action="sign-out"]')?.addEventListener("click", () => {
				dispatch(RootMessage.SignOut())
			})
		}
	} else {
		shell.className = "min-h-screen"
	}

	return shell
}

const renderPage = (model: RootModel, dispatch: Dispatch): HTMLElement => {
	const page = document.createElement("div")

	if (model.session._tag === "Resolving") {
		page.className = "flex items-center justify-center min-h-screen"
		page.innerHTML = `<div class="text-slate-400 animate-pulse">Loading...</div>`
		return page
	}

	if (model.session._tag === "SignedOut" && isAuthRequired(model.route)) {
		window.location.href = routeToUrl(AppRoute.SignIn())
		page.className = "flex items-center justify-center min-h-screen"
		page.innerHTML = `<div class="text-slate-400">Redirecting to sign in...</div>`
		return page
	}

	const content = pipe(
		model.route,
		Match.value,
		Match.tags({
			Home: () => renderHomePage(dispatch),
			SignIn: () => renderSignInPage(),
			Dashboard: () => renderDashboardPage(),
			Accounts: () => renderPlaceholderPage("Accounts", "💳"),
			AccountDetail: ({ accountId }) => renderPlaceholderPage(`Account: ${accountId}`, "💳"),
			Transactions: () => renderPlaceholderPage("Transactions", "📝"),
			Subscriptions: () => renderPlaceholderPage("Subscriptions", "🔄"),
			Investments: () => renderPlaceholderPage("Investments", "📈"),
			Goals: () => renderPlaceholderPage("Goals", "🎯"),
			Settings: () => renderPlaceholderPage("Settings", "⚙️"),
			Kit: () => renderKitPage(),
			NotFound: ({ path }) => renderNotFoundPage(path, dispatch),
		}),
		Match.exhaustive,
	)

	page.appendChild(content)
	return page
}

const renderHomePage = (dispatch: Dispatch): HTMLElement => {
	const div = document.createElement("div")
	div.className = "flex flex-col items-center justify-center min-h-screen p-8 text-center"
	div.innerHTML = `
		<h1 class="text-5xl font-bold text-white mb-4">Plutus</h1>
		<p class="text-xl text-slate-300 mb-8 max-w-md">
			Take control of your finances with real-time tracking and intelligent insights.
		</p>
		<div class="flex gap-4">
			<a href="/login" data-action="login" class="px-6 py-3 bg-primary-500 hover:bg-primary-600 text-white font-medium rounded-lg transition-colors">
				Get Started
			</a>
			<a href="/dashboard" data-action="dashboard" class="px-6 py-3 bg-slate-700 hover:bg-slate-600 text-white font-medium rounded-lg transition-colors">
				Dashboard
			</a>
		</div>
	`
	div.querySelector('[data-action="login"]')?.addEventListener("click", (e) => {
		e.preventDefault()
		dispatch(RootMessage.Navigate({ route: AppRoute.SignIn(), pushState: true }))
	})
	div.querySelector('[data-action="dashboard"]')?.addEventListener("click", (e) => {
		e.preventDefault()
		dispatch(RootMessage.Navigate({ route: AppRoute.Dashboard(), pushState: true }))
	})
	return div
}

const renderSignInPage = (): HTMLElement => {
	const div = document.createElement("div")
	div.className = "flex flex-col items-center justify-center min-h-screen p-8"
	div.innerHTML = `
		<div class="w-full max-w-md bg-surface-1 rounded-xl p-8 shadow-xl border border-slate-700">
			<h1 class="text-2xl font-bold text-white mb-2 text-center">Welcome to Plutus</h1>
			<p class="text-slate-400 mb-8 text-center">Sign in to manage your finances</p>
			<a href="${getGoogleAuthUrl()}" class="flex items-center justify-center gap-3 w-full px-4 py-3 bg-white text-slate-900 font-medium rounded-lg hover:bg-slate-100 transition-colors">
				<svg class="w-5 h-5" viewBox="0 0 24 24">
					<path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
					<path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
					<path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/>
					<path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
				</svg>
				Continue with Google
			</a>
		</div>
	`
	return div
}

const renderDashboardPage = (): HTMLElement => {
	const div = document.createElement("div")
	div.innerHTML = `
		<h1 class="text-2xl font-bold text-white mb-6">Dashboard</h1>
		<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
			<div class="bg-surface-1 rounded-xl p-6 border border-slate-700">
				<div class="text-sm text-slate-400 mb-1">Total Balance</div>
				<div class="text-2xl font-bold text-white">$0.00</div>
			</div>
			<div class="bg-surface-1 rounded-xl p-6 border border-slate-700">
				<div class="text-sm text-slate-400 mb-1">Income (Month)</div>
				<div class="text-2xl font-bold text-success-500">+$0.00</div>
			</div>
			<div class="bg-surface-1 rounded-xl p-6 border border-slate-700">
				<div class="text-sm text-slate-400 mb-1">Expenses (Month)</div>
				<div class="text-2xl font-bold text-danger-500">-$0.00</div>
			</div>
			<div class="bg-surface-1 rounded-xl p-6 border border-slate-700">
				<div class="text-sm text-slate-400 mb-1">Subscriptions</div>
				<div class="text-2xl font-bold text-warning-500">$0.00</div>
			</div>
		</div>
		<div class="bg-surface-1 rounded-xl p-6 border border-slate-700">
			<h2 class="text-lg font-semibold text-white mb-4">Recent Transactions</h2>
			<div class="text-slate-400 text-center py-8">
				No transactions yet. Add your first transaction to get started.
			</div>
		</div>
	`
	return div
}

const renderPlaceholderPage = (title: string, icon: string): HTMLElement => {
	const div = document.createElement("div")
	div.innerHTML = `
		<h1 class="text-2xl font-bold text-white mb-6">${title}</h1>
		<div class="bg-surface-1 rounded-xl p-12 border border-slate-700 text-center">
			<div class="text-6xl mb-4">${icon}</div>
			<div class="text-slate-400">This page will be implemented in Phase 2 & 3.</div>
		</div>
	`
	return div
}

const renderKitPage = (): HTMLElement => {
	const div = document.createElement("div")
	div.innerHTML = renderKitShowcase()
	return div
}

const renderNotFoundPage = (path: string, dispatch: Dispatch): HTMLElement => {
	const div = document.createElement("div")
	div.className = "flex flex-col items-center justify-center min-h-screen p-8 text-center"
	div.innerHTML = `
		<div class="text-6xl mb-4">🔍</div>
		<h1 class="text-2xl font-bold text-white mb-2">Page Not Found</h1>
		<p class="text-slate-400 mb-6">The page "${path}" doesn't exist.</p>
		<a href="/" data-action="home" class="px-6 py-3 bg-primary-500 hover:bg-primary-600 text-white font-medium rounded-lg transition-colors">
			Go Home
		</a>
	`
	div.querySelector('[data-action="home"]')?.addEventListener("click", (e) => {
		e.preventDefault()
		dispatch(RootMessage.Navigate({ route: AppRoute.Home(), pushState: true }))
	})
	return div
}

const render = (container: HTMLElement, model: RootModel, dispatch: Dispatch): void => {
	container.innerHTML = ""

	document.title = `${routeTitle(model.route)} | Plutus`

	if (model.session._tag === "SignedIn") {
		const shell = renderShell(model, dispatch)
		const pageContent = shell.querySelector('[data-slot="page-content"]')
		if (pageContent) {
			pageContent.appendChild(renderPage(model, dispatch))
		}
		container.appendChild(shell)
	} else {
		container.appendChild(renderPage(model, dispatch))
	}
}

type UpdateResult = [RootModel, (() => Promise<RootMessage>) | null]

const update = (model: RootModel, message: RootMessage): UpdateResult => {
	return pipe(
		message,
		Match.value,
		Match.tags({
			Navigate: ({ route, pushState }): UpdateResult => {
				if (pushState) {
					window.history.pushState(null, "", routeToUrl(route))
				}
				return [{ ...model, route }, null]
			},
			PopState: ({ route }): UpdateResult => {
				return [{ ...model, route }, null]
			},
			SessionResolved: ({ user }): UpdateResult => {
				const session = user ? Session.SignedIn({ user }) : Session.SignedOut()
				const nextModel = { ...model, session }

				if (!user && isAuthRequired(model.route)) {
					return [
						nextModel,
						async () => RootMessage.Navigate({ route: AppRoute.SignIn(), pushState: true }),
					]
				}
				return [nextModel, null]
			},
			SignOut: (): UpdateResult => {
				return [model, signOut]
			},
		}),
		Match.exhaustive,
	)
}

export const startRoot = (container: HTMLElement): void => {
	initTelemetry()

	const initialRoute = urlToAppRoute(new URL(window.location.href))
	let model = initialModel(initialRoute)

	const dispatch: Dispatch = (message): void => {
		const [nextModel, effect] = update(model, message)
		model = nextModel
		render(container, model, dispatch)

		if (effect) {
			effect().then((msg) => {
				if (msg) dispatch(msg)
			})
		}
	}

	render(container, model, dispatch)

	checkSession().then((msg) => dispatch(msg))

	listenToPopState((route) => {
		dispatch(RootMessage.PopState({ route }))
	})

	removeBootShell(container)
}
