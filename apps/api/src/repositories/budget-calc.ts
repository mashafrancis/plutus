/**
 * Budget period and status calculations, following Dime's budget rules.
 *
 * Periods are half-open calendar-day ranges. The reset anchor fixes where each
 * period begins: its weekday for weekly budgets, its day of the month for
 * monthly budgets, and its month and day for yearly budgets.
 */
import {
	addDays,
	daysBetween,
	daysInMonth,
	weekdayOf,
	type DateOnly,
} from "@plutus/db/period"

export type BudgetPeriodKind = "day" | "week" | "month" | "year"

export interface BudgetRange {
	readonly start: DateOnly
	/** Exclusive. */
	readonly end: DateOnly
}

export interface BudgetDefinition {
	readonly amount: number
	readonly period: BudgetPeriodKind
	readonly resetAnchor: DateOnly
	readonly rolloverEnabled: boolean
	readonly rolloverBalance: number
	readonly rolloverAnchor: DateOnly | null
}

export interface BudgetExpense {
	readonly date: DateOnly
	readonly amount: number
}

const round = (value: number): number => Math.round(value * 100) / 100

const parts = (date: DateOnly) => {
	const [year, month, day] = date.split("-").map(Number)
	return { year: year ?? 1970, month: month ?? 1, day: day ?? 1 }
}

const makeDate = (year: number, month: number, day: number): DateOnly => {
	const date = new Date(Date.UTC(year, month - 1, 1))
	const last = daysInMonth(date.getUTCFullYear(), date.getUTCMonth())
	return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), Math.min(day, last)))
		.toISOString()
		.slice(0, 10)
}

const anchorDayOfMonth = (anchor: DateOnly): { day: number; lastDay: boolean } => {
	const { year, month, day } = parts(anchor)
	return { day, lastDay: day === daysInMonth(year, month - 1) && day >= 28 }
}

const monthStart = (year: number, month: number, anchor: DateOnly): DateOnly => {
	const { day, lastDay } = anchorDayOfMonth(anchor)
	const first = new Date(Date.UTC(year, month - 1, 1))
	const last = daysInMonth(first.getUTCFullYear(), first.getUTCMonth())
	return makeDate(first.getUTCFullYear(), first.getUTCMonth() + 1, lastDay ? last : Math.min(day, last))
}

/** The period of `kind` that contains `date`, aligned to `resetAnchor`. */
export const budgetPeriodContaining = (
	kind: BudgetPeriodKind,
	date: DateOnly,
	resetAnchor: DateOnly,
): BudgetRange => {
	switch (kind) {
		case "day":
			return { start: date, end: addDays(date, 1) }
		case "week": {
			const offset = (weekdayOf(date) - weekdayOf(resetAnchor) + 7) % 7
			const start = addDays(date, -offset)
			return { start, end: addDays(start, 7) }
		}
		case "month": {
			const { year, month } = parts(date)
			let start = monthStart(year, month, resetAnchor)
			if (start > date) start = monthStart(year, month - 1, resetAnchor)
			const next = parts(start)
			return { start, end: monthStart(next.year, next.month + 1, resetAnchor) }
		}
		case "year": {
			const anchor = parts(resetAnchor)
			const { year } = parts(date)
			const startFor = (y: number) => {
				const last = daysInMonth(y, anchor.month - 1)
				const anchorLast = anchor.day === daysInMonth(anchor.year, anchor.month - 1) && anchor.day >= 28
				return makeDate(y, anchor.month, anchorLast ? last : anchor.day)
			}
			let start = startFor(year)
			if (start > date) start = startFor(year - 1)
			return { start, end: startFor(parts(start).year + 1) }
		}
	}
}

export const shiftBudgetPeriod = (
	kind: BudgetPeriodKind,
	range: BudgetRange,
	steps: number,
	resetAnchor: DateOnly,
): BudgetRange => {
	if (steps === 0) return range
	if (kind === "day") {
		const start = addDays(range.start, steps)
		return { start, end: addDays(start, 1) }
	}
	if (kind === "week") {
		const start = addDays(range.start, steps * 7)
		return { start, end: addDays(start, 7) }
	}
	const { year, month } = parts(range.start)
	if (kind === "month") {
		const start = monthStart(year, month + steps, resetAnchor)
		const next = parts(start)
		return { start, end: monthStart(next.year, next.month + 1, resetAnchor) }
	}
	return budgetPeriodContaining("year", makeDate(year + steps, month, parts(range.start).day), resetAnchor)
}

/** Whole periods from the rollover anchor to a period start, or null before the anchor. */
export const periodsSince = (
	kind: BudgetPeriodKind,
	anchor: DateOnly,
	start: DateOnly,
	resetAnchor: DateOnly,
): number | null => {
	if (start < anchor) return null
	let count = 0
	let range = budgetPeriodContaining(kind, anchor, resetAnchor)
	if (range.start !== anchor) {
		// Anchors are period starts. Align one that is not.
		anchor = range.start
		if (start < anchor) return null
	}
	while (range.start < start && count < 100_000) {
		range = shiftBudgetPeriod(kind, range, 1, resetAnchor)
		count += 1
	}
	return count
}

/** What carries into the period starting at `start`: balance + periods × amount − spent since the anchor. */
export const carryIn = (
	budget: BudgetDefinition,
	start: DateOnly,
	expenses: ReadonlyArray<BudgetExpense>,
): number | null => {
	if (!budget.rolloverEnabled || !budget.rolloverAnchor) return null
	const periods = periodsSince(budget.period, budget.rolloverAnchor, start, budget.resetAnchor)
	if (periods === null || periods === 0) return periods === 0 ? round(budget.rolloverBalance) : null
	const anchor = budget.rolloverAnchor
	const spent = expenses
		.filter((expense) => expense.date >= anchor && expense.date < start)
		.reduce((sum, expense) => sum + expense.amount, 0)
	return round(budget.rolloverBalance + periods * budget.amount - spent)
}

const sumBetween = (expenses: ReadonlyArray<BudgetExpense>, start: DateOnly, end: DateOnly): number =>
	expenses
		.filter((expense) => expense.date >= start && expense.date < end)
		.reduce((sum, expense) => sum + expense.amount, 0)

export type BudgetStatusName = "onTrack" | "abovePace" | "nearLimit" | "over" | "ended" | "fresh"

export interface BudgetStatus {
	readonly periodStart: DateOnly
	readonly periodEnd: DateOnly
	/** The budget plus anything rolled over. */
	readonly limit: number
	readonly baseAmount: number
	readonly carryIn: number | null
	readonly spent: number
	readonly remaining: number
	readonly share: number
	/** Fraction of the period that has passed, the position of the pace tick. */
	readonly elapsed: number
	readonly daysLeft: number
	readonly dailyAllowance: number
	readonly forecast: number
	readonly status: BudgetStatusName
	readonly daily: ReadonlyArray<{ date: DateOnly; spent: number; cumulative: number }>
	readonly history: ReadonlyArray<{
		start: DateOnly
		end: DateOnly
		limit: number
		spent: number
		over: boolean
	}>
}

export const budgetStatus = (
	budget: BudgetDefinition,
	expenses: ReadonlyArray<BudgetExpense>,
	today: DateOnly,
	anchorDate: DateOnly = today,
	historyCount = 6,
): BudgetStatus => {
	const range = budgetPeriodContaining(budget.period, anchorDate, budget.resetAnchor)
	const current = today >= range.start && today < range.end
	const length = Math.max(1, daysBetween(range.start, range.end))
	const elapsedDays = current ? daysBetween(range.start, today) + 1 : today >= range.end ? length : 0
	const elapsed = Math.min(1, Math.max(0, elapsedDays / length))
	const visibleEnd = current ? addDays(today, 1) : range.end
	const spent = round(sumBetween(expenses, range.start, visibleEnd < range.end ? visibleEnd : range.end))
	const carry = carryIn(budget, range.start, expenses.filter((expense) => expense.date <= today))
	const limit = round(budget.amount + (carry ?? 0))
	const remaining = round(limit - spent)
	const share = limit > 0 ? Math.min(spent / limit, 1) : spent > 0 || limit < 0 ? 1 : 0
	const daysLeft = current ? Math.max(1, daysBetween(today, range.end)) : 1
	const forecast =
		current && spent > 0 && elapsed > 0.02 ? round(spent / elapsed) : spent

	let status: BudgetStatusName
	if (!current) status = "ended"
	else if (spent > limit) status = "over"
	else if (spent <= 0) status = "fresh"
	else if (share >= 0.8 && (budget.period === "day" || share > elapsed)) status = "nearLimit"
	else if (share > elapsed && forecast > limit) status = "abovePace"
	else status = "onTrack"

	const daily: { date: DateOnly; spent: number; cumulative: number }[] = []
	if (budget.period !== "day") {
		let cumulative = 0
		const last = current ? today : addDays(range.end, -1)
		for (let day = range.start; day <= last && daily.length < 400; day = addDays(day, 1)) {
			const value = sumBetween(expenses, day, addDays(day, 1))
			cumulative += value
			daily.push({ date: day, spent: round(value), cumulative: round(cumulative) })
		}
	}

	const history: BudgetStatus["history"][number][] = []
	let previous = shiftBudgetPeriod(budget.period, range, -1, budget.resetAnchor)
	for (let index = 0; index < historyCount; index += 1) {
		if (previous.end <= addDays(budget.resetAnchor, -3660)) break
		const previousCarry = carryIn(budget, previous.start, expenses)
		const previousLimit = round(budget.amount + (previousCarry ?? 0))
		const previousSpent = round(sumBetween(expenses, previous.start, previous.end))
		history.push({
			start: previous.start,
			end: previous.end,
			limit: previousLimit,
			spent: previousSpent,
			over: previousSpent > previousLimit,
		})
		if (previous.start <= budget.resetAnchor && index >= 0 && previous.start < budget.resetAnchor) {
			// Keep going only while periods can contain spending; stop after the creation period.
		}
		previous = shiftBudgetPeriod(budget.period, previous, -1, budget.resetAnchor)
	}

	return {
		periodStart: range.start,
		periodEnd: range.end,
		limit,
		baseAmount: round(budget.amount),
		carryIn: carry,
		spent,
		remaining,
		share: round(share * 1000) / 1000,
		elapsed: round(elapsed * 1000) / 1000,
		daysLeft,
		dailyAllowance: round(Math.max(0, remaining) / daysLeft),
		forecast,
		status,
		daily,
		history,
	}
}

export type RolloverChange = "unchanged" | "start" | "stop" | "reset" | "lockIn"

export const rolloverChange = (options: {
	readonly wasEnabled: boolean
	readonly isEnabled: boolean
	readonly isNew: boolean
	readonly typeChanged: boolean
	readonly categoryChanged: boolean
	readonly amountChanged: boolean
	readonly startChanged: boolean
}): RolloverChange => {
	if (!options.isEnabled) return options.wasEnabled ? "stop" : "unchanged"
	if (options.isNew || !options.wasEnabled) return "start"
	if (options.typeChanged || options.categoryChanged) return "reset"
	if (options.amountChanged || options.startChanged) return "lockIn"
	return "unchanged"
}
