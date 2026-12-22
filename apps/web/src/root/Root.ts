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
import { renderKitShowcase } from "../kit/showcase"
import {
	renderLandingPage,
	renderLoginPage,
	renderDashboardPage as renderDashboardContent,
	initDashboard,
	handleDashboardAction,
	renderAccountsPage,
	initAccounts,
	handleAccountsAction,
	renderTransactionsPage,
	initTransactions,
	handleTransactionsAction,
	renderGoalsPage,
	initGoals,
	handleGoalsAction,
	renderInvestmentsPage,
	initInvestments,
	handleInvestmentsAction,
	renderSubscriptionsPage,
	initSubscriptions,
	handleSubscriptionsAction,
	renderSettingsPage,
	initSettings,
	handleSettingsAction,
} from "../pages"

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
			Home: () => renderLandingContent(),
			SignIn: () => renderLoginContent(),
			Dashboard: () => renderPageWithInit("Dashboard", renderDashboardContent, initDashboard, handleDashboardAction),
			Accounts: () => renderPageWithInit("Accounts", renderAccountsPage, initAccounts, handleAccountsAction),
			AccountDetail: ({ accountId }) => renderPlaceholderPage(`Account: ${accountId}`, "💳"),
			Transactions: () => renderPageWithInit("Transactions", renderTransactionsPage, initTransactions, handleTransactionsAction),
			Subscriptions: () => renderPageWithInit("Subscriptions", renderSubscriptionsPage, initSubscriptions, handleSubscriptionsAction),
			Investments: () => renderPageWithInit("Investments", renderInvestmentsPage, initInvestments, handleInvestmentsAction),
			Goals: () => renderPageWithInit("Goals", renderGoalsPage, initGoals, handleGoalsAction),
			Settings: () => renderPageWithInit("Settings", renderSettingsPage, initSettings, handleSettingsAction),
			Kit: () => renderKitPage(),
			NotFound: ({ path }) => renderNotFoundPage(path, dispatch),
		}),
		Match.exhaustive,
	)

	page.appendChild(content)
	return page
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

const renderLandingContent = (): HTMLElement => {
	const div = document.createElement("div")
	div.innerHTML = renderLandingPage()
	return div
}

const renderLoginContent = (): HTMLElement => {
	const div = document.createElement("div")
	div.innerHTML = renderLoginPage()
	return div
}

type PageInitFn = (() => void) | (() => Promise<void>)
type PageHandlerFn = (action: string, ...args: (string | undefined)[]) => void | Promise<void>

const renderPageWithInit = (
	_name: string,
	renderFn: () => string,
	initFn: PageInitFn,
	handlerFn: PageHandlerFn,
): HTMLElement => {
	const div = document.createElement("div")
	div.innerHTML = renderFn()

	const initResult = initFn()
	if (initResult instanceof Promise) {
		initResult.then(() => {
			div.innerHTML = renderFn()
			setupEventDelegation(div, handlerFn)
		})
	}

	setupEventDelegation(div, handlerFn)

	return div
}

const setupEventDelegation = (container: HTMLElement, handler: PageHandlerFn): void => {
	container.addEventListener("click", (e) => {
		const target = e.target as HTMLElement
		const actionEl = target.closest("[data-action]") as HTMLElement | null
		if (actionEl) {
			const action = actionEl.dataset.action
			const id = actionEl.dataset.id
			if (action) {
				e.preventDefault()
				handler(action, id)
			}
		}
	})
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
