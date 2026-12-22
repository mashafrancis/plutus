import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { parseCsv } from "./csv"
import { parseDateParts } from "./dates"
import { statementTextToDraft } from "./pdf"
import { matchAccount } from "./suggest"
import { readLayoutTable, readMoney, splitLayoutLine } from "./table"
import type { StatementDraft } from "./types"

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}-statement.txt`, import.meta.url), "utf8")

const draftOf = (text: string): StatementDraft => {
	const result = statementTextToDraft(text)
	if (!result.ok) throw new Error(result.error)
	return result.draft
}

const groups = (draft: StatementDraft) => {
	const result: Record<string, { count: number; total: number }> = {}
	for (const row of draft.rows) {
		const key = `${row.note} | ${row.type} | ${row.category}`
		const group = result[key] ?? { count: 0, total: 0 }
		group.count++
		group.total = Math.round((group.total + row.amount) * 100) / 100
		result[key] = group
	}
	return result
}

describe("Etica money market statement", () => {
	const draft = draftOf(fixture("etica"))

	it("suggests the Etica investment account in KES", () => {
		expect(draft.source).toMatchObject({
			institution: "Etica Money Market Fund",
			accountNumber: "10000X",
			currency: "KES",
			suggestedType: "investment",
			suggestedName: "Etica",
		})
		expect(
			matchAccount(draft.source, [
				{ id: "1", name: "MPESA" },
				{ id: "2", name: "Etica" },
			])?.id,
		).toBe("2")
	})

	it("reads every movement and reconciles with the opening and closing balance", () => {
		expect(draft.rows).toHaveLength(42)
		expect(draft.openingBalance).toBe(1725051.62)
		expect(draft.closingBalance).toBe(1161223.96)
		expect(draft.reconciliation?.reconciled).toBe(true)
	})

	it("suggests kinds and categories from the narration", () => {
		expect(groups(draft)).toEqual({
			"Interest | income | Interest": { count: 22, total: 6432.34 },
			"Mpesa Fees | expense | Fees": { count: 9, total: 260 },
			"Withdrawal | withdrawal | Investment Withdrawal": { count: 9, total: 790000 },
			"Investment | deposit | Investments": { count: 2, total: 220000 },
		})
		expect(draft.unmatched).toBe(0)
	})

	it("pins date-only rows to midday in Nairobi", () => {
		expect(draft.rows[0]?.date).toBe("2026-12-01T09:00:00.000Z")
		expect(draft.asOf).toBe("2026-12-22T09:00:00.000Z")
	})
})

describe("Qona Sacco statement", () => {
	const draft = draftOf(fixture("qona"))

	it("suggests the Qona investment account", () => {
		expect(draft.source).toMatchObject({
			institution: "Qona Sacco",
			currency: "KES",
			suggestedType: "investment",
			suggestedName: "Qona",
		})
		expect(
			matchAccount(draft.source, [
				{ id: "1", name: "MPESA" },
				{ id: "2", name: "Etica" },
			]),
		).toBeNull()
	})

	it("drops movements between the Sacco's own accounts and keeps the external deposit", () => {
		expect(draft.rows.map((row) => [row.date, row.note, row.amount, row.type, row.category])).toEqual([
			["2026-11-27T09:00:00.000Z", "SAFARICOM NOVEMBER 2026", 7500, "deposit", "Investments"],
		])
	})

	it("adds the opening and closing balances of every product section", () => {
		expect(draft.openingBalance).toBe(154900)
		expect(draft.closingBalance).toBe(162400)
		expect(draft.reconciliation?.reconciled).toBe(true)
	})

	it("joins descriptions that wrap onto the next line", () => {
		const table = readLayoutTable(fixture("qona"))
		expect(table.ok && table.value.internalMovements).toBe(2)
	})
})

describe("M-PESA statements", () => {
	it("keep the dedicated parser and report reconciliation as text", () => {
		const text = [
			"M-PESA STATEMENT",
			"SUMMARY",
			"TRANSACTION TYPE          PAID IN        PAID OUT",
			"TOTAL:                    5,000.00       1,500.00",
			"DETAILED STATEMENT",
			"Receipt No.  Completion Time       Details                                   Transaction Status   Paid In   Withdrawn   Balance",
			"TKT1ABC234   2026-12-21 11:00:57   Funds received from - 254711111111 JANE DOE   Completed            5,000.00              6,000.00",
			"TKT1ABC235   2026-12-20 09:15:00   Customer Transfer to - 254722222222 JOHN DOE  Completed                      -1,500.00   4,500.00",
			"Disclaimer: statement",
		].join("\n")
		const draft = draftOf(text)
		expect(draft.source.institution).toBe("M-PESA")
		expect(draft.rows.map((row) => row.type)).toEqual(["income", "expense"])
		expect(draft.reconciliation).toEqual({
			reconciled: true,
			detail: "Totals match the statement summary. Paid in 5,000.00, paid out 1,500.00.",
		})
	})

	it("rejects a PDF without a statement table", () => {
		expect(statementTextToDraft("Invoice\nTotal 10")).toEqual({
			ok: false,
			error: "No statement table was found in this PDF. It needs a table with dates and amounts or balances.",
		})
	})
})

describe("CSV statements", () => {
	it("reads semicolon files with debit and credit columns and preamble lines", () => {
		const result = parseCsv(
			[
				"Account statement;;;;",
				"Period;01/11/2026;30/11/2026;;",
				"Date;Description;Debit;Credit;Balance",
				"01/11/2026;Opening balance;;;1000,00",
				"03/11/2026;Naivas supermarket;250,50;;749,50",
				"05/11/2026;Salary;;5000,00;5749,50",
			].join("\n"),
		)
		expect(result.ok).toBe(true)
		if (!result.ok) return
		expect(result.draft.rows.map((row) => [row.date, row.note, row.amount, row.type, row.category])).toEqual([
			["2026-11-03T00:00:00.000Z", "Naivas supermarket", 250.5, "expense", "Groceries"],
			["2026-11-05T00:00:00.000Z", "Salary", 5000, "income", "Other Income"],
		])
		expect(result.draft.openingBalance).toBe(1000)
		expect(result.draft.closingBalance).toBe(5749.5)
		expect(result.draft.reconciliation?.reconciled).toBe(true)
	})

	it("reads withdrawal and deposit columns", () => {
		const result = parseCsv(
			"Transaction Date,Details,Withdrawal,Deposit,Balance\n2026-12-01,Coffee shop,4.25,,95.75\n2026-12-02,Refund,,4.25,100.00\n",
		)
		expect(result.ok && result.draft.rows.map((row) => [row.note, row.type, row.amount])).toEqual([
			["Coffee shop", "expense", 4.25],
			["Refund", "income", 4.25],
		])
	})

	it("keeps explicit category and type columns", () => {
		const result = parseCsv("Date,Note,Amount,Category,Type\n2024-01-02,Lunch,12.50,Food,Expense\n")
		expect(result.ok && result.draft.rows[0]).toMatchObject({
			category: "Food",
			type: "expense",
			amount: 12.5,
		})
	})
})

describe("table values", () => {
	it("reads dates printed in statement formats", () => {
		expect(parseDateParts("Dec. 1, 2026")).toMatchObject({ year: 2026, month: 12, day: 1 })
		expect(parseDateParts("20-Nov-2026")).toMatchObject({ year: 2026, month: 11, day: 20 })
		expect(parseDateParts("02/Dec/2026")).toMatchObject({ year: 2026, month: 12, day: 2 })
		expect(parseDateParts("25/11/2026")).toMatchObject({ year: 2026, month: 11, day: 25 })
		expect(parseDateParts("11/25/2026")).toMatchObject({ year: 2026, month: 11, day: 25 })
		expect(parseDateParts("31/02/2026")).toBeNull()
	})

	it("reads amounts with separators, parentheses and decimal commas", () => {
		expect(readMoney("1,725,051.62")).toEqual({ value: 1725051.62, negative: false })
		expect(readMoney("(30.00)")).toEqual({ value: 30, negative: true })
		expect(readMoney("250,50")).toEqual({ value: 250.5, negative: false })
		expect(readMoney("1.234,56")).toEqual({ value: 1234.56, negative: false })
		expect(readMoney("Interest")).toBeNull()
	})

	it("splits layout cells at runs of spaces", () => {
		expect(
			splitLayoutLine("  27-Nov-2026     1             SAFARICOM NOVEMBER 2026   7,500.00").map((cell) => cell.text),
		).toEqual(["27-Nov-2026", "1", "SAFARICOM NOVEMBER 2026", "7,500.00"])
	})
})
