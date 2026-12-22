/**
 * Plutus Postgres Schema
 * 
 * Effect Schema definitions for all 14 tables:
 * - users, sessions (auth)
 * - userProfiles, userSettings (user data)
 * - categories, accounts, transactions, subscriptions (finance)
 * - investments, investmentSnapshots, goals (portfolio)
 * - exchangeRates, notifications, activities (system)
 * 
 * All tables are ElectricSQL-compatible with clean primary keys and user_id scoping.
 */
import { Schema } from "effect"

export const UserId = Schema.String.pipe(Schema.brand("UserId"))
export type UserId = typeof UserId.Type

export const AccountId = Schema.String.pipe(Schema.brand("AccountId"))
export type AccountId = typeof AccountId.Type

export const CategoryId = Schema.String.pipe(Schema.brand("CategoryId"))
export type CategoryId = typeof CategoryId.Type

export const TransactionId = Schema.String.pipe(Schema.brand("TransactionId"))
export type TransactionId = typeof TransactionId.Type

export const SubscriptionId = Schema.String.pipe(Schema.brand("SubscriptionId"))
export type SubscriptionId = typeof SubscriptionId.Type

export const InvestmentId = Schema.String.pipe(Schema.brand("InvestmentId"))
export type InvestmentId = typeof InvestmentId.Type

export const GoalId = Schema.String.pipe(Schema.brand("GoalId"))
export type GoalId = typeof GoalId.Type

export const SessionId = Schema.String.pipe(Schema.brand("SessionId"))
export type SessionId = typeof SessionId.Type

export const AccountType = Schema.Literals(["checking", "savings", "credit", "cash", "investment"])
export type AccountType = typeof AccountType.Type

export const TransactionType = Schema.Literals(["expense", "income", "transfer"])
export type TransactionType = typeof TransactionType.Type

export const CategoryType = Schema.Literals(["expense", "income"])
export type CategoryType = typeof CategoryType.Type

export const SubscriptionFrequency = Schema.Literals(["daily", "weekly", "monthly", "quarterly", "yearly", "once"])
export type SubscriptionFrequency = typeof SubscriptionFrequency.Type

export const SubscriptionStatus = Schema.Literals(["active", "paused", "cancelled"])
export type SubscriptionStatus = typeof SubscriptionStatus.Type

export const InvestmentType = Schema.Literals([
	"stock",
	"etf",
	"crypto",
	"mutual_fund",
	"bond",
	"real_estate",
	"other",
])
export type InvestmentType = typeof InvestmentType.Type

export const NotificationType = Schema.Literals([
	"subscription_renewal",
	"goal_reached",
	"budget_exceeded",
	"general",
])
export type NotificationType = typeof NotificationType.Type

export const User = Schema.Struct({
	id: UserId,
	email: Schema.String,
	googleId: Schema.String,
	name: Schema.NullOr(Schema.String),
	avatarUrl: Schema.NullOr(Schema.String),
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type User = typeof User.Type

export const Session = Schema.Struct({
	id: SessionId,
	userId: UserId,
	expiresAt: Schema.DateFromString,
	createdAt: Schema.DateFromString,
})
export type Session = typeof Session.Type

export const UserProfile = Schema.Struct({
	id: Schema.String,
	userId: UserId,
	name: Schema.NullOr(Schema.String),
	avatar: Schema.NullOr(Schema.String),
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type UserProfile = typeof UserProfile.Type

export const UserSettings = Schema.Struct({
	id: Schema.String,
	userId: UserId,
	baseCurrency: Schema.String,
	defaultAccountId: Schema.NullOr(AccountId),
	notificationsEnabled: Schema.Boolean,
	emailNotifications: Schema.Boolean,
	dashboardDateRange: Schema.Number,
	onboardingCompleted: Schema.Boolean,
	onboardingStep: Schema.Number,
	firstWeekday: Schema.Number,
	firstDayOfMonth: Schema.Number,
	showCents: Schema.Boolean,
	showSign: Schema.Boolean,
	privacyMode: Schema.Boolean,
	numberEntry: Schema.Literals(["standard", "pre-dotted"]),
	calculatorEnabled: Schema.Boolean,
	incomeTracking: Schema.Boolean,
	noteSuggestions: Schema.Boolean,
	dailyCheckIn: Schema.Boolean,
	dailyCheckInHour: Schema.Number,
	upcomingChargeDays: Schema.Number,
	goalReminderDay: Schema.NullOr(Schema.Number),
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type UserSettings = typeof UserSettings.Type

export const BudgetPeriod = Schema.Literals(["day", "week", "month", "year"])
export type BudgetPeriod = typeof BudgetPeriod.Type

export const Budget = Schema.Struct({
	id: Schema.String,
	userId: UserId,
	categoryId: Schema.NullOr(CategoryId),
	amount: Schema.Number,
	currency: Schema.String,
	period: BudgetPeriod,
	resetAnchor: Schema.String,
	accountIds: Schema.NullOr(Schema.Array(Schema.String)),
	rolloverEnabled: Schema.Boolean,
	rolloverBalance: Schema.Number,
	rolloverAnchor: Schema.NullOr(Schema.String),
	sortOrder: Schema.Number,
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type Budget = typeof Budget.Type

export const QuickAddTemplate = Schema.Struct({
	id: Schema.String,
	userId: UserId,
	name: Schema.String,
	accountId: AccountId,
	categoryId: CategoryId,
	type: TransactionType,
	amount: Schema.Number,
	currency: Schema.String,
	note: Schema.NullOr(Schema.String),
	sortOrder: Schema.Number,
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type QuickAddTemplate = typeof QuickAddTemplate.Type

export const Category = Schema.Struct({
	id: CategoryId,
	userId: UserId,
	name: Schema.String,
	icon: Schema.String,
	color: Schema.String,
	type: CategoryType,
	isDefault: Schema.Boolean,
	sortOrder: Schema.Number,
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type Category = typeof Category.Type

export const Account = Schema.Struct({
	id: AccountId,
	userId: UserId,
	name: Schema.String,
	type: AccountType,
	currency: Schema.String,
	balance: Schema.Number,
	isArchived: Schema.Boolean,
	icon: Schema.NullOr(Schema.String),
	color: Schema.NullOr(Schema.String),
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type Account = typeof Account.Type

export const Transaction = Schema.Struct({
	id: TransactionId,
	userId: UserId,
	accountId: AccountId,
	categoryId: CategoryId,
	type: TransactionType,
	amount: Schema.Number,
	currency: Schema.String,
	convertedAmount: Schema.Number,
	description: Schema.String,
	date: Schema.DateFromString,
	subscriptionId: Schema.NullOr(SubscriptionId),
	toAccountId: Schema.NullOr(AccountId),
	notes: Schema.NullOr(Schema.String),
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type Transaction = typeof Transaction.Type

export const Subscription = Schema.Struct({
	id: SubscriptionId,
	userId: UserId,
	name: Schema.String,
	accountId: AccountId,
	categoryId: CategoryId,
	amount: Schema.Number,
	currency: Schema.String,
	frequency: SubscriptionFrequency,
	intervalCount: Schema.Number,
	startDate: Schema.DateFromString,
	nextRenewalDate: Schema.DateFromString,
	status: SubscriptionStatus,
	description: Schema.NullOr(Schema.String),
	notifyDaysBefore: Schema.Number,
	autoRenew: Schema.Boolean,
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type Subscription = typeof Subscription.Type

export const Investment = Schema.Struct({
	id: InvestmentId,
	userId: UserId,
	name: Schema.String,
	type: InvestmentType,
	symbol: Schema.NullOr(Schema.String),
	quantity: Schema.Number,
	purchasePrice: Schema.Number,
	currentPrice: Schema.Number,
	currency: Schema.String,
	purchaseDate: Schema.DateFromString,
	accountId: Schema.NullOr(AccountId),
	notes: Schema.NullOr(Schema.String),
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type Investment = typeof Investment.Type

export const InvestmentSnapshot = Schema.Struct({
	id: Schema.String,
	investmentId: InvestmentId,
	userId: UserId,
	price: Schema.Number,
	totalValue: Schema.Number,
	date: Schema.DateFromString,
	createdAt: Schema.DateFromString,
})
export type InvestmentSnapshot = typeof InvestmentSnapshot.Type

export const Goal = Schema.Struct({
	id: GoalId,
	userId: UserId,
	name: Schema.String,
	targetAmount: Schema.Number,
	currentAmount: Schema.Number,
	currency: Schema.String,
	targetDate: Schema.NullOr(Schema.DateFromString),
	accountId: Schema.NullOr(AccountId),
	icon: Schema.NullOr(Schema.String),
	color: Schema.NullOr(Schema.String),
	isCompleted: Schema.Boolean,
	kind: Schema.Literals(["savings", "debt"]),
	interestRate: Schema.NullOr(Schema.Number),
	monthlyAmount: Schema.NullOr(Schema.Number),
	paused: Schema.Boolean,
	createdAt: Schema.DateFromString,
	updatedAt: Schema.DateFromString,
})
export type Goal = typeof Goal.Type

export const ExchangeRate = Schema.Struct({
	id: Schema.String,
	baseCurrency: Schema.String,
	targetCurrency: Schema.String,
	rate: Schema.Number,
	timestamp: Schema.DateFromString,
	createdAt: Schema.DateFromString,
})
export type ExchangeRate = typeof ExchangeRate.Type

export const Notification = Schema.Struct({
	id: Schema.String,
	userId: UserId,
	type: NotificationType,
	title: Schema.String,
	message: Schema.String,
	isRead: Schema.Boolean,
	relatedId: Schema.NullOr(Schema.String),
	createdAt: Schema.DateFromString,
})
export type Notification = typeof Notification.Type

export const Activity = Schema.Struct({
	id: Schema.String,
	userId: UserId,
	type: Schema.String,
	entityId: Schema.String,
	entityType: Schema.String,
	description: Schema.String,
	timestamp: Schema.DateFromString,
	metadata: Schema.NullOr(Schema.Unknown),
	createdAt: Schema.DateFromString,
})
export type Activity = typeof Activity.Type
