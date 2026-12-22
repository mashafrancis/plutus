/**
 * Calendar periods shared by Insights, budgets and search.
 *
 * Dates are calendar days written as `YYYY-MM-DD`. Every period is half-open:
 * it includes `start` and excludes `end`. Arithmetic runs in UTC so daylight
 * saving changes never move a boundary.
 */

export type DateOnly = string

export type PeriodKind = "day" | "week" | "month" | "quarter" | "year" | "custom"

export interface PeriodSettings {
	/** 0 is Sunday, 6 is Saturday. */
	readonly firstWeekday: number
	/** 1 to 28, or 31 for the last day of each month. */
	readonly firstDayOfMonth: number
}

export interface Period {
	readonly kind: PeriodKind
	readonly start: DateOnly
	/** Exclusive. */
	readonly end: DateOnly
}

export type BucketUnit = "day" | "week" | "month" | "year"

export interface Bucket {
	readonly start: DateOnly
	/** Exclusive. */
	readonly end: DateOnly
	readonly label: string
	readonly unit: BucketUnit
}

export const DEFAULT_PERIOD_SETTINGS: PeriodSettings = { firstWeekday: 1, firstDayOfMonth: 1 }

const DAY_MS = 86_400_000
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/
const LAST_DAY = 31
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
const MONTHS_LONG = [
	"January",
	"February",
	"March",
	"April",
	"May",
	"June",
	"July",
	"August",
	"September",
	"October",
	"November",
	"December",
]

export const isDateOnly = (value: string): boolean => {
	if (!DATE_PATTERN.test(value)) return false
	const [year, month, day] = value.split("-").map(Number) as [number, number, number]
	const date = new Date(Date.UTC(year, month - 1, day))
	return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

const toUtc = (date: DateOnly): Date => {
	const [year, month, day] = date.slice(0, 10).split("-").map(Number) as [number, number, number]
	return new Date(Date.UTC(year, month - 1, day))
}

const fromUtc = (date: Date): DateOnly => date.toISOString().slice(0, 10)

export const toDateOnly = (value: string | Date): DateOnly =>
	typeof value === "string" ? value.slice(0, 10) : value.toISOString().slice(0, 10)

export const addDays = (date: DateOnly, days: number): DateOnly =>
	fromUtc(new Date(toUtc(date).getTime() + days * DAY_MS))

export const daysBetween = (start: DateOnly, end: DateOnly): number =>
	Math.round((toUtc(end).getTime() - toUtc(start).getTime()) / DAY_MS)

export const weekdayOf = (date: DateOnly): number => toUtc(date).getUTCDay()

export const daysInMonth = (year: number, monthIndex: number): number =>
	new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate()

const makeDate = (year: number, monthIndex: number, day: number): DateOnly =>
	fromUtc(new Date(Date.UTC(year, monthIndex, day)))

export const normalizeSettings = (settings: Partial<PeriodSettings> | undefined): PeriodSettings => {
	const weekday = settings?.firstWeekday
	const monthDay = settings?.firstDayOfMonth
	return {
		firstWeekday:
			typeof weekday === "number" && weekday >= 0 && weekday <= 6
				? Math.trunc(weekday)
				: DEFAULT_PERIOD_SETTINGS.firstWeekday,
		firstDayOfMonth:
			typeof monthDay === "number" && ((monthDay >= 1 && monthDay <= 28) || monthDay === LAST_DAY)
				? Math.trunc(monthDay)
				: DEFAULT_PERIOD_SETTINGS.firstDayOfMonth,
	}
}

/** Day `startDay` of the given month, or that month's last day when it is shorter. */
export const monthPeriodStart = (year: number, monthIndex: number, startDay: number): DateOnly => {
	const first = new Date(Date.UTC(year, monthIndex, 1))
	const y = first.getUTCFullYear()
	const m = first.getUTCMonth()
	const length = daysInMonth(y, m)
	return makeDate(y, m, Math.min(Math.max(startDay, 1), length))
}

/** The start of the month period that contains `date`. */
export const monthStartContaining = (date: DateOnly, startDay: number): DateOnly => {
	const value = toUtc(date)
	const start = monthPeriodStart(value.getUTCFullYear(), value.getUTCMonth(), startDay)
	if (date >= start) return start
	return monthPeriodStart(value.getUTCFullYear(), value.getUTCMonth() - 1, startDay)
}

/**
 * The start of the month period `months` after the one starting at `start`.
 * A start on its month's last day keeps to the later day the setting asks for,
 * so the period after 28 Feb is 31 Mar when months start on their last day.
 */
export const monthPeriodStartAfter = (start: DateOnly, months: number, startDay: number): DateOnly => {
	const value = toUtc(start)
	const day = value.getUTCDate()
	const length = daysInMonth(value.getUTCFullYear(), value.getUTCMonth())
	const anchor = day === length ? Math.max(day, startDay) : day
	return monthPeriodStart(value.getUTCFullYear(), value.getUTCMonth() + months, anchor)
}

export const weekStartContaining = (date: DateOnly, firstWeekday: number): DateOnly => {
	const offset = (weekdayOf(date) - firstWeekday + 7) % 7
	return addDays(date, -offset)
}

export const resolvePeriod = (
	kind: PeriodKind,
	anchor: DateOnly,
	settings: PeriodSettings = DEFAULT_PERIOD_SETTINGS,
	customEnd?: DateOnly,
): Period => {
	const { firstWeekday, firstDayOfMonth } = normalizeSettings(settings)
	const date = toUtc(anchor)
	switch (kind) {
		case "day":
			return { kind, start: anchor, end: addDays(anchor, 1) }
		case "week": {
			const start = weekStartContaining(anchor, firstWeekday)
			return { kind, start, end: addDays(start, 7) }
		}
		case "month": {
			const start = monthStartContaining(anchor, firstDayOfMonth)
			return { kind, start, end: monthPeriodStartAfter(start, 1, firstDayOfMonth) }
		}
		case "quarter": {
			const month = Math.floor(date.getUTCMonth() / 3) * 3
			const start = makeDate(date.getUTCFullYear(), month, 1)
			return { kind, start, end: makeDate(date.getUTCFullYear(), month + 3, 1) }
		}
		case "year": {
			const start = makeDate(date.getUTCFullYear(), 0, 1)
			return { kind, start, end: makeDate(date.getUTCFullYear() + 1, 0, 1) }
		}
		case "custom": {
			const last = customEnd && customEnd >= anchor ? customEnd : anchor
			return { kind, start: anchor, end: addDays(last, 1) }
		}
	}
}

export const shiftPeriod = (
	period: Period,
	steps: number,
	settings: PeriodSettings = DEFAULT_PERIOD_SETTINGS,
): Period => {
	const { firstDayOfMonth } = normalizeSettings(settings)
	if (period.kind === "custom") {
		const length = daysBetween(period.start, period.end) * steps
		return { kind: "custom", start: addDays(period.start, length), end: addDays(period.end, length) }
	}
	if (period.kind === "month") {
		const start = monthPeriodStartAfter(period.start, steps, firstDayOfMonth)
		return { kind: "month", start, end: monthPeriodStartAfter(start, 1, firstDayOfMonth) }
	}
	return resolvePeriod(period.kind, shiftAnchor(period, steps), settings)
}

const shiftAnchor = (period: Period, steps: number): DateOnly => {
	const start = toUtc(period.start)
	switch (period.kind) {
		case "day":
			return addDays(period.start, steps)
		case "week":
			return addDays(period.start, 7 * steps)
		case "quarter":
			return makeDate(start.getUTCFullYear(), start.getUTCMonth() + 3 * steps, 1)
		case "year":
			return makeDate(start.getUTCFullYear() + steps, 0, 1)
		default:
			return period.start
	}
}

export const periodContains = (period: Period, date: DateOnly): boolean =>
	date >= period.start && date < period.end

export const isCurrentPeriod = (period: Period, today: DateOnly): boolean => periodContains(period, today)

/** The calendar month a month period is named after. Periods starting on the 17th or later belong to the next month. */
export const monthPeriodNamedMonth = (start: DateOnly, startDay: number): DateOnly => {
	const value = toUtc(start)
	const offset = startDay >= 17 ? 1 : 0
	return makeDate(value.getUTCFullYear(), value.getUTCMonth() + offset, 1)
}

/**
 * Where each of a calendar year's twelve monthly bars starts. The first bar starts on
 * 1 January and the last runs to 31 December, so the year adds up to its own days.
 */
export const yearMonthBarStarts = (year: number, startDay: number): DateOnly[] =>
	Array.from({ length: 12 }, (_, index) => {
		if (index === 0) return makeDate(year, 0, 1)
		return monthPeriodStart(year, startDay >= 17 ? index - 1 : index, startDay)
	})

const dayLabel = (date: DateOnly): string => String(toUtc(date).getUTCDate())

const shortDate = (date: DateOnly): string => {
	const value = toUtc(date)
	return `${value.getUTCDate()} ${MONTHS[value.getUTCMonth()]}`
}

const rangeLabel = (start: DateOnly, endExclusive: DateOnly): string => {
	const last = addDays(endExclusive, -1)
	if (last === start) return shortDate(start)
	return `${shortDate(start)} – ${shortDate(last)}`
}

export const periodTitle = (period: Period, settings: PeriodSettings = DEFAULT_PERIOD_SETTINGS): string => {
	const start = toUtc(period.start)
	const last = toUtc(addDays(period.end, -1))
	switch (period.kind) {
		case "day":
			return `${WEEKDAYS[start.getUTCDay()]}, ${shortDate(period.start)} ${start.getUTCFullYear()}`
		case "week":
		case "custom":
			return rangeLabel(period.start, period.end)
		case "month": {
			if (start.getUTCDate() === 1 && period.end === makeDate(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)) {
				return `${MONTHS_LONG[start.getUTCMonth()]} ${start.getUTCFullYear()}`
			}
			const named = toUtc(monthPeriodNamedMonth(period.start, normalizeSettings(settings).firstDayOfMonth))
			return `${rangeLabel(period.start, period.end)} ${named.getUTCFullYear()}`
		}
		case "quarter":
			return `${MONTHS[start.getUTCMonth()]} – ${MONTHS[last.getUTCMonth()]} ${last.getUTCFullYear()}`
		case "year":
			return String(start.getUTCFullYear())
	}
}

const dailyBuckets = (start: DateOnly, end: DateOnly, label: (date: DateOnly, index: number) => string): Bucket[] => {
	const buckets: Bucket[] = []
	let cursor = start
	let index = 0
	while (cursor < end) {
		const next = addDays(cursor, 1)
		buckets.push({ start: cursor, end: next < end ? next : end, label: label(cursor, index), unit: "day" })
		cursor = next
		index += 1
	}
	return buckets
}

const groupBuckets = (start: DateOnly, end: DateOnly, size: number, unit: BucketUnit): Bucket[] => {
	const buckets: Bucket[] = []
	let cursor = start
	while (cursor < end) {
		const candidate = addDays(cursor, size)
		const next = candidate < end ? candidate : end
		const last = addDays(next, -1)
		const label =
			last === cursor ? dayLabel(cursor) : `${dayLabel(cursor)}–${dayLabel(last)}`
		buckets.push({ start: cursor, end: next, label, unit })
		cursor = next
	}
	return buckets
}

const monthlyBuckets = (start: DateOnly, end: DateOnly): Bucket[] => {
	const buckets: Bucket[] = []
	let cursor = start
	while (cursor < end) {
		const value = toUtc(cursor)
		const nextMonth = makeDate(value.getUTCFullYear(), value.getUTCMonth() + 1, 1)
		const aligned = value.getUTCDate() === 1 ? nextMonth : makeDate(value.getUTCFullYear(), value.getUTCMonth() + 1, value.getUTCDate())
		const next = aligned < end && aligned > cursor ? aligned : end
		buckets.push({ start: cursor, end: next, label: MONTHS[value.getUTCMonth()] ?? "", unit: "month" })
		cursor = next
	}
	return buckets
}

const yearlyBuckets = (start: DateOnly, end: DateOnly): Bucket[] => {
	const buckets: Bucket[] = []
	let cursor = start
	while (cursor < end) {
		const year = toUtc(cursor).getUTCFullYear()
		const nextYear = makeDate(year + 1, 0, 1)
		const next = nextYear < end && nextYear > cursor ? nextYear : end
		buckets.push({ start: cursor, end: next, label: String(year), unit: "year" })
		cursor = next
	}
	return buckets
}

/**
 * Chart bars for a period, following Dime's rules.
 * Week: one bar per day. Month: one bar per seven days. Quarter: weekly bars.
 * Year: one bar per month period. Custom ranges choose day, week, month or year
 * bars from their length.
 */
export const bucketsFor = (period: Period, settings: PeriodSettings = DEFAULT_PERIOD_SETTINGS): Bucket[] => {
	const { firstDayOfMonth } = normalizeSettings(settings)
	switch (period.kind) {
		case "day":
			return dailyBuckets(period.start, period.end, () => period.start)
		case "week":
			return dailyBuckets(period.start, period.end, (date) => WEEKDAYS[weekdayOf(date)] ?? "")
		case "month":
			return groupBuckets(period.start, period.end, 7, "week")
		case "quarter": {
			const grouped = groupBuckets(period.start, period.end, 7, "week")
			// A quarter has 90 to 92 days. A leftover day or two joins the last full week so the quarter keeps 13 bars.
			const last = grouped.at(-1)
			const buckets =
				grouped.length > 13 && last && daysBetween(last.start, last.end) < 7
					? [...grouped.slice(0, -2), { ...(grouped[grouped.length - 2] as Bucket), end: last.end }]
					: grouped
			const labelled = buckets.map((bucket, index) => {
				const start = toUtc(bucket.start)
				const firstOfMonth =
					start.getUTCDate() === 1
						? bucket.start
						: (() => {
								const next = makeDate(start.getUTCFullYear(), start.getUTCMonth() + 1, 1)
								return next < bucket.end ? next : null
							})()
				if (firstOfMonth) return { ...bucket, label: MONTHS[toUtc(firstOfMonth).getUTCMonth()] ?? "" }
				if (index === 0) return { ...bucket, label: MONTHS[start.getUTCMonth()] ?? "" }
				return { ...bucket, label: "" }
			})
			// Avoid naming the same month twice when the first bar leads into the next month.
			return labelled.map((bucket, index) =>
				index === 0 && labelled[1]?.label === bucket.label ? { ...bucket, label: "" } : bucket,
			)
		}
		case "year": {
			const year = toUtc(period.start).getUTCFullYear()
			const starts = yearMonthBarStarts(year, firstDayOfMonth)
			return starts.map((start, index) => ({
				start,
				end: index + 1 < starts.length ? (starts[index + 1] ?? period.end) : period.end,
				label: MONTHS[index] ?? "",
				unit: "month" as const,
			}))
		}
		case "custom": {
			const length = daysBetween(period.start, period.end)
			if (length <= 31) {
				const every = length <= 10 ? 1 : 7
				return dailyBuckets(period.start, period.end, (date, index) => (index % every === 0 ? dayLabel(date) : ""))
			}
			if (length <= 26 * 7) return groupBuckets(period.start, period.end, 7, "week")
			if (length <= 2 * 366) return monthlyBuckets(period.start, period.end)
			return yearlyBuckets(period.start, period.end)
		}
	}
}

/** Start of the day after `date`, as an ISO timestamp at UTC midnight. */
export const startOfDayIso = (date: DateOnly): string => `${date}T00:00:00.000Z`
