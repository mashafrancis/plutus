import { Effect, type Scope } from "effect"
import { Story } from "effect/ui/testing"
import { describe, expect, it } from "vitest"
import { AccountDetailPage } from "./AccountDetail"
import { AccountsPage } from "./Accounts"
import { DashboardPage } from "./Dashboard"
import { GoalsPage } from "./Goals"
import { InvestmentsPage } from "./Investments"
import { SettingsPage } from "./Settings"
import { SubscriptionsPage } from "./Subscriptions"
import { TransactionsPage } from "./Transactions"

const run = <A>(effect: Effect.Effect<A, never, Scope.Scope>): Promise<A> =>
	Effect.runPromise(Effect.scoped(effect))

const initialData = (model: { readonly data: unknown }) =>
	model.data as { readonly _tag: string; readonly waiting?: boolean }

describe("page stories", () => {
	it("starts every page in its loading state", async () => {
		const states = await Promise.all([
			run(Effect.map(Story.make(DashboardPage, {}), (steps) => initialData(steps.model))),
			run(Effect.map(Story.make(AccountsPage, {}), (steps) => initialData(steps.model))),
			run(
				Effect.map(Story.make(AccountDetailPage, { accountId: "account-1" }), (steps) =>
					initialData(steps.model),
				),
			),
			run(Effect.map(Story.make(TransactionsPage, {}), (steps) => initialData(steps.model))),
			run(Effect.map(Story.make(SubscriptionsPage, {}), (steps) => initialData(steps.model))),
			run(Effect.map(Story.make(InvestmentsPage, {}), (steps) => initialData(steps.model))),
			run(Effect.map(Story.make(GoalsPage, {}), (steps) => initialData(steps.model))),
			run(Effect.map(Story.make(SettingsPage, {}), (steps) => initialData(steps.model))),
		])
		for (const state of states) {
			expect(state._tag).toBe("Initial")
			expect(state.waiting).toBe(true)
		}
	})

	it("updates transaction filters, search, sorting, and pagination", async () => {
		await run(
			Effect.map(Story.make(TransactionsPage, {}), (steps) => {
				steps
					.send({ _tag: "PageChanged", page: 3 })
					.send({ _tag: "SearchChanged", value: "rent" })
					.send({ _tag: "FilterChanged", filter: "income" })
					.send({ _tag: "AccountFilterChanged", value: "account-1" })
					.send({ _tag: "SortChanged", key: "amount" })
				expect(steps.model.page).toBe(0)
				expect(steps.model.search).toBe("rent")
				expect(steps.model.filter).toBe("income")
				expect(steps.model.accountFilter).toBe("account-1")
				expect(steps.model.sortKey).toBe("amount")

				steps.send({ _tag: "PageChanged", page: 2 })
				expect(steps.model.page).toBe(2)
				steps.send({ _tag: "PageChanged", page: -4 })
				expect(steps.model.page).toBe(0)

				steps.send({ _tag: "OpenCreate" })
				expect(steps.model.dialog).toBe("create")
				steps.send({ _tag: "CloseDialog" })
				expect(steps.model.dialog).toBe("none")
			}),
		)
	})

	it("rejects goal contributions that are not greater than zero", async () => {
		await run(
			Effect.map(Story.make(GoalsPage, {}), (steps) => {
				steps.send({ _tag: "MenuPicked", id: "goal-1", action: "progress" })
				expect(steps.model.progressId).toBe("goal-1")

				steps.send({ _tag: "ProgressChanged", value: "500" })
				expect(steps.model.progressAmount).toBe("500")

				steps.send({ _tag: "ProgressChanged", value: "-20" })
				steps.send({ _tag: "SubmitProgress", id: "goal-1" })
				expect(steps.model.progressError).toBe("Enter an amount greater than zero")
				expect(steps.model.pending).toBe(false)

				steps.send({ _tag: "ToggleCompleted" })
				expect(steps.model.showCompleted).toBe(true)
			}),
		)
	})

	it("opens and closes the account creation dialog", async () => {
		await run(
			Effect.map(Story.make(AccountsPage, {}), (steps) => {
				steps.send({ _tag: "OpenDialog" })
				expect(steps.model.dialogOpen).toBe(true)
				steps.send({ _tag: "FieldChanged", name: "name", value: "Savings" })
				expect(steps.model.form.name).toBe("Savings")
				steps.send({ _tag: "CloseDialog" })
				expect(steps.model.dialogOpen).toBe(false)
			}),
		)
	})
})
