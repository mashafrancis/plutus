/**
 * Plutus Routes
 * 
 * Tagged-union routing pattern following Maple's AppRoute design.
 * Each route is a discriminated union with its own params schema.
 */
import { Data, Match, Option, pipe } from "effect"

export type AppRoute = Data.TaggedEnum<{
	Home: {}
	SignIn: {}
	Dashboard: {}
	Accounts: {}
	AccountDetail: { accountId: string }
	Transactions: {}
	Subscriptions: {}
	Investments: {}
	Goals: {}
	Settings: {}
	Kit: {}
	NotFound: { path: string }
}>

export const AppRoute = Data.taggedEnum<AppRoute>()

export const urlToAppRoute = (url: URL): AppRoute => {
	const path = url.pathname

	if (path === "/" || path === "") return AppRoute.Home()
	if (path === "/login" || path === "/signin") return AppRoute.SignIn()
	if (path === "/dashboard") return AppRoute.Dashboard()
	if (path === "/accounts") return AppRoute.Accounts()
	if (path.startsWith("/accounts/")) {
		const accountId = path.slice("/accounts/".length)
		return AppRoute.AccountDetail({ accountId })
	}
	if (path === "/transactions") return AppRoute.Transactions()
	if (path === "/subscriptions") return AppRoute.Subscriptions()
	if (path === "/investments") return AppRoute.Investments()
	if (path === "/goals") return AppRoute.Goals()
	if (path === "/settings") return AppRoute.Settings()
	if (path === "/kit") return AppRoute.Kit()

	return AppRoute.NotFound({ path })
}

export const routeToUrl = (route: AppRoute): string =>
	pipe(
		route,
		Match.value,
		Match.tags({
			Home: () => "/",
			SignIn: () => "/login",
			Dashboard: () => "/dashboard",
			Accounts: () => "/accounts",
			AccountDetail: ({ accountId }) => `/accounts/${accountId}`,
			Transactions: () => "/transactions",
			Subscriptions: () => "/subscriptions",
			Investments: () => "/investments",
			Goals: () => "/goals",
			Settings: () => "/settings",
			Kit: () => "/kit",
			NotFound: ({ path }) => path,
		}),
		Match.exhaustive,
	)

export const routeTitle = (route: AppRoute): string =>
	pipe(
		route,
		Match.value,
		Match.tags({
			Home: () => "Home",
			SignIn: () => "Sign In",
			Dashboard: () => "Dashboard",
			Accounts: () => "Accounts",
			AccountDetail: () => "Account",
			Transactions: () => "Transactions",
			Subscriptions: () => "Subscriptions",
			Investments: () => "Investments",
			Goals: () => "Goals",
			Settings: () => "Settings",
			Kit: () => "UI Kit",
			NotFound: () => "Not Found",
		}),
		Match.exhaustive,
	)

export const isAuthRequired = (route: AppRoute): boolean =>
	pipe(
		route,
		Match.value,
		Match.tags({
			Home: () => false,
			SignIn: () => false,
			NotFound: () => false,
			Kit: () => false,
			Dashboard: () => true,
			Accounts: () => true,
			AccountDetail: () => true,
			Transactions: () => true,
			Subscriptions: () => true,
			Investments: () => true,
			Goals: () => true,
			Settings: () => true,
		}),
		Match.exhaustive,
	)

export const fromUrl = (urlString: string): Option.Option<AppRoute> => {
	try {
		const url = new URL(urlString, window.location.origin)
		return Option.some(urlToAppRoute(url))
	} catch {
		return Option.none()
	}
}
