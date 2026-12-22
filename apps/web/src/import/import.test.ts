import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import { parseCsvAmount, parseCsvDate, parseDimeCsv, toDimeCsv, toDimeDate } from "./csv"
import { reconstructLines } from "./lines"
import { eatToUtcIso, statementTextToRows } from "./statement"
import { detectSubscriptions } from "./subscriptions"
import { exportToCsv } from "./export"
import type { ImportRow } from "./types"

const sample = readFileSync(new URL("../../public/sample-import.csv", import.meta.url), "utf8")

describe("parseDimeCsv", () => {
	it("reads the sample file", () => {
		const result = parseDimeCsv(sample)
		expect(result.ok).toBe(true)
		if (!result.ok) return
		expect(result.rows).toHaveLength(8)
		expect(result.rows[0]).toEqual({
			date: "2023-09-26T14:42:00.000Z",
			note: "Doctor’s Appointment",
			amount: 70.3,
			category: "Healthcare",
			type: "expense",
		})
		expect(result.rows[1]?.category).toBe("Subscriptions")
	})

	it("reads quoted fields containing commas and quotes", () => {
		const result = parseDimeCsv(
			'Date,Note,Amount,Category,Type\n2024-01-02 10:00:00 +0000,"Lunch, with ""friends""",12.50,Food,Expense\n',
		)
		expect(result.ok && result.rows[0]?.note).toBe('Lunch, with "friends"')
	})

	it("matches headers case-insensitively and accepts currency symbols and separators", () => {
		const result = parseDimeCsv("date,description,AMOUNT,category\n2024-01-02,\"KES 1,234.50\",,")
		expect(result.ok).toBe(false)
		const ok = parseDimeCsv("date,description,AMOUNT,category,type\n2024-01-02,Salary,\"KES 1,234.50\",Salary,Income")
		expect(ok.ok && ok.rows[0]).toMatchObject({ amount: 1234.5, type: "income", note: "Salary" })
	})

	it("treats a negative amount as an expense when there is no Type column", () => {
		const result = parseDimeCsv("Date,Note,Amount\n2024-01-02,Coffee,-4.25\n2024-01-03,Refund,4.25")
		expect(result.ok && result.rows.map((row) => [row.type, row.amount, row.category])).toEqual([
			["expense", 4.25, "Other"],
			["income", 4.25, "Other Income"],
		])
	})

	it("reports the line of an unreadable value", () => {
		const result = parseDimeCsv("Date,Note,Amount,Category,Type\n2024-01-02,A,1,Food,Expense\n2024-01-03,B,abc,Food,Expense")
		expect(result).toEqual({ ok: false, error: 'Line 3: "abc" is not an amount we can read.' })
	})

	it("rejects files without Date and Amount columns", () => {
		expect(parseDimeCsv("Foo,Bar\n1,2")).toEqual({
			ok: false,
			error: "The CSV needs Date and Amount columns, like the sample file.",
		})
	})
})

describe("csv values", () => {
	it("parses Dime dates with offsets", () => {
		expect(parseCsvDate("2023-09-26 14:42:00 +0000")).toBe("2023-09-26T14:42:00.000Z")
		expect(parseCsvDate("2023-09-26 14:42:00 +0300")).toBe("2023-09-26T11:42:00.000Z")
		expect(parseCsvDate("2023-09-26")).toBe("2023-09-26T00:00:00.000Z")
		expect(parseCsvDate("not a date")).toBeNull()
	})

	it("parses accounting negatives", () => {
		expect(parseCsvAmount("(1,000.00)")).toEqual({ value: 1000, negative: true })
		expect(parseCsvAmount("$12.5")).toEqual({ value: 12.5, negative: false })
	})

	it("formats Dime dates", () => {
		expect(toDimeDate("2023-09-26T14:42:00.000Z")).toBe("2023-09-26 14:42:00 +0000")
	})
})

describe("toDimeCsv", () => {
	it("round trips the sample file", () => {
		const parsed = parseDimeCsv(sample)
		if (!parsed.ok) throw new Error(parsed.error)
		expect(toDimeCsv(parsed.rows)).toBe(sample)
	})

	it("quotes notes that contain commas", () => {
		const rows: ImportRow[] = [
			{ date: "2024-01-02T10:00:00.000Z", note: "A, B", amount: 1, category: "Food", type: "expense" },
		]
		const csv = toDimeCsv(rows)
		expect(csv).toContain('"A, B"')
		const back = parseDimeCsv(csv)
		expect(back.ok && back.rows).toEqual(rows)
	})

	it("leaves transfers out of exports", () => {
		const csv = exportToCsv([
			{ date: "2024-01-02T10:00:00.000Z", description: "Move", amount: 5, currency: "KES", category: "Other", type: "transfer", account: "A", notes: null },
			{ date: "2024-01-02T10:00:00.000Z", description: "Pay", amount: 5, currency: "KES", category: "Other", type: "expense", account: "A", notes: null },
		])
		expect(csv.trim().split("\n")).toEqual(["Date,Note,Amount,Category,Type", "2024-01-02 10:00:00 +0000,Pay,5.00,Other,Expense"])
	})
})

const statementText = [
	"M-PESA STATEMENT",
	"SUMMARY",
	"TRANSACTION TYPE          PAID IN        PAID OUT",
	"TOTAL:                    5,000.00       2,623.00",
	"DETAILED STATEMENT",
	"Receipt No.  Completion Time       Details                                   Transaction Status   Paid In   Withdrawn   Balance",
	"TKT1ABC234   2026-12-21 11:00:57   Funds received from - 254711111111 JANE   Completed            5,000.00              6,000.00",
	"                                   DOE",
	"TKT1ABC235   2026-12-20 09:15:00   Customer Transfer to - 254722222222 JOHN  Completed                      -1,500.00   4,500.00",
	"TKT1ABC236   2026-12-20 09:15:00   Customer Transfer of Funds Charge         Completed                      -23.00      4,477.00",
	"TKT1ABC237   2026-12-19 20:01:10   Pay Merchant Online to 4093441 - NETFLIX.COM Completed                   -1,100.00   3,377.00",
	"\fReceipt No.  Completion Time       Details                                   Transaction Status   Paid In   Withdrawn   Balance",
	"TKT1ABC238   2026-11-19 20:01:10   Something Unknown                         Completed                      -0.00       3,377.00",
	"Disclaimer: statement",
].join("\n")

describe("statementTextToRows", () => {
	it("parses and categorizes statement rows and reconciles with the summary", () => {
		const result = statementTextToRows(statementText)
		expect(result.ok).toBe(true)
		if (!result.ok) return
		expect(result.reconciliation.reconciled).toBe(true)
		expect(result.rows.map((row) => [row.note, row.category, row.type, row.amount])).toEqual([
			["Received from Jane Doe", "Transfers Received", "income", 5000],
			["Sent to John", "Transfers", "expense", 1500],
			["M-PESA Transfer Fee", "Fees", "expense", 23],
			["Netflix", "Subscriptions", "expense", 1100],
		])
		expect(result.unmatched).toBe(0)
		expect(result.rows[0]?.date).toBe("2026-12-21T08:00:57.000Z")
	})

	it("flags totals that differ from the summary", () => {
		const result = statementTextToRows(statementText.replace("TOTAL:                    5,000.00", "TOTAL:                    6,000.00"))
		expect(result.ok && result.reconciliation.reconciled).toBe(false)
	})

	it("rejects PDFs that are not statements", () => {
		expect(statementTextToRows("Invoice\nTotal 10")).toEqual({
			ok: false,
			error: "This PDF has no M-PESA statement summary.",
		})
	})

	it("converts Nairobi time to UTC", () => {
		expect(eatToUtcIso("2026-12-21 01:00:57")).toBe("2026-12-20T22:00:57.000Z")
	})
})

describe("reconstructLines", () => {
	it("groups runs by baseline and separates columns with spaces", () => {
		const text = reconstructLines([
			{ str: "Completed", x: 200, y: 100, width: 40, charWidth: 4 },
			{ str: "TKT1ABC234", x: 0, y: 100.5, width: 40, charWidth: 4 },
			{ str: "Next line", x: 0, y: 90, width: 36, charWidth: 4 },
		])
		expect(text.split("\n")).toEqual(["TKT1ABC234" + " ".repeat(40) + "Completed", "Next line"])
	})
})

describe("detectSubscriptions", () => {
	const row = (date: string, note: string, category = "Subscriptions", amount = 10): ImportRow => ({
		date,
		note,
		amount,
		category,
		type: "expense",
	})

	it("groups subscription charges and infers frequency from the gaps", () => {
		const rows = [
			row("2026-10-01T00:00:00.000Z", "Netflix", "Subscriptions", 1100),
			row("2026-11-01T00:00:00.000Z", "Netflix", "Subscriptions", 1100),
			row("2026-12-01T00:00:00.000Z", "netflix", "Subscriptions", 1200),
			row("2026-12-02T00:00:00.000Z", "Spotify", "Subscriptions", 9.8),
			row("2026-12-03T00:00:00.000Z", "Naivas", "Groceries"),
			row("2026-12-01T00:00:00.000Z", "Cloud", "Subscriptions"),
			row("2026-12-08T00:00:00.000Z", "Cloud", "Subscriptions"),
		]
		expect(detectSubscriptions(rows)).toEqual([
			{ name: "Netflix", amount: 1200, frequency: "monthly", rowIndexes: [0, 1, 2] },
			{ name: "Spotify", amount: 9.8, frequency: "monthly", rowIndexes: [3] },
			{ name: "Cloud", amount: 10, frequency: "weekly", rowIndexes: [5, 6] },
		])
	})
})
