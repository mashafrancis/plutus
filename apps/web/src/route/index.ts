/**
 * Plutus Routes
 *
 * Route union used by the Effect UI Router.
 */
import { Route } from "effect/ui"
import { Schema } from "effect"

export const AppRoute = Route.union(
	{
		Home: Route.make("/"),
		SignIn: Route.make("/login"),
		Dashboard: Route.make("/dashboard"),
		Accounts: Route.make("/accounts"),
		AccountDetail: Route.make("/accounts/:accountId", {
			params: { accountId: Schema.String },
		}),
		Transactions: Route.make("/transactions"),
		Insights: Route.make("/insights"),
		Budgets: Route.make("/budgets"),
		Categories: Route.make("/categories"),
		QuickAdd: Route.make("/quick-add"),
		Subscriptions: Route.make("/subscriptions"),
		Investments: Route.make("/investments"),
		Goals: Route.make("/goals"),
		Settings: Route.make("/settings"),
		ServerError: Route.make("/500"),
		NotFound: Route.make("/*"),
	},
	Route.redirect("/signin", () => ({ _tag: "SignIn" })),
)

export type AppRoute = typeof AppRoute.Type

export type RouteTag = AppRoute["_tag"]

export const routeTitle = (route: AppRoute): string => {
	switch (route._tag) {
		case "Home":
			return "Home"
		case "SignIn":
			return "Sign In"
		case "Dashboard":
			return "Dashboard"
		case "Accounts":
			return "Accounts"
		case "AccountDetail":
			return "Account"
		case "Transactions":
			return "Transactions"
		case "Insights":
			return "Insights"
		case "Budgets":
			return "Budgets"
		case "Categories":
			return "Categories"
		case "QuickAdd":
			return "Quick Add"
		case "Subscriptions":
			return "Subscriptions"
		case "Investments":
			return "Investments"
		case "Goals":
			return "Goals"
		case "Settings":
			return "Settings"
		case "ServerError":
			return "Something went wrong"
		case "NotFound":
			return "Not Found"
	}
}

const protectedRoutes = new Set<RouteTag>([
	"Dashboard",
	"Accounts",
	"AccountDetail",
	"Transactions",
	"Insights",
	"Budgets",
	"Categories",
	"QuickAdd",
	"Subscriptions",
	"Investments",
	"Goals",
	"Settings",
])

export const isAuthRequired = (route: AppRoute): boolean => protectedRoutes.has(route._tag)

export const href = {
	home: AppRoute.Home.href(),
	login: AppRoute.SignIn.href(),
	dashboard: AppRoute.Dashboard.href(),
	accounts: AppRoute.Accounts.href(),
	account: (accountId: string) => AppRoute.AccountDetail.href({ params: { accountId } }),
	transactions: AppRoute.Transactions.href(),
	insights: AppRoute.Insights.href(),
	budgets: AppRoute.Budgets.href(),
	categories: AppRoute.Categories.href(),
	quickAdd: AppRoute.QuickAdd.href(),
	subscriptions: AppRoute.Subscriptions.href(),
	investments: AppRoute.Investments.href(),
	goals: AppRoute.Goals.href(),
	settings: AppRoute.Settings.href(),
}
