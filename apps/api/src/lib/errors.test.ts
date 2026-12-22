/**
 * Error Types Tests
 */
import { describe, it, expect } from "vitest"
import {
	UnauthorizedError,
	NotFoundError,
	ValidationError,
	ForbiddenError,
	DatabaseError,
	ExternalServiceError,
} from "./errors.js"

describe("API Error Types", () => {
	describe("UnauthorizedError", () => {
		it("creates error with message", () => {
			const error = new UnauthorizedError({ message: "Session expired" })
			expect(error._tag).toBe("UnauthorizedError")
			expect(error.message).toBe("Session expired")
		})
	})

	describe("NotFoundError", () => {
		it("creates error with resource and id", () => {
			const error = new NotFoundError({ resource: "Account", id: "acc_123" })
			expect(error._tag).toBe("NotFoundError")
			expect(error.resource).toBe("Account")
			expect(error.id).toBe("acc_123")
		})
	})

	describe("ValidationError", () => {
		it("creates error with field and message", () => {
			const error = new ValidationError({ field: "email", message: "Invalid format" })
			expect(error._tag).toBe("ValidationError")
			expect(error.field).toBe("email")
			expect(error.message).toBe("Invalid format")
		})
	})

	describe("ForbiddenError", () => {
		it("creates error with message", () => {
			const error = new ForbiddenError({ message: "Access denied" })
			expect(error._tag).toBe("ForbiddenError")
			expect(error.message).toBe("Access denied")
		})
	})

	describe("DatabaseError", () => {
		it("creates error with operation and message", () => {
			const error = new DatabaseError({ operation: "insert", message: "Constraint violation" })
			expect(error._tag).toBe("DatabaseError")
			expect(error.operation).toBe("insert")
			expect(error.message).toBe("Constraint violation")
		})
	})

	describe("ExternalServiceError", () => {
		it("creates error with service and message", () => {
			const error = new ExternalServiceError({ service: "ExchangeRateAPI", message: "Rate limit exceeded" })
			expect(error._tag).toBe("ExternalServiceError")
			expect(error.service).toBe("ExchangeRateAPI")
			expect(error.message).toBe("Rate limit exceeded")
		})
	})
})
