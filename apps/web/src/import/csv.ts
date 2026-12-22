import { detectSource, tableToDraft } from "./suggest"
import { readTable } from "./table"
import type { ImportFailure, ImportRow, ImportType, StatementDraft, StatementSource } from "./types"

export const DIME_CSV_HEADER = "Date,Note,Amount,Category,Type"

export type CsvParseResult = { readonly ok: true; readonly rows: ReadonlyArray<ImportRow> } | ImportFailure

/** Splits CSV text into records, honouring quoted fields, doubled quotes and line breaks inside quotes. */
export const parseCsvRecords = (text: string, delimiter = ","): string[][] => {
	const source = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
	const records: string[][] = []
	let record: string[] = []
	let field = ""
	let quoted = false

	for (let i = 0; i < source.length; i++) {
		const char = source[i]
		if (quoted) {
			if (char === '"') {
				if (source[i + 1] === '"') {
					field += '"'
					i++
				} else {
					quoted = false
				}
			} else {
				field += char
			}
			continue
		}
		if (char === '"' && field.length === 0) {
			quoted = true
		} else if (char === delimiter) {
			record.push(field)
			field = ""
		} else if (char === "\n" || char === "\r") {
			if (char === "\r" && source[i + 1] === "\n") i++
			record.push(field)
			records.push(record)
			record = []
			field = ""
		} else {
			field += char
		}
	}
	if (field.length > 0 || record.length > 0) {
		record.push(field)
		records.push(record)
	}
	return records.filter((cells) => cells.some((cell) => cell.trim().length > 0))
}

const DIME_DATE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?\s*(Z|[+-]\d{2}:?\d{2})?$/

/** Parses Dime's "yyyy-MM-dd HH:mm:ss +0000" and ISO timestamps. A missing offset is read as UTC. */
export const parseCsvDate = (raw: string): string | null => {
	const match = DIME_DATE.exec(raw.trim())
	if (!match) {
		const fallback = Date.parse(raw.trim())
		return Number.isNaN(fallback) ? null : new Date(fallback).toISOString()
	}
	const [, y, mo, d, h = "0", mi = "0", s = "0", offset] = match
	const utc = Date.UTC(Number(y), Number(mo) - 1, Number(d), Number(h), Number(mi), Number(s))
	if (Number.isNaN(utc)) return null
	let offsetMinutes = 0
	if (offset && offset !== "Z") {
		const sign = offset.startsWith("-") ? -1 : 1
		const digits = offset.slice(1).replace(":", "")
		offsetMinutes = sign * (Number(digits.slice(0, 2)) * 60 + Number(digits.slice(2, 4)))
	}
	const date = new Date(utc - offsetMinutes * 60_000)
	if (date.getUTCFullYear() !== Number(y) && !offset) return null
	return date.toISOString()
}

interface ParsedAmount {
	readonly value: number
	readonly negative: boolean
}

/** Accepts currency symbols, thousands separators, a leading minus and accounting parentheses. */
export const parseCsvAmount = (raw: string): ParsedAmount | null => {
	const trimmed = raw.trim()
	const negative = trimmed.startsWith("-") || /^\(.*\)$/.test(trimmed) || /-\s*[\d.,]+$/.test(trimmed)
	const cleaned = trimmed.replace(/[^\d.]/g, "")
	if (!/^\d+(\.\d+)?$/.test(cleaned)) return null
	const value = Math.round(Number(cleaned) * 100) / 100
	return { value, negative }
}

/** Picks the delimiter that splits the most lines into the same number of fields. */
export const detectDelimiter = (text: string): string => {
	const lines = text
		.split(/\r?\n/)
		.filter((line) => line.trim().length > 0)
		.slice(0, 30)
	let best = ","
	let bestScore = 0
	for (const delimiter of [",", ";", "\t", "|"]) {
		const counts = lines.map((line) => parseCsvRecords(line, delimiter)[0]?.length ?? 1)
		const frequency = new Map<number, number>()
		for (const count of counts) if (count > 1) frequency.set(count, (frequency.get(count) ?? 0) + 1)
		const score = Math.max(0, ...[...frequency.entries()].map(([count, times]) => times * count))
		if (score > bestScore) {
			bestScore = score
			best = delimiter
		}
	}
	return best
}

const parseType = (raw: string | undefined): ImportType | null => {
	const value = (raw ?? "").trim().toLowerCase()
	if (value === "income" || value === "credit") return "income"
	if (value === "expense" || value === "debit") return "expense"
	return null
}

export const parseDimeCsv = (text: string): CsvParseResult => {
	const records = parseCsvRecords(text)
	const header = records[0]
	if (!header) return { ok: false, error: "The CSV file is empty." }

	const columns = new Map(header.map((name, index) => [name.trim().toLowerCase(), index]))
	const column = (...names: string[]) => {
		for (const name of names) {
			const index = columns.get(name)
			if (index !== undefined) return index
		}
		return undefined
	}
	const dateIndex = column("date")
	const amountIndex = column("amount")
	if (dateIndex === undefined || amountIndex === undefined) {
		return { ok: false, error: "The CSV needs Date and Amount columns, like the sample file." }
	}
	const noteIndex = column("note", "description")
	const categoryIndex = column("category")
	const typeIndex = column("type")

	const cell = (record: string[], index: number | undefined) =>
		index === undefined ? "" : (record[index] ?? "").trim()

	const rows: ImportRow[] = []
	for (const [offset, record] of records.slice(1).entries()) {
		const line = offset + 2
		const date = parseCsvDate(cell(record, dateIndex))
		if (!date)
			return {
				ok: false,
				error: `Line ${line}: "${cell(record, dateIndex)}" is not a date we can read.`,
			}
		const amount = parseCsvAmount(cell(record, amountIndex))
		if (!amount) {
			return {
				ok: false,
				error: `Line ${line}: "${cell(record, amountIndex)}" is not an amount we can read.`,
			}
		}
		if (amount.value === 0) continue
		const declared = parseType(cell(record, typeIndex))
		const type: ImportType = declared ?? (amount.negative ? "expense" : "income")
		const note = cell(record, noteIndex) || "Imported transaction"
		rows.push({
			date,
			note: note.slice(0, 500),
			amount: amount.value,
			category: cell(record, categoryIndex) || (type === "income" ? "Other Income" : "Other"),
			type,
		})
	}
	if (rows.length === 0) return { ok: false, error: "The CSV file has no transactions." }
	return { ok: true, rows }
}

const emptySource = (): StatementSource => ({
	institution: null,
	accountNumber: null,
	currency: null,
	suggestedType: "checking",
	suggestedName: null,
})

const draftFromRows = (rows: ReadonlyArray<ImportRow>, source: StatementSource = emptySource()): StatementDraft => ({
	source,
	openingBalance: null,
	closingBalance: null,
	asOf:
		rows
			.map((row) => row.date)
			.sort()
			.at(-1) ?? null,
	rows,
	reconciliation: null,
	unmatched: 0,
})

export type CsvDraftResult = { readonly ok: true; readonly draft: StatementDraft } | ImportFailure

/**
 * Reads any CSV export. Files in the Dime shape keep their exact reading.
 * Other layouts, such as bank exports with Debit and Credit columns, preamble
 * lines, or semicolon delimiters, go through the generic table reader.
 */
export const parseCsv = (text: string): CsvDraftResult => {
	const delimiter = detectDelimiter(text)
	const records = parseCsvRecords(text, delimiter)
	const header = records[0]?.map((name) => name.trim().toLowerCase()) ?? []
	const dimeShape =
		delimiter === "," && header.includes("date") && header.includes("amount") && records[0] !== undefined
	if (dimeShape && (header.includes("category") || header.includes("type") || header.includes("note"))) {
		const parsed = parseDimeCsv(text)
		if (!parsed.ok) return parsed
		const source = detectSource(text.split(/\r?\n/).slice(0, 1).join("\n"))
		return {
			ok: true,
			draft: draftFromRows(parsed.rows, {
				...source,
				suggestedType: "checking",
				institution: null,
				suggestedName: null,
			}),
		}
	}

	let offset = 0
	const grid = records.map((record, rowIndex) => {
		void rowIndex
		return record.map((field, position) => {
			const start = offset
			offset += field.length + 1
			return { text: field.trim(), start, end: start + field.length, position }
		})
	})
	// CSV cells map to columns by index, so give each cell the position of its column.
	const positioned = grid.map((record) =>
		record.map((cell) => ({
			text: cell.text,
			start: cell.position * 1000,
			end: cell.position * 1000 + cell.text.length,
		})),
	)
	const table = readTable(positioned, { layout: false, timeZone: "utc", keepDateOnlyUtc: true })
	if (!table.ok) {
		if (dimeShape) {
			const parsed = parseDimeCsv(text)
			if (!parsed.ok) return parsed
		}
		const hasHeader = records.some((record) => record.some((cell) => /^date$/i.test(cell.trim())))
		return hasHeader
			? { ok: false, error: "The CSV needs Date and Amount columns, like the sample file." }
			: {
					ok: false,
					error:
						table.error === "The table has no transactions."
							? "The CSV file has no transactions."
							: "The CSV needs Date and Amount columns, like the sample file.",
				}
	}
	if (table.value.rows.length === 0) return { ok: false, error: "The CSV file has no transactions." }

	// Keep the Dime timestamp rules for ISO dates that carry a time or offset.
	const draft = tableToDraft(table.value, text)
	return { ok: true, draft }
}

const pad = (n: number) => String(n).padStart(2, "0")

/** "2023-09-26T14:42:00.000Z" -> "2023-09-26 14:42:00 +0000" */
export const toDimeDate = (iso: string): string => {
	const date = new Date(iso)
	return (
		`${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ` +
		`${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} +0000`
	)
}

const csvField = (value: string): string => (/[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value)

export const toDimeCsv = (rows: ReadonlyArray<ImportRow>): string =>
	[
		DIME_CSV_HEADER,
		...rows.map((row) =>
			[
				toDimeDate(row.date),
				csvField(row.note),
				row.amount.toFixed(2),
				csvField(row.category),
				row.type === "income" ? "Income" : "Expense",
			].join(","),
		),
	].join("\n") + "\n"
