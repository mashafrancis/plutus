/**
 * Generic statement table reader, shared by PDF layout text and CSV records.
 *
 * It finds the header row by matching column names, assigns each value to a
 * column, and reads the direction of each row from the running balance when
 * the statement prints one.
 */
import { dayKey, leadingDate, parseDateParts, partsToUtcIso, type DateParts } from "./dates"
import type { ImportFailure } from "./types"

export type ColumnRole =
	| "date"
	| "description"
	| "reference"
	| "inflow"
	| "outflow"
	| "amount"
	| "balance"
	| "category"
	| "type"
	| "status"
	| "other"

interface Alias {
	readonly role: ColumnRole
	readonly names: ReadonlyArray<string>
}

/** Column names, matched as whole words inside a header cell. Longer names are tried first. */
const ALIASES: ReadonlyArray<Alias> = [
	{
		role: "date",
		names: [
			"completion time",
			"transaction date",
			"value date",
			"posting date",
			"trx date",
			"trxdate",
			"trans date",
			"date",
		],
	},
	{
		role: "description",
		names: [
			"narration",
			"particulars",
			"description",
			"details",
			"transaction details",
			"memo",
			"note",
			"remarks",
			"payee",
		],
	},
	{
		role: "reference",
		names: [
			"serialid",
			"serial id",
			"serial no",
			"receipt no",
			"receipt",
			"reference",
			"ref no",
			"ref",
			"transaction id",
		],
	},
	{
		role: "inflow",
		names: ["paid in", "money in", "credit", "credits", "inflow", "deposit", "deposits", "net interest", "received"],
	},
	{
		role: "outflow",
		names: ["paid out", "money out", "debit", "debits", "withdrawal", "withdrawals", "withdrawn", "outflow"],
	},
	{ role: "amount", names: ["amount", "transaction amount", "value"] },
	{
		role: "balance",
		names: ["running balance", "closing balance", "ledger balance", "balance", "closing"],
	},
	{ role: "category", names: ["category"] },
	{ role: "type", names: ["type", "transaction type"] },
	{ role: "status", names: ["transaction status", "status"] },
]

const normalize = (text: string): string =>
	text
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, " ")
		.trim()

const roleOf = (cell: string): ColumnRole => {
	const text = normalize(cell)
	if (text.length === 0 || text.length > 40) return "other"
	let best: { role: ColumnRole; length: number } | null = null
	for (const alias of ALIASES) {
		for (const name of alias.names) {
			const hit = text === name || new RegExp(`(^| )${name}( |$)`).test(text)
			if (hit && (!best || name.length > best.length)) best = { role: alias.role, length: name.length }
		}
	}
	return best?.role ?? "other"
}

export interface Cell {
	readonly text: string
	readonly start: number
	readonly end: number
}

/** Splits a layout line into cells at runs of two or more spaces. */
export const splitLayoutLine = (line: string): Cell[] => {
	const cells: Cell[] = []
	let index = 0
	while (index < line.length) {
		while (index < line.length && /\s/.test(line[index] ?? "")) index++
		if (index >= line.length) break
		const start = index
		let end = index
		while (end < line.length) {
			if (/\s/.test(line[end] ?? "") && /\s/.test(line[end + 1] ?? " ")) break
			end++
		}
		const text = line.slice(start, end).trimEnd()
		cells.push({ text, start, end: start + text.length })
		index = end
	}
	return cells
}

export interface Column {
	readonly role: ColumnRole
	readonly label: string
	readonly start: number
	readonly end: number
}

interface Header {
	readonly columns: ReadonlyArray<Column>
	readonly index: number
}

const headerFrom = (cells: ReadonlyArray<Cell>, index: number): Header | null => {
	const columns = cells.map((cell) => ({
		role: roleOf(cell.text),
		label: cell.text,
		start: cell.start,
		end: cell.end,
	}))
	const roles = new Set(columns.map((column) => column.role))
	const hasMoney = roles.has("inflow") || roles.has("outflow") || roles.has("amount") || roles.has("balance")
	if (!roles.has("date") || !hasMoney) return null
	const known = columns.filter((column) => column.role !== "other").length
	if (known < 2) return null
	return { columns, index }
}

const MONEY = /^\(?\s*(?:[A-Z]{3}|[$€£])?\s*-?\s*(?:[A-Z]{3}|[$€£])?\s*\d[\d,.]*\s*(?:[A-Z]{2})?\s*\)?-?$/

export interface Money {
	readonly value: number
	readonly negative: boolean
}

export const readMoney = (raw: string): Money | null => {
	const text = raw.trim()
	if (text.length === 0 || !MONEY.test(text)) return null
	const negative = text.startsWith("-") || text.endsWith("-") || /^\(.*\)$/.test(text) || /\(\s*[\d,.]/.test(text)
	let cleaned = text.replace(/[^\d.,]/g, "")
	const lastComma = cleaned.lastIndexOf(",")
	const lastDot = cleaned.lastIndexOf(".")
	if (lastComma >= 0 && lastDot >= 0) {
		// The separator that comes last is the decimal mark.
		cleaned = lastComma > lastDot ? cleaned.replace(/\./g, "").replace(",", ".") : cleaned.replace(/,/g, "")
	} else if (lastComma >= 0) {
		const decimals = cleaned.length - lastComma - 1
		const commas = cleaned.split(",").length - 1
		cleaned = commas === 1 && decimals !== 3 ? cleaned.replace(",", ".") : cleaned.replace(/,/g, "")
	}
	if (!/^\d+(\.\d+)?$/.test(cleaned)) return null
	return { value: Math.round(Number(cleaned) * 100) / 100, negative }
}

/** One statement row before categories are suggested. */
export interface TableRow {
	readonly date: string
	readonly day: string
	readonly description: string
	readonly reference: string | null
	readonly section: number
	/** Positive for money in, negative for money out. */
	readonly signed: number
	readonly category: string | null
	readonly declaredType: string | null
	readonly balance: number | null
}

export interface TableResult {
	readonly rows: ReadonlyArray<TableRow>
	readonly openingBalance: number | null
	readonly closingBalance: number | null
	readonly reconciled: boolean | null
	readonly reconciliationDetail: string | null
	readonly preamble: string
	readonly columns: ReadonlyArray<string>
	readonly internalMovements: number
}

export type TableParse = { readonly ok: true; readonly value: TableResult } | ImportFailure

interface Section {
	readonly index: number
	opening: number | null
	closing: number | null
	lastBalance: number | null
	previousBalance: number | null
	balanceMismatches: number
}

interface Draft {
	readonly parts: DateParts
	readonly description: string[]
	readonly reference: string | null
	readonly section: number
	readonly amounts: Map<ColumnRole, Money[]>
	readonly positional: Money[]
	readonly category: string | null
	readonly declaredType: string | null
	readonly balance: number | null
	readonly line: number
}

const OPENING = /^(opening balance|balance brought forward|balance b\/f|b\/f|opening bal)\b/i
const CLOSING = /^(closing balance|balance carried forward|balance c\/f|c\/f|closing bal)\b/i
const TOTAL = /^(total|totals|grand total)\b/i
const FOOTER =
	/^(printed by|this statement is|thank you|yours faithfully|for:|disclaimer|page \d+ of|\*\*\*|end of statement)/i
const SECTION = /^(transaction detail|statement of account|account details?)\b.*-\s*\S+/i

const center = (cell: { start: number; end: number }) => (cell.start + cell.end) / 2

/** Picks the header column closest to a layout cell, preferring right-edge alignment for money. */
const columnFor = (cell: Cell, columns: ReadonlyArray<Column>, money: boolean): Column | undefined => {
	let best: Column | undefined
	let bestDistance = Number.POSITIVE_INFINITY
	for (const column of columns) {
		const distance = money
			? Math.min(Math.abs(column.end - cell.end), Math.abs(center(column) - center(cell)))
			: cell.start >= column.start - 1 && cell.start < column.end + 1
				? 0
				: Math.abs(center(column) - center(cell))
		if (distance < bestDistance) {
			bestDistance = distance
			best = column
		}
	}
	return best
}

const toCents = (value: number) => Math.round(value * 100)
const money = (cents: number) =>
	(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const sumRole = (amounts: Map<ColumnRole, Money[]>, role: ColumnRole): number =>
	(amounts.get(role) ?? []).reduce(
		(total, item) => total + (item.negative ? -toCents(item.value) : toCents(item.value)),
		0,
	)

/**
 * Reads rows from a grid of cells. `layout` is true for PDF text where cells
 * carry character positions, and false for CSV where each cell is a column.
 */
export const readTable = (
	grid: ReadonlyArray<ReadonlyArray<Cell>>,
	options: {
		readonly layout: boolean
		readonly timeZone?: "eat" | "utc"
		readonly keepDateOnlyUtc?: boolean
	},
): TableParse => {
	const limit = Math.min(grid.length, 60)
	let header: Header | null = null
	for (let index = 0; index < limit && !header; index++) {
		header = headerFrom(grid[index] ?? [], index)
	}
	if (!header) {
		return {
			ok: false,
			error: "No table with a date column and an amount or balance column was found.",
		}
	}
	const columns = header.columns
	const hasBalance = columns.some((column) => column.role === "balance")
	const preamble = grid
		.slice(0, header.index)
		.map((cells) => cells.map((cell) => cell.text).join(" "))
		.join("\n")

	const sections: Section[] = []
	const newSection = (): Section => {
		const section: Section = {
			index: sections.length,
			opening: null,
			closing: null,
			lastBalance: null,
			previousBalance: null,
			balanceMismatches: 0,
		}
		sections.push(section)
		return section
	}
	let section = newSection()
	const drafts: Draft[] = []
	let current: Draft | null = null
	let totalIn: number | null = null
	let totalOut: number | null = null
	let inTable = true

	const cellsByRole = (cells: ReadonlyArray<Cell>): Map<ColumnRole, Cell[]> => {
		const byRole = new Map<ColumnRole, Cell[]>()
		cells.forEach((cell, position) => {
			const column = options.layout ? columnFor(cell, columns, readMoney(cell.text) !== null) : columns[position]
			if (!column) return
			const list = byRole.get(column.role) ?? []
			list.push(cell)
			byRole.set(column.role, list)
		})
		return byRole
	}

	const balanceOf = (cells: ReadonlyArray<Cell>): number | null => {
		const balanceCells = cellsByRole(cells).get("balance") ?? []
		for (const cell of [...balanceCells].reverse()) {
			const value = readMoney(cell.text)
			if (value) return value.negative ? -value.value : value.value
		}
		const numbers = cells.map((cell) => readMoney(cell.text)).filter((value): value is Money => value !== null)
		const last = numbers.at(-1)
		return last ? (last.negative ? -last.value : last.value) : null
	}

	for (let lineIndex = header.index + 1; lineIndex < grid.length; lineIndex++) {
		const cells = grid[lineIndex] ?? []
		if (cells.length === 0) continue
		const text = cells
			.map((cell) => cell.text)
			.join(" ")
			.trim()
		if (text.length === 0) continue

		if (text === "\f" || cells[0]?.text.startsWith("\f")) {
			current = null
			continue
		}

		const repeated = headerFrom(cells, lineIndex)
		if (repeated) {
			inTable = true
			current = null
			continue
		}

		if (SECTION.test(text)) {
			if (
				section.opening !== null ||
				section.lastBalance !== null ||
				drafts.some((draft) => draft.section === section.index)
			) {
				section = newSection()
			}
			current = null
			continue
		}

		if (FOOTER.test(text)) {
			current = null
			inTable = false
			continue
		}

		const firstText = cells.map((cell) => cell.text).find((cell) => !readMoney(cell)) ?? text
		const labelSource = [text, firstText, ...cells.map((cell) => cell.text)]
		if (labelSource.some((label) => OPENING.test(label))) {
			const balance = balanceOf(cells)
			if (section.opening === null) section.opening = balance
			section.previousBalance = balance
			section.lastBalance = balance
			current = null
			continue
		}
		if (labelSource.some((label) => CLOSING.test(label))) {
			section.closing = balanceOf(cells)
			current = null
			continue
		}
		if (labelSource.some((label) => TOTAL.test(label))) {
			const byRole = cellsByRole(cells)
			const inflow = sumRole(
				new Map(
					[...byRole].map(([role, list]) => [
						role,
						list.map((cell) => readMoney(cell.text)).filter((v): v is Money => v !== null),
					]),
				),
				"inflow",
			)
			const outflow = sumRole(
				new Map(
					[...byRole].map(([role, list]) => [
						role,
						list.map((cell) => readMoney(cell.text)).filter((v): v is Money => v !== null),
					]),
				),
				"outflow",
			)
			if (byRole.has("inflow")) totalIn = (totalIn ?? 0) + Math.abs(inflow)
			if (byRole.has("outflow")) totalOut = (totalOut ?? 0) + Math.abs(outflow)
			current = null
			continue
		}

		// Date: a date column value, or a date at the start of a layout line.
		const byRole = cellsByRole(cells)
		let parts: DateParts | null = null
		let descriptionCells: string[] = []
		const dateCell = byRole.get("date")?.[0]
		if (dateCell) parts = parseDateParts(dateCell.text) ?? leadingDate(dateCell.text)?.parts ?? null
		let layoutLead: ReturnType<typeof leadingDate> = null
		if (!parts && options.layout) {
			layoutLead = leadingDate(cells.map((cell) => cell.text).join("  "))
		}

		if (!parts && !layoutLead) {
			if (!inTable || !current) continue
			if (cells.some((cell) => readMoney(cell.text) !== null) && cells.length > 1) continue
			const continuation = cells
				.filter((cell) => {
					const column = options.layout ? columnFor(cell, columns, false) : undefined
					return !column || column.role === "description" || column.role === "other" || readMoney(cell.text) === null
				})
				.map((cell) => cell.text)
				.join(" ")
			if (continuation && !/^(page \d|-- \d)/i.test(continuation)) current.description.push(continuation)
			continue
		}

		const amounts = new Map<ColumnRole, Money[]>()
		const positional: Money[] = []
		let balance: number | null = null
		const reference = byRole.get("reference")?.[0]?.text.trim() ?? null
		const category = byRole.get("category")?.[0]?.text.trim() || null
		const declaredType = byRole.get("type")?.[0]?.text.trim() || null

		if (parts && options.layout) {
			// Layout columns drift, so read money cells in printed order. When the
			// balance is the last column, the last money cell is the balance.
			const moneyCells = cells
				.filter((cell) => cell !== dateCell)
				.map((cell) => ({ cell, money: readMoney(cell.text) }))
				.filter((item): item is { cell: Cell; money: Money } => item.money !== null && /\d[.,]\d/.test(item.cell.text))
			const balanceLast = hasBalance && columns.at(-1)?.role === "balance"
			const amountCells = balanceLast && moneyCells.length >= 2 ? moneyCells.slice(0, -1) : moneyCells
			if (balanceLast && moneyCells.length >= 2) {
				const last = moneyCells.at(-1)?.money
				if (last) balance = last.negative ? -last.value : last.value
			}
			for (const { cell, money: value } of amountCells) {
				const role = columnFor(cell, columns, true)?.role ?? "other"
				const bucket: ColumnRole = role === "inflow" || role === "outflow" || role === "amount" ? role : "amount"
				const values = amounts.get(bucket) ?? []
				values.push(value)
				amounts.set(bucket, values)
			}
			descriptionCells = cells
				.filter((cell) => cell !== dateCell && readMoney(cell.text) === null)
				.filter((cell) => {
					const role = columnFor(cell, columns, false)?.role
					return role !== "reference" || /\s/.test(cell.text)
				})
				.map((cell) => cell.text)
		} else if (parts) {
			for (const [role, list] of byRole) {
				if (
					role === "date" ||
					role === "description" ||
					role === "reference" ||
					role === "category" ||
					role === "type" ||
					role === "status"
				)
					continue
				for (const cell of list) {
					const value = readMoney(cell.text)
					if (!value) continue
					if (role === "balance") {
						balance = value.negative ? -value.value : value.value
						continue
					}
					const values = amounts.get(role) ?? []
					values.push(value)
					amounts.set(role, values)
				}
			}
			descriptionCells = [
				...(byRole.get("description") ?? []).map((cell) => cell.text),
				...(byRole.get("other") ?? []).filter((cell) => readMoney(cell.text) === null).map((cell) => cell.text),
			]
			if (descriptionCells.length === 0 && !options.layout) {
				descriptionCells = cells
					.filter(
						(_, position) => columns[position]?.role !== "date" && readMoney(cells[position]?.text ?? "") === null,
					)
					.map((cell) => cell.text)
			}
		} else if (layoutLead) {
			parts = layoutLead.parts
			const rest = layoutLead.rest
			const tokens = splitLayoutLine(rest)
			const words: string[] = []
			for (const token of tokens) {
				const pieces = token.text.split(/\s+/)
				for (const piece of pieces) {
					const value = readMoney(piece)
					if (
						value &&
						/\d/.test(piece) &&
						/[.,]\d{2}\)?$|^\(?-?\d/.test(piece) &&
						(piece.includes(".") || piece.includes(","))
					) {
						positional.push(value)
					} else {
						words.push(piece)
					}
				}
			}
			descriptionCells = [words.join(" ")]
		}
		if (!parts) continue

		current = {
			parts,
			description: descriptionCells.filter((value) => value.trim().length > 0),
			reference,
			section: section.index,
			amounts,
			positional,
			category,
			declaredType,
			balance,
			line: lineIndex + 1,
		}
		drafts.push(current)
	}

	if (drafts.length === 0) return { ok: false, error: "The table has no transactions." }

	const rows: TableRow[] = []
	const sectionByIndex = new Map(sections.map((item) => [item.index, item]))
	for (const draft of drafts) {
		const owner = sectionByIndex.get(draft.section)
		let signed = 0
		let balance = draft.balance

		if (draft.positional.length > 0) {
			const values = draft.positional
			if (hasBalance && values.length >= 2) {
				const last = values.at(-1)
				balance = last ? (last.negative ? -last.value : last.value) : null
				const amount = values.at(-2)
				signed = amount ? (amount.negative ? -toCents(amount.value) : toCents(amount.value)) : 0
			} else {
				const amount = values[0]
				signed = amount ? (amount.negative ? -toCents(amount.value) : toCents(amount.value)) : 0
			}
		} else {
			const inflow = sumRole(draft.amounts, "inflow")
			const outflow = sumRole(draft.amounts, "outflow")
			const amountValues = draft.amounts.get("amount") ?? []
			if (draft.amounts.has("inflow") || draft.amounts.has("outflow")) {
				const outflowSigned = draft.amounts.has("inflow") ? -Math.abs(outflow) : outflow < 0 ? outflow : -outflow
				signed = inflow + (draft.amounts.has("outflow") ? outflowSigned : 0)
				if (!draft.amounts.has("inflow") && draft.amounts.has("outflow")) signed = outflowSigned
			} else if (amountValues.length > 0) {
				signed = amountValues.reduce(
					(total, item) => total + (item.negative ? -toCents(item.value) : toCents(item.value)),
					0,
				)
			} else {
				const others = [...draft.amounts.entries()].filter(([role]) => role === "other").flatMap(([, list]) => list)
				signed = others.reduce((total, item) => total + (item.negative ? -toCents(item.value) : toCents(item.value)), 0)
			}
		}

		if (balance !== null && owner && owner.previousBalance !== null) {
			const change = toCents(balance) - toCents(owner.previousBalance)
			if (Math.abs(change) === Math.abs(signed) || signed === 0) {
				signed = change
			} else if (Math.abs(Math.abs(change) - Math.abs(signed)) > 1) {
				owner.balanceMismatches++
				if (change !== 0) signed = Math.sign(change) * Math.abs(signed)
			} else {
				signed = change
			}
		}
		if (balance !== null && owner) {
			owner.previousBalance = balance
			owner.lastBalance = balance
		}

		if (signed === 0) continue
		const description = draft.description.join(" ").replace(/\s+/g, " ").trim()
		const timeZone = options.timeZone ?? "eat"
		const date =
			options.keepDateOnlyUtc && !draft.parts.hasTime
				? partsToUtcIso(draft.parts, "utc")
				: partsToUtcIso(draft.parts, timeZone)
		rows.push({
			date,
			day: dayKey(draft.parts),
			description: description || "Imported transaction",
			reference: draft.reference,
			section: draft.section,
			signed: signed / 100,
			category: draft.category,
			declaredType: draft.declaredType,
			balance,
		})
	}

	// Mirrored movements between sections of the same statement cancel out.
	const dropped = new Set<number>()
	let internalMovements = 0
	if (sections.length > 1) {
		rows.forEach((row, index) => {
			if (dropped.has(index) || !row.reference) return
			const partner = rows.findIndex(
				(other, otherIndex) =>
					otherIndex !== index &&
					!dropped.has(otherIndex) &&
					other.section !== row.section &&
					other.reference === row.reference &&
					other.day === row.day &&
					toCents(other.signed) === -toCents(row.signed),
			)
			if (partner >= 0) {
				dropped.add(index)
				dropped.add(partner)
				internalMovements++
			}
		})
	}
	const kept = rows.filter((_, index) => !dropped.has(index))

	const openings = sections.map((item) => item.opening).filter((value): value is number => value !== null)
	const closings = sections
		.map((item) => item.closing ?? item.lastBalance)
		.filter((value): value is number => value !== null)
	const openingBalance = openings.length > 0 ? openings.reduce((sum, value) => sum + toCents(value), 0) / 100 : null
	const closingBalance =
		openings.length > 0 && closings.length > 0 ? closings.reduce((sum, value) => sum + toCents(value), 0) / 100 : null

	let reconciled: boolean | null = null
	let reconciliationDetail: string | null = null
	const movement = kept.reduce((sum, row) => sum + toCents(row.signed), 0)
	const mismatches = sections.reduce((sum, item) => sum + item.balanceMismatches, 0)
	if (openingBalance !== null && closingBalance !== null) {
		const expected = toCents(openingBalance) + movement
		reconciled = Math.abs(expected - toCents(closingBalance)) <= 1 && mismatches === 0
		reconciliationDetail = reconciled
			? `Opening balance ${money(toCents(openingBalance))} plus the movements equals the closing balance ${money(toCents(closingBalance))}.`
			: `Opening balance ${money(toCents(openingBalance))} plus the movements gives ${money(expected)}, and the statement closes at ${money(toCents(closingBalance))}.`
	} else if (totalIn !== null || totalOut !== null) {
		const paidIn = kept.filter((row) => row.signed > 0).reduce((sum, row) => sum + toCents(row.signed), 0)
		const paidOut = kept.filter((row) => row.signed < 0).reduce((sum, row) => sum - toCents(row.signed), 0)
		reconciled =
			(totalIn === null || Math.abs(paidIn - totalIn) <= 1) && (totalOut === null || Math.abs(paidOut - totalOut) <= 1)
		reconciliationDetail = reconciled
			? "Totals match the statement totals."
			: `Totals differ from the statement totals. Read in ${money(paidIn)} and out ${money(paidOut)}.`
	} else if (hasBalance) {
		reconciled = mismatches === 0
		reconciliationDetail = reconciled
			? "Every row matches the change in its running balance."
			: `${mismatches} rows differ from the change in the running balance.`
	}

	return {
		ok: true,
		value: {
			rows: kept,
			openingBalance,
			closingBalance,
			reconciled,
			reconciliationDetail,
			preamble,
			columns: columns.map((column) => column.label),
			internalMovements,
		},
	}
}

/** Reads layout text, such as the text pdf.ts extracts from a PDF. Pages may be separated by form feeds. */
export const readLayoutTable = (text: string): TableParse => {
	const grid = text
		.replace(/\f/g, "\n\f\n")
		.split(/\r?\n/)
		.map((line) => (line.trim() === "\f" ? [{ text: "\f", start: 0, end: 1 }] : splitLayoutLine(line)))
	return readTable(grid, { layout: true })
}
