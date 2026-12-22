/** Nairobi (EAT) is UTC+3 all year, with no daylight saving time. */
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000

const MONTHS: ReadonlyMap<string, number> = new Map(
	["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].map((name, index) => [
		name,
		index + 1,
	]),
)

const pad = (n: number) => String(n).padStart(2, "0")

export interface DateParts {
	readonly year: number
	readonly month: number
	readonly day: number
	readonly hour: number
	readonly minute: number
	readonly second: number
	readonly hasTime: boolean
}

const valid = (parts: DateParts): boolean => {
	if (parts.month < 1 || parts.month > 12 || parts.day < 1 || parts.day > 31) return false
	if (parts.hour > 23 || parts.minute > 59 || parts.second > 59) return false
	const date = new Date(Date.UTC(parts.year, parts.month - 1, parts.day))
	return date.getUTCMonth() === parts.month - 1 && date.getUTCDate() === parts.day
}

const monthOf = (name: string): number | undefined => MONTHS.get(name.slice(0, 3).toLowerCase())

const TIME = String.raw`(?:[ T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm|AM|PM)?)?`

const ISO = new RegExp(String.raw`^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})${TIME}$`)
const DMY_NAME = new RegExp(String.raw`^(\d{1,2})[ \-/.]*([A-Za-z]{3,9})\.?,?[ \-/.]*(\d{4})${TIME}$`)
const MDY_NAME = new RegExp(String.raw`^([A-Za-z]{3,9})\.?[ \-/.]*(\d{1,2})(?:st|nd|rd|th)?,?[ \-/.]*(\d{4})${TIME}$`)
const NUMERIC = new RegExp(String.raw`^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4}|\d{2})${TIME}$`)

const withTime = (year: number, month: number, day: number, groups: ReadonlyArray<string | undefined>): DateParts => {
	let hour = Number(groups[0] ?? 0)
	const meridiem = groups[3]?.toLowerCase()
	if (meridiem === "pm" && hour < 12) hour += 12
	if (meridiem === "am" && hour === 12) hour = 0
	return {
		year,
		month,
		day,
		hour,
		minute: Number(groups[1] ?? 0),
		second: Number(groups[2] ?? 0),
		hasTime: groups[0] !== undefined,
	}
}

/**
 * Reads the date formats statements print: ISO, "Dec. 1, 2026", "20-Nov-2026",
 * "02/Dec/2026" and "20/11/2026". Numeric dates are read day first unless the
 * first number cannot be a day and the second can.
 */
export const parseDateParts = (raw: string): DateParts | null => {
	const text = raw.trim().replace(/\s+/g, " ")
	if (text.length === 0 || text.length > 40) return null
	let parts: DateParts | null = null

	let m = ISO.exec(text)
	if (m) parts = withTime(Number(m[1]), Number(m[2]), Number(m[3]), m.slice(4))

	if (!parts) {
		m = DMY_NAME.exec(text)
		const month = m ? monthOf(m[2] ?? "") : undefined
		if (m && month) parts = withTime(Number(m[3]), month, Number(m[1]), m.slice(4))
	}

	if (!parts) {
		m = MDY_NAME.exec(text)
		const month = m ? monthOf(m[1] ?? "") : undefined
		if (m && month) parts = withTime(Number(m[3]), month, Number(m[2]), m.slice(4))
	}

	if (!parts) {
		m = NUMERIC.exec(text)
		if (m) {
			let day = Number(m[1])
			let month = Number(m[2])
			if (day <= 12 && month > 12) [day, month] = [month, day]
			const yearText = m[3] ?? ""
			const year = yearText.length === 2 ? 2000 + Number(yearText) : Number(yearText)
			parts = withTime(year, month, day, m.slice(4))
		}
	}

	return parts && valid(parts) ? parts : null
}

/** "yyyy-MM-dd" of the calendar day. */
export const dayKey = (parts: DateParts): string => `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`

/**
 * Turns calendar parts into a UTC timestamp. Wall-clock values are read as
 * Nairobi time. A date without a time is pinned to 12:00 Nairobi time so the
 * calendar day stays the same in UTC and in local display.
 */
export const partsToUtcIso = (parts: DateParts, timeZone: "eat" | "utc" = "eat"): string => {
	const wall = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second)
	if (timeZone === "utc") return new Date(wall).toISOString()
	if (!parts.hasTime) {
		return new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12) - EAT_OFFSET_MS).toISOString()
	}
	return new Date(wall - EAT_OFFSET_MS).toISOString()
}

/** A date at the start of a line, followed by the rest of the line. */
const LEADING_DATE =
	/^(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[ \-/.]*[A-Za-z]{3,9}\.?,?[ \-/.]*\d{4}|[A-Za-z]{3,9}\.?[ \-/.]*\d{1,2},?[ \-/.]*\d{4}|\d{1,2}[-/.]\d{1,2}[-/.](?:\d{4}|\d{2}))(?:[ T](\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AaPp][Mm])?))?(?=\s|$)(.*)$/

export const leadingDate = (
	line: string,
): { readonly parts: DateParts; readonly rest: string; readonly end: number } | null => {
	const trimmedStart = line.length - line.trimStart().length
	const m = LEADING_DATE.exec(line.trimStart())
	if (!m) return null
	const dateText = `${m[1] ?? ""}${m[2] ? ` ${m[2]}` : ""}`
	const parts = parseDateParts(dateText)
	if (!parts) return null
	return { parts, rest: m[3] ?? "", end: trimmedStart + dateText.length }
}
