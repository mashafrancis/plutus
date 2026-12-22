import type { ExportTransaction } from "../data/client"
import { toDimeCsv, toDimeDate } from "./csv"
import type { ImportRow } from "./types"

const escapeHtml = (value: string): string =>
	value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")

const titleType = (type: ExportTransaction["type"]) =>
	type === "income" ? "Income" : type === "expense" ? "Expense" : "Transfer"

/** Dime CSV for income and expense rows. Transfers are left out because Dime has no transfer type. */
export const exportToCsv = (transactions: ReadonlyArray<ExportTransaction>): string => {
	const rows: ImportRow[] = transactions
		.filter((t): t is ExportTransaction & { type: "income" | "expense" } => t.type !== "transfer")
		.map((t) => ({
			date: t.date,
			note: t.description,
			amount: t.amount,
			category: t.category,
			type: t.type,
		}))
	return toDimeCsv(rows)
}

export type ExportPeriod = "all" | "year" | "month"

/** Keeps transactions inside all time, the current calendar year, or the current calendar month. */
export const filterExportPeriod = (
	transactions: ReadonlyArray<ExportTransaction>,
	period: ExportPeriod,
	today = new Date(),
): ReadonlyArray<ExportTransaction> => {
	if (period === "all") return transactions
	const year = String(today.getFullYear())
	const prefix = period === "year" ? year : `${year}-${String(today.getMonth() + 1).padStart(2, "0")}`
	return transactions.filter((transaction) => {
		const raw = String(transaction.date)
		const date = /^\d{4}-\d{2}/.test(raw) ? raw : new Date(raw).toISOString()
		return date.slice(0, prefix.length) === prefix
	})
}

export const downloadText = (filename: string, content: string, mime: string): void => {
	const url = URL.createObjectURL(new Blob([content], { type: mime }))
	const link = document.createElement("a")
	link.href = url
	link.download = filename
	document.body.append(link)
	link.click()
	link.remove()
	setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export const exportFileName = (extension: "csv"): string =>
	`plutus-transactions-${new Date().toISOString().slice(0, 10)}.${extension}`

const money = (amount: number, currency: string) => {
	try {
		return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount)
	} catch {
		return `${currency} ${amount.toFixed(2)}`
	}
}

/** Builds a print-ready HTML report. The user saves it as a PDF from the print dialog. */
export const buildPdfReport = (transactions: ReadonlyArray<ExportTransaction>): string => {
	const byCurrency = new Map<string, { income: number; expense: number }>()
	const byCategory = new Map<string, { category: string; type: string; currency: string; total: number; count: number }>()
	for (const t of transactions) {
		if (t.type === "transfer") continue
		const totals = byCurrency.get(t.currency) ?? { income: 0, expense: 0 }
		totals[t.type] += t.amount
		byCurrency.set(t.currency, totals)
		const key = `${t.type}|${t.category}|${t.currency}`
		const entry = byCategory.get(key) ?? {
			category: t.category,
			type: t.type,
			currency: t.currency,
			total: 0,
			count: 0,
		}
		entry.total += t.amount
		entry.count++
		byCategory.set(key, entry)
	}

	const summary = [...byCurrency.entries()]
		.map(
			([currency, totals]) => `
			<tr><td>${escapeHtml(currency)}</td>
			<td class="num income">${money(totals.income, currency)}</td>
			<td class="num expense">${money(totals.expense, currency)}</td>
			<td class="num">${money(totals.income - totals.expense, currency)}</td></tr>`,
		)
		.join("")

	const categories = [...byCategory.values()]
		.sort((a, b) => b.total - a.total)
		.map(
			(entry) => `
			<tr><td>${escapeHtml(entry.category)}</td><td>${titleType(entry.type as ExportTransaction["type"])}</td>
			<td class="num">${entry.count}</td><td class="num">${money(entry.total, entry.currency)}</td></tr>`,
		)
		.join("")

	const rows = transactions
		.map(
			(t) => `
			<tr><td class="nowrap">${escapeHtml(toDimeDate(t.date).replace(" +0000", ""))}</td>
			<td>${escapeHtml(t.description)}</td>
			<td>${escapeHtml(t.category)}</td>
			<td>${escapeHtml(t.account)}</td>
			<td>${titleType(t.type)}</td>
			<td class="num ${t.type === "income" ? "income" : t.type === "expense" ? "expense" : ""}">${money(t.amount, t.currency)}</td></tr>`,
		)
		.join("")

	return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Plutus transactions ${new Date().toISOString().slice(0, 10)}</title>
<style>
	@page { size: A4; margin: 16mm; }
	body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; color: #111; font-size: 11px; }
	h1 { font-size: 22px; margin: 0 0 4px; }
	h2 { font-size: 14px; margin: 20px 0 6px; }
	.muted { color: #666; }
	table { width: 100%; border-collapse: collapse; }
	th, td { text-align: left; padding: 4px 6px; border-bottom: 1px solid #e5e5e5; vertical-align: top; }
	th { background: #f5f5f5; font-weight: 600; }
	.num { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
	.nowrap { white-space: nowrap; }
	.income { color: #047857; }
	.expense { color: #b91c1c; }
	thead { display: table-header-group; }
	tr { break-inside: avoid; }
</style>
</head>
<body>
	<h1>Plutus transaction report</h1>
	<p class="muted">Generated ${escapeHtml(new Date().toLocaleString())}. ${transactions.length} transaction${transactions.length === 1 ? "" : "s"}. Times are in UTC.</p>
	<h2>Summary</h2>
	<table><thead><tr><th>Currency</th><th class="num">Income</th><th class="num">Expenses</th><th class="num">Net</th></tr></thead>
	<tbody>${summary || `<tr><td colspan="4" class="muted">No transactions</td></tr>`}</tbody></table>
	<h2>By category</h2>
	<table><thead><tr><th>Category</th><th>Type</th><th class="num">Count</th><th class="num">Total</th></tr></thead>
	<tbody>${categories || `<tr><td colspan="4" class="muted">No transactions</td></tr>`}</tbody></table>
	<h2>Transactions</h2>
	<table><thead><tr><th>Date</th><th>Note</th><th>Category</th><th>Account</th><th>Type</th><th class="num">Amount</th></tr></thead>
	<tbody>${rows || `<tr><td colspan="6" class="muted">No transactions</td></tr>`}</tbody></table>
	<script>window.addEventListener("load", function () { window.print() })</script>
</body>
</html>`
}

export const openPdfReport = (transactions: ReadonlyArray<ExportTransaction>): boolean => {
	const report = window.open("", "_blank")
	if (!report) return false
	report.document.open()
	report.document.write(buildPdfReport(transactions))
	report.document.close()
	return true
}
