/**
 * API Request/Response Schemas
 *
 * Effect Schema definitions for all API payloads.
 * Using basic Schema types to ensure Effect v4 compatibility.
 */
import { Schema } from "effect"
import {
	AccountType,
	TransactionType,
	CategoryType,
	SubscriptionFrequency,
	SubscriptionStatus,
	InvestmentType,
} from "@plutus/db/schema"

export const CreateCategoryInput = Schema.Struct({
	name: Schema.String,
	icon: Schema.String,
	color: Schema.String,
	type: CategoryType,
	isDefault: Schema.optional(Schema.Boolean),
})
export type CreateCategoryInput = typeof CreateCategoryInput.Type

export const UpdateCategoryInput = Schema.Struct({
	name: Schema.optional(Schema.String),
	icon: Schema.optional(Schema.String),
	color: Schema.optional(Schema.String),
	type: Schema.optional(CategoryType),
	isDefault: Schema.optional(Schema.Boolean),
	sortOrder: Schema.optional(Schema.Number),
})
export type UpdateCategoryInput = typeof UpdateCategoryInput.Type

export const CreateAccountInput = Schema.Struct({
	name: Schema.String,
	type: AccountType,
	currency: Schema.String,
	balance: Schema.optional(Schema.Number),
	icon: Schema.optional(Schema.NullOr(Schema.String)),
	color: Schema.optional(Schema.NullOr(Schema.String)),
})
export type CreateAccountInput = typeof CreateAccountInput.Type

export const UpdateAccountInput = Schema.Struct({
	name: Schema.optional(Schema.String),
	type: Schema.optional(AccountType),
	currency: Schema.optional(Schema.String),
	balance: Schema.optional(Schema.Number),
	icon: Schema.optional(Schema.NullOr(Schema.String)),
	color: Schema.optional(Schema.NullOr(Schema.String)),
	isArchived: Schema.optional(Schema.Boolean),
})
export type UpdateAccountInput = typeof UpdateAccountInput.Type

export const CreateTransactionInput = Schema.Struct({
	accountId: Schema.String,
	categoryId: Schema.String,
	type: TransactionType,
	amount: Schema.Number,
	currency: Schema.String,
	convertedAmount: Schema.Number,
	description: Schema.String,
	date: Schema.String,
	subscriptionId: Schema.optional(Schema.NullOr(Schema.String)),
	toAccountId: Schema.optional(Schema.NullOr(Schema.String)),
	notes: Schema.optional(Schema.NullOr(Schema.String)),
})
export type CreateTransactionInput = typeof CreateTransactionInput.Type

export const UpdateTransactionInput = Schema.Struct({
	accountId: Schema.optional(Schema.String),
	categoryId: Schema.optional(Schema.String),
	type: Schema.optional(TransactionType),
	amount: Schema.optional(Schema.Number),
	currency: Schema.optional(Schema.String),
	convertedAmount: Schema.optional(Schema.Number),
	description: Schema.optional(Schema.String),
	date: Schema.optional(Schema.String),
	notes: Schema.optional(Schema.NullOr(Schema.String)),
	toAccountId: Schema.optional(Schema.NullOr(Schema.String)),
})
export type UpdateTransactionInput = typeof UpdateTransactionInput.Type

export const CreateSubscriptionInput = Schema.Struct({
	name: Schema.String,
	accountId: Schema.String,
	categoryId: Schema.String,
	amount: Schema.Number,
	currency: Schema.String,
	frequency: SubscriptionFrequency,
	startDate: Schema.String,
	nextRenewalDate: Schema.String,
	status: Schema.optional(SubscriptionStatus),
	description: Schema.optional(Schema.NullOr(Schema.String)),
	notifyDaysBefore: Schema.optional(Schema.Number),
	autoRenew: Schema.optional(Schema.Boolean),
	intervalCount: Schema.optional(Schema.Number.check(Schema.isBetween({ minimum: 1, maximum: 30 }))),
})
export type CreateSubscriptionInput = typeof CreateSubscriptionInput.Type

export const UpdateSubscriptionInput = Schema.Struct({
	name: Schema.optional(Schema.String),
	accountId: Schema.optional(Schema.String),
	categoryId: Schema.optional(Schema.String),
	amount: Schema.optional(Schema.Number),
	currency: Schema.optional(Schema.String),
	frequency: Schema.optional(SubscriptionFrequency),
	nextRenewalDate: Schema.optional(Schema.String),
	status: Schema.optional(SubscriptionStatus),
	description: Schema.optional(Schema.NullOr(Schema.String)),
	notifyDaysBefore: Schema.optional(Schema.Number),
	autoRenew: Schema.optional(Schema.Boolean),
	intervalCount: Schema.optional(Schema.Number.check(Schema.isBetween({ minimum: 1, maximum: 30 }))),
})
export type UpdateSubscriptionInput = typeof UpdateSubscriptionInput.Type

export const CreateInvestmentInput = Schema.Struct({
	name: Schema.String,
	type: InvestmentType,
	symbol: Schema.optional(Schema.NullOr(Schema.String)),
	quantity: Schema.Number,
	purchasePrice: Schema.Number,
	currentPrice: Schema.Number,
	currency: Schema.String,
	purchaseDate: Schema.String,
	accountId: Schema.optional(Schema.NullOr(Schema.String)),
	notes: Schema.optional(Schema.NullOr(Schema.String)),
})
export type CreateInvestmentInput = typeof CreateInvestmentInput.Type

export const UpdateInvestmentInput = Schema.Struct({
	name: Schema.optional(Schema.String),
	type: Schema.optional(InvestmentType),
	symbol: Schema.optional(Schema.NullOr(Schema.String)),
	quantity: Schema.optional(Schema.Number),
	purchasePrice: Schema.optional(Schema.Number),
	currentPrice: Schema.optional(Schema.Number),
	currency: Schema.optional(Schema.String),
	accountId: Schema.optional(Schema.NullOr(Schema.String)),
	notes: Schema.optional(Schema.NullOr(Schema.String)),
})
export type UpdateInvestmentInput = typeof UpdateInvestmentInput.Type

export const CreateGoalInput = Schema.Struct({
	name: Schema.String,
	targetAmount: Schema.Number,
	currentAmount: Schema.optional(Schema.Number),
	currency: Schema.String,
	targetDate: Schema.optional(Schema.NullOr(Schema.String)),
	accountId: Schema.optional(Schema.NullOr(Schema.String)),
	icon: Schema.optional(Schema.NullOr(Schema.String)),
	color: Schema.optional(Schema.NullOr(Schema.String)),
	kind: Schema.optional(Schema.Literals(["savings", "debt"])),
	interestRate: Schema.optional(Schema.NullOr(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)))),
	monthlyAmount: Schema.optional(Schema.NullOr(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)))),
	paused: Schema.optional(Schema.Boolean),
})
export type CreateGoalInput = typeof CreateGoalInput.Type

export const UpdateGoalInput = Schema.Struct({
	name: Schema.optional(Schema.String),
	targetAmount: Schema.optional(Schema.Number),
	currentAmount: Schema.optional(Schema.Number),
	currency: Schema.optional(Schema.String),
	targetDate: Schema.optional(Schema.NullOr(Schema.String)),
	accountId: Schema.optional(Schema.NullOr(Schema.String)),
	icon: Schema.optional(Schema.NullOr(Schema.String)),
	color: Schema.optional(Schema.NullOr(Schema.String)),
	isCompleted: Schema.optional(Schema.Boolean),
	kind: Schema.optional(Schema.Literals(["savings", "debt"])),
	interestRate: Schema.optional(Schema.NullOr(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)))),
	monthlyAmount: Schema.optional(Schema.NullOr(Schema.Number.check(Schema.isGreaterThanOrEqualTo(0)))),
	paused: Schema.optional(Schema.Boolean),
})
export type UpdateGoalInput = typeof UpdateGoalInput.Type

export const ContributeToGoalInput = Schema.Struct({
	amount: Schema.Number.check(Schema.isGreaterThan(0)),
})
export type ContributeToGoalInput = typeof ContributeToGoalInput.Type

export const UpdateUserProfileInput = Schema.Struct({
	name: Schema.optional(Schema.NullOr(Schema.String)),
	avatar: Schema.optional(Schema.NullOr(Schema.String)),
})
export type UpdateUserProfileInput = typeof UpdateUserProfileInput.Type

export const UpdateUserSettingsInput = Schema.Struct({
	baseCurrency: Schema.optional(Schema.String),
	defaultAccountId: Schema.optional(Schema.NullOr(Schema.String)),
	notificationsEnabled: Schema.optional(Schema.Boolean),
	emailNotifications: Schema.optional(Schema.Boolean),
	dashboardDateRange: Schema.optional(Schema.Number),
	onboardingCompleted: Schema.optional(Schema.Boolean),
	onboardingStep: Schema.optional(Schema.Number),
	firstWeekday: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 6 }))),
	firstDayOfMonth: Schema.optional(
		Schema.Int.check(
			Schema.makeFilter((day) => (day >= 1 && day <= 28) || day === 31 || "Use a day from 1 to 28, or 31 for the last day"),
		),
	),
	showCents: Schema.optional(Schema.Boolean),
	showSign: Schema.optional(Schema.Boolean),
	privacyMode: Schema.optional(Schema.Boolean),
	numberEntry: Schema.optional(Schema.Literals(["standard", "pre-dotted"])),
	calculatorEnabled: Schema.optional(Schema.Boolean),
	incomeTracking: Schema.optional(Schema.Boolean),
	noteSuggestions: Schema.optional(Schema.Boolean),
	dailyCheckIn: Schema.optional(Schema.Boolean),
	dailyCheckInHour: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 23 }))),
	upcomingChargeDays: Schema.optional(Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 7 }))),
	goalReminderDay: Schema.optional(Schema.NullOr(Schema.Int.check(Schema.isBetween({ minimum: 1, maximum: 28 })))),
})
export type UpdateUserSettingsInput = typeof UpdateUserSettingsInput.Type

export const ImportAccountTarget = Schema.Union([
	Schema.Struct({ _tag: Schema.Literal("existing"), id: Schema.String }),
	Schema.Struct({
		_tag: Schema.Literal("new"),
		name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(255)),
		type: AccountType,
		currency: Schema.String.check(Schema.isMinLength(3), Schema.isMaxLength(3)),
	}),
])

export const ImportDataInput = Schema.Struct({
	/** Legacy target. `account` takes precedence when both are present. */
	accountId: Schema.optional(Schema.String),
	account: Schema.optional(ImportAccountTarget),
	/** Account that deposits come from and withdrawals go to. Deposit and withdrawal rows become transfers with it. */
	fundingAccountId: Schema.optional(Schema.NullOr(Schema.String)),
	/** Balance before the first imported row. Applied only when the target account has no transactions. */
	openingBalance: Schema.optional(Schema.NullOr(Schema.Number.check(Schema.isFinite()))),
	/** Name used to prefer funding-account rows that mention the statement source. */
	institution: Schema.optional(Schema.NullOr(Schema.String.check(Schema.isMaxLength(255)))),
	/** Creates or updates the investment holding linked to an investment account. */
	holding: Schema.optional(
		Schema.NullOr(
			Schema.Struct({
				name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(255)),
				type: InvestmentType,
				asOf: Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/)),
			}),
		),
	),
	rows: Schema.Array(
		Schema.Struct({
			date: Schema.String.check(Schema.isPattern(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?Z$/)),
			note: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(500)),
			amount: Schema.Number.check(Schema.isGreaterThan(0), Schema.isFinite()),
			category: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(255)),
			type: Schema.Literals(["expense", "income", "deposit", "withdrawal"]),
		}),
	).check(Schema.isMinLength(1), Schema.isMaxLength(5000)),
	subscriptions: Schema.Array(
		Schema.Struct({
			name: Schema.String.check(Schema.isMinLength(1), Schema.isMaxLength(255)),
			amount: Schema.Number.check(Schema.isGreaterThan(0), Schema.isFinite()),
			frequency: Schema.Literals(["daily", "weekly", "monthly", "quarterly", "yearly"]),
			rowIndexes: Schema.Array(Schema.Int.check(Schema.isGreaterThanOrEqualTo(0))),
		}),
	).check(Schema.isMaxLength(500)),
})
export type ImportDataInput = typeof ImportDataInput.Type

export const MarkNotificationReadInput = Schema.Struct({
	notificationIds: Schema.Array(Schema.String),
})
export type MarkNotificationReadInput = typeof MarkNotificationReadInput.Type

export const ListQueryParams = Schema.Struct({
	limit: Schema.optional(Schema.Number),
	offset: Schema.optional(Schema.Number),
})
export type ListQueryParams = typeof ListQueryParams.Type

export const TransactionFilters = Schema.Struct({
	accountId: Schema.optional(Schema.String),
	categoryId: Schema.optional(Schema.String),
	type: Schema.optional(TransactionType),
	startDate: Schema.optional(Schema.String),
	endDate: Schema.optional(Schema.String),
	minAmount: Schema.optional(Schema.Number),
	maxAmount: Schema.optional(Schema.Number),
	search: Schema.optional(Schema.String),
})
export type TransactionFilters = typeof TransactionFilters.Type

export const DashboardSummary = Schema.Struct({
	netWorth: Schema.Number,
	netWorthChange: Schema.Number,
	netWorthChangePercent: Schema.Number,
	totalIncome: Schema.Number,
	totalExpenses: Schema.Number,
	totalSavings: Schema.Number,
	totalInvestments: Schema.Number,
	upcomingSubscriptions: Schema.Number,
	activeGoals: Schema.Number,
	accountsCount: Schema.Number,
})
export type DashboardSummary = typeof DashboardSummary.Type

export const CashflowSummary = Schema.Struct({
	period: Schema.String,
	income: Schema.Number,
	expenses: Schema.Number,
	net: Schema.Number,
})
export type CashflowSummary = typeof CashflowSummary.Type

export const SpendingByCategory = Schema.Struct({
	categoryId: Schema.String,
	categoryName: Schema.String,
	categoryColor: Schema.String,
	amount: Schema.Number,
	percentage: Schema.Number,
	transactionCount: Schema.Number,
})
export type SpendingByCategory = typeof SpendingByCategory.Type
