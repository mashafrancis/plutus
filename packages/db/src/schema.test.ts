/**
 * Schema Tests
 */
import { describe, it, expect } from "vitest"
import { Schema } from "effect"
import {
	UserId,
	AccountId,
	CategoryId,
	TransactionId,
	AccountType,
	TransactionType,
	CategoryType,
	SubscriptionFrequency,
	SubscriptionStatus,
	InvestmentType,
	NotificationType,
	User,
	Account,
	Category,
	Transaction,
} from "./schema.js"

describe("Branded ID Types", () => {
	it("UserId accepts strings", () => {
		const result = Schema.decodeSync(UserId)("user_123")
		expect(result).toBe("user_123")
	})

	it("AccountId accepts strings", () => {
		const result = Schema.decodeSync(AccountId)("acc_456")
		expect(result).toBe("acc_456")
	})

	it("CategoryId accepts strings", () => {
		const result = Schema.decodeSync(CategoryId)("cat_789")
		expect(result).toBe("cat_789")
	})

	it("TransactionId accepts strings", () => {
		const result = Schema.decodeSync(TransactionId)("txn_abc")
		expect(result).toBe("txn_abc")
	})
})

describe("Enum Types", () => {
	it("AccountType accepts valid values", () => {
		expect(Schema.decodeSync(AccountType)("checking")).toBe("checking")
		expect(Schema.decodeSync(AccountType)("savings")).toBe("savings")
		expect(Schema.decodeSync(AccountType)("credit")).toBe("credit")
		expect(Schema.decodeSync(AccountType)("cash")).toBe("cash")
		expect(Schema.decodeSync(AccountType)("investment")).toBe("investment")
	})

	it("TransactionType accepts valid values", () => {
		expect(Schema.decodeSync(TransactionType)("expense")).toBe("expense")
		expect(Schema.decodeSync(TransactionType)("income")).toBe("income")
		expect(Schema.decodeSync(TransactionType)("transfer")).toBe("transfer")
	})

	it("CategoryType accepts valid values", () => {
		expect(Schema.decodeSync(CategoryType)("expense")).toBe("expense")
		expect(Schema.decodeSync(CategoryType)("income")).toBe("income")
	})

	it("SubscriptionFrequency accepts valid values", () => {
		const decode = Schema.decodeSync(SubscriptionFrequency)
		expect(decode("daily")).toBe("daily")
		expect(decode("weekly")).toBe("weekly")
		expect(decode("monthly")).toBe("monthly")
		expect(decode("quarterly")).toBe("quarterly")
		expect(decode("yearly")).toBe("yearly")
		expect(decode("once")).toBe("once")
	})

	it("SubscriptionStatus accepts valid values", () => {
		const decode = Schema.decodeSync(SubscriptionStatus)
		expect(decode("active")).toBe("active")
		expect(decode("paused")).toBe("paused")
		expect(decode("cancelled")).toBe("cancelled")
	})

	it("InvestmentType accepts valid values", () => {
		const decode = Schema.decodeSync(InvestmentType)
		expect(decode("stock")).toBe("stock")
		expect(decode("etf")).toBe("etf")
		expect(decode("crypto")).toBe("crypto")
		expect(decode("bond")).toBe("bond")
	})

	it("NotificationType accepts valid values", () => {
		const decode = Schema.decodeSync(NotificationType)
		expect(decode("subscription_renewal")).toBe("subscription_renewal")
		expect(decode("goal_reached")).toBe("goal_reached")
		expect(decode("budget_exceeded")).toBe("budget_exceeded")
		expect(decode("general")).toBe("general")
	})
})

describe("Entity Schemas", () => {
	const validDate = "2024-01-15T10:30:00Z"

	it("User schema validates complete user", () => {
		const user = {
			id: "user_123",
			email: "test@example.com",
			googleId: "google_123",
			name: "Test User",
			avatarUrl: "https://example.com/avatar.jpg",
			createdAt: validDate,
			updatedAt: validDate,
		}
		const result = Schema.decodeSync(User)(user)
		expect(result.id).toBe("user_123")
		expect(result.email).toBe("test@example.com")
	})

	it("User schema allows null name and avatarUrl", () => {
		const user = {
			id: "user_123",
			email: "test@example.com",
			googleId: "google_123",
			name: null,
			avatarUrl: null,
			createdAt: validDate,
			updatedAt: validDate,
		}
		const result = Schema.decodeSync(User)(user)
		expect(result.name).toBeNull()
		expect(result.avatarUrl).toBeNull()
	})

	it("Category schema validates complete category", () => {
		const category = {
			id: "cat_123",
			userId: "user_123",
			name: "Food",
			icon: "🍕",
			color: "#FF5733",
			type: "expense" as const,
			isDefault: false,
			sortOrder: 0,
			createdAt: validDate,
			updatedAt: validDate,
		}
		const result = Schema.decodeSync(Category)(category)
		expect(result.name).toBe("Food")
		expect(result.type).toBe("expense")
	})

	it("Account schema validates complete account", () => {
		const account = {
			id: "acc_123",
			userId: "user_123",
			name: "Checking Account",
			type: "checking" as const,
			currency: "USD",
			balance: 1000.50,
			isArchived: false,
			icon: null,
			color: null,
			createdAt: validDate,
			updatedAt: validDate,
		}
		const result = Schema.decodeSync(Account)(account)
		expect(result.name).toBe("Checking Account")
		expect(result.balance).toBe(1000.50)
	})

	it("Transaction schema validates complete transaction", () => {
		const transaction = {
			id: "txn_123",
			userId: "user_123",
			accountId: "acc_123",
			categoryId: "cat_123",
			type: "expense" as const,
			amount: 50.00,
			currency: "USD",
			convertedAmount: 50.00,
			description: "Coffee",
			date: validDate,
			subscriptionId: null,
			toAccountId: null,
			notes: null,
			createdAt: validDate,
			updatedAt: validDate,
		}
		const result = Schema.decodeSync(Transaction)(transaction)
		expect(result.description).toBe("Coffee")
		expect(result.amount).toBe(50.00)
	})
})
