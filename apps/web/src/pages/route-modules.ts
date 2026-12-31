import type { Html } from "effect/ui/html"

type PageComponent = Parameters<typeof import("effect/ui").Component.child>[0]

export type PageView = <M>(
	h: Html.H<M>,
	options: { readonly signedIn: boolean },
) => ReturnType<ReturnType<Html.H<M>["div"]["class"]>["children"]>

const pages = new Map<string, PageComponent>()
const views = new Map<string, PageView>()

const pageLoaders: Record<string, () => Promise<PageComponent>> = {
	Dashboard: () => import("./Dashboard").then((mod) => mod.DashboardPage as PageComponent),
	Accounts: () => import("./Accounts").then((mod) => mod.AccountsPage as PageComponent),
	AccountDetail: () => import("./AccountDetail").then((mod) => mod.AccountDetailPage as PageComponent),
	Transactions: () => import("./Transactions").then((mod) => mod.TransactionsPage as PageComponent),
	Insights: () => import("./Insights").then((mod) => mod.InsightsPage as PageComponent),
	Budgets: () => import("./Budgets").then((mod) => mod.BudgetsPage as PageComponent),
	Categories: () => import("./Categories").then((mod) => mod.CategoriesPage as PageComponent),
	QuickAdd: () => import("./QuickAdd").then((mod) => mod.QuickAddPage as PageComponent),
	Subscriptions: () => import("./Subscriptions").then((mod) => mod.SubscriptionsPage as PageComponent),
	Investments: () => import("./Investments").then((mod) => mod.InvestmentsPage as PageComponent),
	Goals: () => import("./Goals").then((mod) => mod.GoalsPage as PageComponent),
	Settings: () => import("./Settings").then((mod) => mod.SettingsPage as PageComponent),
}

const viewLoaders: Record<string, () => Promise<void>> = {
	Home: () =>
		import("./Landing").then((mod) => {
			views.set("Home", mod.LandingPage as PageView)
		}),
	SignIn: () =>
		import("./Login").then((mod) => {
			views.set("SignIn", mod.LoginPage as unknown as PageView)
		}),
	NotFound: () =>
		import("./NotFound").then((mod) => {
			views.set("NotFound", mod.NotFoundPage as PageView)
		}),
	ServerError: () =>
		import("./ServerError").then((mod) => {
			views.set("ServerError", mod.ServerErrorPage as PageView)
		}),
}

export const loadedPage = (tag: string): PageComponent | undefined => pages.get(tag)

export const loadedView = (tag: string): PageView | undefined => views.get(tag)

export const loadRouteModule = async (tag: string): Promise<void> => {
	const page = pageLoaders[tag]
	if (page && !pages.has(tag)) pages.set(tag, await page())
	const view = viewLoaders[tag]
	if (view && !views.has(tag)) await view()
}
