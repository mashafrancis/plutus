/**
 * Natural-language search for the transaction log.
 *
 * "coffee last week" finds coffee inside last week, "$100" finds amounts of
 * 100, and "March to May" covers every day from March through May. Weeks and
 * months follow the first weekday and first day of the month from Settings.
 * Ranges are half-open: `start` is included and `end` is excluded.
 */
import {
	addDays,
	daysInMonth,
	resolvePeriod,
	shiftPeriod,
	type DateOnly,
	type PeriodSettings,
} from "@plutus/db/period"

export interface AmountFilter {
	readonly kind: "eq" | "gt" | "gte" | "lt" | "lte"
	readonly value: number
}

export interface SearchQuery {
	readonly text: string
	readonly start: DateOnly | null
	/** Exclusive. */
	readonly end: DateOnly | null
	readonly amount: AmountFilter | null
	readonly type: "expense" | "income" | "transfer" | null
}

interface Span {
	readonly start: DateOnly
	readonly end: DateOnly
	readonly from: number
	readonly to: number
}

const MONTHS = [
	"january",
	"february",
	"march",
	"april",
	"may",
	"june",
	"july",
	"august",
	"september",
	"october",
	"november",
	"december",
]

const monthIndex = (name: string): number => {
	const lower = name.toLowerCase()
	if (lower.length < 3) return -1
	return MONTHS.findIndex((month) => month.startsWith(lower) && (lower.length >= 3))
}

const pad = (value: number) => String(value).padStart(2, "0")

const makeDate = (year: number, month: number, day: number): DateOnly | null => {
	if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month - 1)) return null
	return `${year}-${pad(month)}-${pad(day)}`
}

const monthSpan = (year: number, month: number): { start: DateOnly; end: DateOnly } => ({
	start: `${year}-${pad(month)}-01`,
	end: month === 12 ? `${year + 1}-01-01` : `${year}-${pad(month + 1)}-01`,
})

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")

const MONTH_PATTERN = MONTHS.flatMap((month) => [month, month.slice(0, 3)]).sort((a, b) => b.length - a.length).join("|")

/** Finds the first date expression in `text`. */
const findDate = (text: string, today: DateOnly, settings: PeriodSettings): Span | null => {
	const year = Number(today.slice(0, 4))
	const period = (kind: "week" | "month" | "year", steps: number) => {
		let current = resolvePeriod(kind, today, settings)
		if (steps !== 0) current = shiftPeriod(current, steps, settings)
		return { start: current.start, end: current.end }
	}

	const candidates: Array<{ pattern: RegExp; range: (match: RegExpMatchArray) => { start: DateOnly; end: DateOnly } | null }> = [
		{
			pattern: /\b(\d{4})-(\d{2})-(\d{2})\b/,
			range: (m) => {
				const day = makeDate(Number(m[1]), Number(m[2]), Number(m[3]))
				return day ? { start: day, end: addDays(day, 1) } : null
			},
		},
		{ pattern: /\b(today)\b/, range: () => ({ start: today, end: addDays(today, 1) }) },
		{ pattern: /\b(yesterday)\b/, range: () => ({ start: addDays(today, -1), end: today }) },
		{ pattern: /\b(this|current) week\b/, range: () => period("week", 0) },
		{ pattern: /\b(last|past|previous) week\b/, range: () => period("week", -1) },
		{ pattern: /\b(this|current) month\b/, range: () => period("month", 0) },
		{ pattern: /\b(last|past|previous) month\b/, range: () => period("month", -1) },
		{ pattern: /\b(this|current) year\b/, range: () => period("year", 0) },
		{ pattern: /\b(last|past|previous) year\b/, range: () => period("year", -1) },
		{
			pattern: /\b(?:last|past) (\d{1,3}) days\b/,
			range: (m) => ({ start: addDays(today, -Number(m[1]) + 1), end: addDays(today, 1) }),
		},
		{
			pattern: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)? (${MONTH_PATTERN})\\.?(?: (\\d{4}))?\\b`),
			range: (m) => {
				const month = monthIndex(m[2] ?? "") + 1
				const day = makeDate(m[3] ? Number(m[3]) : year, month, Number(m[1]))
				return day ? { start: day, end: addDays(day, 1) } : null
			},
		},
		{
			pattern: new RegExp(`\\b(${MONTH_PATTERN})\\.? (\\d{1,2})(?:st|nd|rd|th)?(?:,? (\\d{4}))?\\b`),
			range: (m) => {
				const month = monthIndex(m[1] ?? "") + 1
				const day = makeDate(m[3] ? Number(m[3]) : year, month, Number(m[2]))
				return day ? { start: day, end: addDays(day, 1) } : null
			},
		},
		{
			pattern: new RegExp(`\\b(${MONTH_PATTERN})\\.?(?: (\\d{4}))?\\b`),
			range: (m) => {
				const month = monthIndex(m[1] ?? "") + 1
				let y = m[2] ? Number(m[2]) : year
				// A month later than the current one, without a year, means last year.
				if (!m[2] && month > Number(today.slice(5, 7))) y -= 1
				return monthSpan(y, month)
			},
		},
		{
			pattern: /\b(19|20)(\d{2})\b(?!\s*[.,]\d)/,
			range: (m) => {
				const y = Number(`${m[1]}${m[2]}`)
				return { start: `${y}-01-01`, end: `${y + 1}-01-01` }
			},
		},
	]

	let best: Span | null = null
	for (const candidate of candidates) {
		const match = candidate.pattern.exec(text)
		if (!match || match.index === undefined) continue
		const range = candidate.range(match)
		if (!range) continue
		if (!best || match.index < best.from) {
			best = { ...range, from: match.index, to: match.index + match[0].length }
		}
	}
	return best
}

const RANGE_SEPARATOR = /\s+(?:to|through|until|till|-|–)\s+/

const findRange = (text: string, today: DateOnly, settings: PeriodSettings): Span | null => {
	const separator = RANGE_SEPARATOR.exec(text)
	if (!separator) return null
	const left = text.slice(0, separator.index)
	const right = text.slice(separator.index + separator[0].length)
	const leftSpan = findDate(left, today, settings)
	const rightSpan = findDate(right, today, settings)
	if (!leftSpan || !rightSpan) return null
	if (left.slice(0, leftSpan.from).trim() || left.slice(leftSpan.to).trim()) return null
	if (right.slice(rightSpan.to).trim()) return null
	const prefix = right.slice(0, rightSpan.from).trim()
	if (prefix) return null
	return {
		start: leftSpan.start < rightSpan.start ? leftSpan.start : rightSpan.start,
		end: leftSpan.end > rightSpan.end ? leftSpan.end : rightSpan.end,
		from: leftSpan.from,
		to: separator.index + separator[0].length + rightSpan.to,
	}
}

const AMOUNT_PATTERN =
	/(?:^|\s)(?:(>=|<=|>|<|=|over|above|more than|under|below|less than|at least|at most)\s*)?(?:[$€£]|kes|usd|eur|gbp|ksh)?\s?(\d+(?:[.,]\d{1,2})?)(?=\s|$)/

const findAmount = (text: string): { filter: AmountFilter; from: number; to: number } | null => {
	const match = AMOUNT_PATTERN.exec(text)
	if (!match || match.index === undefined) return null
	const raw = match[0]
	const hasMarker = Boolean(match[1]) || /[$€£]|kes|usd|eur|gbp|ksh|[.,]\d/i.test(raw)
	// A bare number is only an amount when it is the whole query.
	if (!hasMarker && text.trim() !== raw.trim()) return null
	const value = Number((match[2] ?? "").replace(",", "."))
	if (!Number.isFinite(value)) return null
	const operator = (match[1] ?? "").toLowerCase()
	const kind: AmountFilter["kind"] =
		operator === ">" || operator === "over" || operator === "above" || operator === "more than"
			? "gt"
			: operator === ">=" || operator === "at least"
				? "gte"
				: operator === "<" || operator === "under" || operator === "below" || operator === "less than"
					? "lt"
					: operator === "<=" || operator === "at most"
						? "lte"
						: "eq"
	const leading = raw.length - raw.trimStart().length
	return { filter: { kind, value }, from: match.index + leading, to: match.index + raw.length }
}

const clean = (text: string) =>
	text
		.replace(/\s+/g, " ")
		.replace(/^\s*(?:in|on|during|from|for)\s+|\s+(?:in|on|during|from|for)\s*$/g, " ")
		.trim()

export const parseSearch = (
	raw: string,
	today: DateOnly,
	settings: PeriodSettings = { firstWeekday: 1, firstDayOfMonth: 1 },
): SearchQuery => {
	let text = raw.toLowerCase().trim()
	let type: SearchQuery["type"] = null
	const typeMatch = /\b(expenses?|income|transfers?|spending)\b/.exec(text)
	if (typeMatch && text.split(/\s+/).length <= 4) {
		const word = typeMatch[1] ?? ""
		type = word.startsWith("income") ? "income" : word.startsWith("transfer") ? "transfer" : "expense"
		if (text === word) text = ""
	}

	let start: DateOnly | null = null
	let end: DateOnly | null = null
	const range = findRange(text, today, settings) ?? findDate(text, today, settings)
	if (range) {
		start = range.start
		end = range.end
		text = `${text.slice(0, range.from)} ${text.slice(range.to)}`
	}

	let amount: AmountFilter | null = null
	const amountMatch = findAmount(text)
	if (amountMatch) {
		amount = amountMatch.filter
		text = `${text.slice(0, amountMatch.from)} ${text.slice(amountMatch.to)}`
	}

	return { text: clean(text), start, end, amount, type }
}

export const matchesAmount = (amount: number, filter: AmountFilter | null): boolean => {
	if (!filter) return true
	const value = Math.abs(amount)
	switch (filter.kind) {
		case "eq":
			return Math.abs(value - filter.value) < 0.005
		case "gt":
			return value > filter.value
		case "gte":
			return value >= filter.value
		case "lt":
			return value < filter.value
		case "lte":
			return value <= filter.value
	}
}

export const searchPattern = (text: string): string => escape(text)

/**
 * Evaluates a calculator expression such as "12.50 + 3 * 2". Supports
 * + - * / and parentheses. Returns null when the expression is invalid.
 */
export const evaluateExpression = (input: string): number | null => {
	const source = input.replace(/×/g, "*").replace(/÷/g, "/").replace(/,/g, "").replace(/\s+/g, "")
	if (!source || !/^[0-9.+\-*/()]+$/.test(source)) return null
	let position = 0
	const peek = () => source[position]

	const parseExpression = (): number => {
		let value = parseTerm()
		while (peek() === "+" || peek() === "-") {
			const operator = source[position++]
			const right = parseTerm()
			value = operator === "+" ? value + right : value - right
		}
		return value
	}
	const parseTerm = (): number => {
		let value = parseFactor()
		while (peek() === "*" || peek() === "/") {
			const operator = source[position++]
			const right = parseFactor()
			if (operator === "/" && right === 0) throw new Error("division by zero")
			value = operator === "*" ? value * right : value / right
		}
		return value
	}
	const parseFactor = (): number => {
		if (peek() === "-") {
			position++
			return -parseFactor()
		}
		if (peek() === "+") {
			position++
			return parseFactor()
		}
		if (peek() === "(") {
			position++
			const value = parseExpression()
			if (peek() !== ")") throw new Error("missing )")
			position++
			return value
		}
		const match = /^\d*\.?\d+/.exec(source.slice(position))
		if (!match) throw new Error("expected number")
		position += match[0].length
		return Number(match[0])
	}

	try {
		const value = parseExpression()
		if (position !== source.length || !Number.isFinite(value)) return null
		return Math.round(value * 100) / 100
	} catch {
		return null
	}
}

/** Converts digits typed in pre-dotted entry into an amount with cents: "1234" becomes "12.34". */
export const preDottedAmount = (input: string): string => {
	const digits = input.replace(/\D/g, "").replace(/^0+(?=\d)/, "")
	if (!digits) return ""
	const padded = digits.padStart(3, "0")
	return `${padded.slice(0, -2)}.${padded.slice(-2)}`
}

export interface NoteSuggestion {
	readonly description: string
	readonly amount: number
	readonly categoryId: string
	readonly accountId: string
	readonly type: "expense" | "income" | "transfer"
	readonly count: number
}

/** Suggests earlier transactions whose description starts with or contains the typed text. */
export const noteSuggestions = (
	transactions: ReadonlyArray<{
		description: string
		amount: number
		categoryId: string
		accountId: string
		type: "expense" | "income" | "transfer"
		date: string
	}>,
	text: string,
	type: string,
	limit = 5,
): NoteSuggestion[] => {
	const query = text.trim().toLowerCase()
	const groups = new Map<string, NoteSuggestion & { latest: string }>()
	for (const transaction of transactions) {
		if (transaction.type !== type) continue
		const description = transaction.description.trim()
		if (!description) continue
		const lower = description.toLowerCase()
		if (query && (!lower.includes(query) || lower === query)) continue
		const key = lower
		const existing = groups.get(key)
		if (!existing) {
			groups.set(key, {
				description,
				amount: transaction.amount,
				categoryId: transaction.categoryId,
				accountId: transaction.accountId,
				type: transaction.type,
				count: 1,
				latest: transaction.date,
			})
		} else {
			const newer = transaction.date > existing.latest
			groups.set(key, {
				...existing,
				count: existing.count + 1,
				...(newer
					? {
							amount: transaction.amount,
							categoryId: transaction.categoryId,
							accountId: transaction.accountId,
							latest: transaction.date,
						}
					: {}),
			})
		}
	}
	return [...groups.values()]
		.sort((a, b) => {
			if (query) {
				const aStarts = a.description.toLowerCase().startsWith(query) ? 0 : 1
				const bStarts = b.description.toLowerCase().startsWith(query) ? 0 : 1
				if (aStarts !== bStarts) return aStarts - bStarts
			}
			return b.count - a.count || (a.latest < b.latest ? 1 : -1)
		})
		.slice(0, limit)
		.map(({ latest: _latest, ...suggestion }) => suggestion)
}
