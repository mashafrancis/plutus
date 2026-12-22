/**
 * Pure Insights calculations, following Dime's analytics rules.
 *
 * Every function takes plain rows so it can be tested without a database.
 * Dates are calendar days (`YYYY-MM-DD`) in the viewer's local time.
 */
import {
	addDays,
	bucketsFor,
	daysBetween,
	isCurrentPeriod,
	periodTitle,
	resolvePeriod,
	shiftPeriod,
	startOfDayIso,
	type Bucket,
	type DateOnly,
	type Period,
	type PeriodKind,
	type PeriodSettings,
} from "@plutus/db/period"

export type TxType = "expense" | "income" | "transfer"
export type InsightsView = "expense" | "income" | "transfer"

export interface InsightTransaction {
	readonly id: string
	readonly accountId: string
	readonly toAccountId: string | null
	readonly categoryId: string
	readonly categoryName: string
	readonly categoryIcon: string
	readonly categoryColor: string
	readonly accountName: string
	readonly toAccountName: string | null
	readonly toAccountType: string | null
	readonly type: TxType
	/** Amount in the base currency. */
	readonly amount: number
	readonly description: string
	readonly date: DateOnly
	readonly subscriptionId: string | null
}

export interface InsightAccount {
	readonly id: string
	readonly name: string
	readonly type: string
	readonly balance: number
	readonly archived: boolean
}

export interface InsightSubscription {
	readonly id: string
	readonly name: string
	readonly accountId: string
	readonly categoryId: string
	readonly amount: number
	readonly frequency: "daily" | "weekly" | "monthly" | "quarterly" | "yearly" | "once"
	readonly intervalCount: number
	readonly nextRenewalDate: DateOnly
	readonly status: string
}

export interface InsightGoal {
	readonly id: string
	readonly name: string
	readonly kind: "savings" | "debt"
	readonly targetAmount: number
	readonly currentAmount: number
	readonly targetDate: DateOnly | null
	readonly createdAt: DateOnly
	readonly monthlyAmount: number | null
	readonly interestRate: number | null
	readonly paused: boolean
	readonly completed: boolean
}

export interface InsightsInput {
	readonly kind: PeriodKind
	readonly anchor: DateOnly
	readonly customEnd?: DateOnly
	readonly today: DateOnly
	readonly settings: PeriodSettings
	readonly accountId: string | null
	readonly view: InsightsView
	readonly transactions: ReadonlyArray<InsightTransaction>
	readonly accounts: ReadonlyArray<InsightAccount>
	readonly subscriptions: ReadonlyArray<InsightSubscription>
	readonly goals: ReadonlyArray<InsightGoal>
	readonly investmentsValue: number
	readonly currency: string
}

const round = (value: number): number => Math.round(value * 100) / 100

const inRange = (date: DateOnly, start: DateOnly, end: DateOnly): boolean => date >= start && date < end

/** Whether a transaction belongs to the selected account scope. */
export const inAccountScope = (tx: InsightTransaction, accountId: string | null): boolean =>
	!accountId || tx.accountId === accountId || (tx.type === "transfer" && tx.toAccountId === accountId)

const amountForView = (tx: InsightTransaction, view: InsightsView, accountId: string | null): number => {
	if (view === "transfer") {
		if (tx.type !== "transfer") return 0
		if (accountId && tx.toAccountId === accountId && tx.accountId !== accountId) return tx.amount
		return tx.amount
	}
	return tx.type === view ? tx.amount : 0
}

const totalsOf = (rows: ReadonlyArray<InsightTransaction>, accountId: string | null) => {
	let spent = 0
	let income = 0
	let transfers = 0
	let transfersIn = 0
	let transfersOut = 0
	for (const tx of rows) {
		if (tx.type === "expense") spent += tx.amount
		else if (tx.type === "income") income += tx.amount
		else {
			transfers += tx.amount
			if (accountId && tx.toAccountId === accountId && tx.accountId !== accountId) transfersIn += tx.amount
			else transfersOut += tx.amount
		}
	}
	return {
		spent: round(spent),
		income: round(income),
		transfers: round(transfers),
		transfersIn: round(transfersIn),
		transfersOut: round(transfersOut),
		net: round(income - spent),
	}
}

export const percentChange = (current: number, previous: number): number | null => {
	if (previous === 0) return current === 0 ? 0 : null
	return Math.round(((current - previous) / Math.abs(previous)) * 100)
}

const monthlyEquivalent = (sub: InsightSubscription): number => {
	const every = Math.max(1, sub.intervalCount)
	switch (sub.frequency) {
		case "daily":
			return (sub.amount * 30.4375) / every
		case "weekly":
			return (sub.amount * 4.348) / every
		case "monthly":
			return sub.amount / every
		case "quarterly":
			return sub.amount / (3 * every)
		case "yearly":
			return sub.amount / (12 * every)
		case "once":
			return 0
	}
}

const advance = (date: DateOnly, sub: InsightSubscription): DateOnly => {
	const every = Math.max(1, sub.intervalCount)
	const value = new Date(`${date}T00:00:00Z`)
	switch (sub.frequency) {
		case "daily":
			return addDays(date, every)
		case "weekly":
			return addDays(date, 7 * every)
		case "monthly":
			value.setUTCMonth(value.getUTCMonth() + every)
			return value.toISOString().slice(0, 10)
		case "quarterly":
			value.setUTCMonth(value.getUTCMonth() + 3 * every)
			return value.toISOString().slice(0, 10)
		case "yearly":
			value.setUTCFullYear(value.getUTCFullYear() + every)
			return value.toISOString().slice(0, 10)
		case "once":
			return addDays(date, 100_000)
	}
}

/** Scheduled recurring charges that fall after today and before the period ends. */
export const scheduledRecurring = (
	subscriptions: ReadonlyArray<InsightSubscription>,
	today: DateOnly,
	end: DateOnly,
	accountId: string | null,
): number => {
	let total = 0
	for (const sub of subscriptions) {
		if (sub.status !== "active") continue
		if (accountId && sub.accountId !== accountId) continue
		let next = sub.nextRenewalDate
		let guard = 0
		if (sub.frequency === "once") {
			if (next > today && next < end) total += sub.amount
			continue
		}
		while (next <= today && guard < 1000) {
			next = advance(next, sub)
			guard += 1
		}
		while (next < end && guard < 2000) {
			total += sub.amount
			next = advance(next, sub)
			guard += 1
		}
	}
	return total
}

/**
 * Spending forecast for the current period: spending so far, plus the daily
 * rate of discretionary spending over the days left, plus scheduled recurring charges.
 */
export const forecastSpending = (options: {
	readonly period: Period
	readonly today: DateOnly
	readonly expenses: ReadonlyArray<InsightTransaction>
	readonly firstDay: DateOnly | null
	readonly subscriptions: ReadonlyArray<InsightSubscription>
	readonly accountId: string | null
}): number | null => {
	const { period, today, expenses } = options
	if (period.kind === "custom" || period.kind === "day") return null
	if (!isCurrentPeriod(period, today)) return null
	if (expenses.length < 3) return null
	const trackedStart = options.firstDay && options.firstDay > period.start ? options.firstDay : period.start
	const elapsed = daysBetween(trackedStart, today) + 1
	if (elapsed <= 2) return null
	const remaining = Math.max(0, daysBetween(addDays(today, 1), period.end))
	const spent = expenses.reduce((sum, tx) => sum + tx.amount, 0)
	const discretionary = expenses.filter((tx) => !tx.subscriptionId).reduce((sum, tx) => sum + tx.amount, 0)
	const scheduled = scheduledRecurring(options.subscriptions, today, period.end, options.accountId)
	return round(spent + (discretionary / elapsed) * remaining + scheduled)
}

const bucketValues = (
	buckets: ReadonlyArray<Bucket>,
	rows: ReadonlyArray<InsightTransaction>,
	value: (tx: InsightTransaction) => number,
) =>
	buckets.map((bucket) => ({
		start: bucket.start,
		end: bucket.end,
		label: bucket.label,
		unit: bucket.unit,
		value: round(
			rows.reduce((sum, tx) => (inRange(tx.date, bucket.start, bucket.end) ? sum + value(tx) : sum), 0),
		),
	}))

/** Signed effect of a transaction on the balance of the accounts in scope. */
const balanceEffect = (tx: InsightTransaction, accountId: string | null): number => {
	if (tx.type === "income") return !accountId || tx.accountId === accountId ? tx.amount : 0
	if (tx.type === "expense") return !accountId || tx.accountId === accountId ? -tx.amount : 0
	if (!accountId) return 0
	let effect = 0
	if (tx.accountId === accountId) effect -= tx.amount
	if (tx.toAccountId === accountId) effect += tx.amount
	return effect
}

/** Balance at the end of each day, worked back from the current balance. */
const balanceSeries = (
	start: DateOnly,
	end: DateOnly,
	today: DateOnly,
	transactions: ReadonlyArray<InsightTransaction>,
	currentBalance: number,
	accountId: string | null,
): number[] => {
	const last = end <= addDays(today, 1) ? end : addDays(today, 1)
	const after = new Map<DateOnly, number>()
	for (const tx of transactions) {
		if (tx.date >= last) after.set(tx.date, (after.get(tx.date) ?? 0) + balanceEffect(tx, accountId))
	}
	let laterEffect = [...after.values()].reduce((sum, value) => sum + value, 0)
	const byDay = new Map<DateOnly, number>()
	for (const tx of transactions) {
		if (tx.date >= start && tx.date < last) byDay.set(tx.date, (byDay.get(tx.date) ?? 0) + balanceEffect(tx, accountId))
	}
	const series: number[] = []
	// Walk backwards from the end so each point is the balance after that day.
	const days: DateOnly[] = []
	for (let day = start; day < last; day = addDays(day, 1)) days.push(day)
	let balance = currentBalance - laterEffect
	for (let index = days.length - 1; index >= 0; index -= 1) {
		series[index] = round(balance)
		balance -= byDay.get(days[index] as DateOnly) ?? 0
	}
	series.unshift(round(balance))
	laterEffect = 0
	return series
}

export type PaceStatus =
	| "On track"
	| "Behind"
	| "Not started"
	| "Paused"
	| "Overdue"
	| "Reached"
	| "Paid off"

export const goalPace = (
	goal: InsightGoal,
	today: DateOnly,
): {
	id: string
	name: string
	kind: "savings" | "debt"
	status: PaceStatus
	progress: number
	monthlyNeeded: number | null
	monthsDifference: number | null
	targetAmount: number
	currentAmount: number
} => {
	const remaining = Math.max(0, goal.targetAmount - goal.currentAmount)
	const progress = goal.targetAmount > 0 ? Math.min(100, (goal.currentAmount / goal.targetAmount) * 100) : 0
	const done = goal.completed || remaining <= 0
	const base = {
		id: goal.id,
		name: goal.name,
		kind: goal.kind,
		progress: round(progress),
		targetAmount: goal.targetAmount,
		currentAmount: goal.currentAmount,
	}
	if (done) {
		return { ...base, status: goal.kind === "debt" ? "Paid off" : "Reached", monthlyNeeded: 0, monthsDifference: null }
	}
	if (goal.paused) return { ...base, status: "Paused", monthlyNeeded: goal.monthlyAmount, monthsDifference: null }
	if (goal.currentAmount <= 0 && !goal.monthlyAmount) {
		return { ...base, status: "Not started", monthlyNeeded: null, monthsDifference: null }
	}
	if (goal.targetDate && goal.targetDate < today) {
		return { ...base, status: "Overdue", monthlyNeeded: remaining, monthsDifference: null }
	}

	const elapsedDays = Math.max(1, daysBetween(goal.createdAt, today))
	const monthlyRate = goal.monthlyAmount ?? (goal.currentAmount / elapsedDays) * 30.4375
	if (!goal.targetDate) {
		return {
			...base,
			status: goal.currentAmount > 0 || (goal.monthlyAmount ?? 0) > 0 ? "On track" : "Not started",
			monthlyNeeded: goal.monthlyAmount,
			monthsDifference: null,
		}
	}
	const monthsLeft = Math.max(1 / 30, daysBetween(today, goal.targetDate) / 30.4375)
	const monthlyNeeded = remaining / monthsLeft
	if (monthlyRate <= 0) {
		return { ...base, status: "Not started", monthlyNeeded: round(monthlyNeeded), monthsDifference: null }
	}
	const monthsToFinish = remaining / monthlyRate
	const monthsDifference = Math.round(monthsLeft - monthsToFinish)
	return {
		...base,
		status: monthlyRate + 1e-9 >= monthlyNeeded ? "On track" : "Behind",
		monthlyNeeded: round(monthlyNeeded),
		monthsDifference,
	}
}

const groupSum = <T>(
	rows: ReadonlyArray<T>,
	key: (row: T) => string,
	value: (row: T) => number,
): Map<string, { total: number; count: number; sample: T }> => {
	const map = new Map<string, { total: number; count: number; sample: T }>()
	for (const row of rows) {
		const id = key(row)
		const entry = map.get(id)
		if (entry) {
			entry.total += value(row)
			entry.count += 1
		} else {
			map.set(id, { total: value(row), count: 1, sample: row })
		}
	}
	return map
}

export const buildInsights = (input: InsightsInput) => {
	const period = resolvePeriod(input.kind, input.anchor, input.settings, input.customEnd)
	const previous = shiftPeriod(period, -1, input.settings)
	const scoped = input.transactions.filter((tx) => inAccountScope(tx, input.accountId))
	const current = isCurrentPeriod(period, input.today)

	// Future-dated entries are upcoming, so they stay out of totals until their day.
	const visibleEnd = (end: DateOnly) => (end <= addDays(input.today, 1) ? end : addDays(input.today, 1))
	const periodRows = scoped.filter((tx) => inRange(tx.date, period.start, visibleEnd(period.end)))

	// A period in progress compares with the same number of days of the previous period.
	const elapsedDays = current ? daysBetween(period.start, input.today) + 1 : daysBetween(period.start, period.end)
	const previousCompareEnd = current
		? (() => {
				const candidate = addDays(previous.start, elapsedDays)
				return candidate < previous.end ? candidate : previous.end
			})()
		: previous.end
	const previousRows = scoped.filter((tx) => inRange(tx.date, previous.start, previousCompareEnd))
	const previousFullRows = scoped.filter((tx) => inRange(tx.date, previous.start, visibleEnd(previous.end)))

	const totals = totalsOf(periodRows, input.accountId)
	const previousTotals = totalsOf(previousRows, input.accountId)

	const viewRows = periodRows.filter((tx) => amountForView(tx, input.view, input.accountId) > 0)
	const buckets = bucketValues(bucketsFor(period, input.settings), viewRows, (tx) =>
		amountForView(tx, input.view, input.accountId),
	)

	const viewTotal = viewRows.reduce((sum, tx) => sum + amountForView(tx, input.view, input.accountId), 0)
	const firstDay = scoped.reduce<DateOnly | null>(
		(first, tx) => (first === null || tx.date < first ? tx.date : first),
		null,
	)
	const spanStart = firstDay && firstDay > period.start && firstDay < period.end ? firstDay : period.start
	const spanEnd = visibleEnd(period.end)
	const unit = buckets[0]?.unit ?? "day"
	const elapsedUnits =
		unit === "month"
			? Math.max(1, buckets.filter((bucket) => bucket.start <= input.today).length)
			: unit === "year"
				? Math.max(1, buckets.filter((bucket) => bucket.start <= input.today).length)
				: Math.max(1, daysBetween(spanStart, spanEnd) )
	const averagePerUnit = viewTotal / elapsedUnits
	const averagePerBar = unit === "week" ? averagePerUnit * 7 : averagePerUnit

	const forecast =
		input.view === "expense"
			? forecastSpending({
					period,
					today: input.today,
					expenses: periodRows.filter((tx) => tx.type === "expense"),
					firstDay,
					subscriptions: input.subscriptions,
					accountId: input.accountId,
				})
			: null

	const categoryView: TxType = input.view === "income" ? "income" : "expense"
	const categoryRows = periodRows.filter((tx) => tx.type === categoryView)
	const previousCategoryRows = previousRows.filter((tx) => tx.type === categoryView)
	const categoryTotal = categoryRows.reduce((sum, tx) => sum + tx.amount, 0)
	const previousByCategory = groupSum(previousCategoryRows, (tx) => tx.categoryId, (tx) => tx.amount)
	const periodBuckets = bucketsFor(period, input.settings)
	const categories = [...groupSum(categoryRows, (tx) => tx.categoryId, (tx) => tx.amount).entries()]
		.map(([categoryId, entry]) => {
			const previousAmount = previousByCategory.get(categoryId)?.total ?? 0
			return {
				categoryId,
				name: entry.sample.categoryName,
				icon: entry.sample.categoryIcon,
				color: entry.sample.categoryColor,
				amount: round(entry.total),
				percentage: categoryTotal > 0 ? round((entry.total / categoryTotal) * 100) : 0,
				count: entry.count,
				previousAmount: round(previousAmount),
				changePercent: percentChange(entry.total, previousAmount),
				buckets: bucketValues(periodBuckets, categoryRows.filter((tx) => tx.categoryId === categoryId), (tx) => tx.amount),
			}
		})
		.sort((a, b) => b.amount - a.amount)

	const accountRows = input.accountId ? [] : categoryRows
	const accountTotal = accountRows.reduce((sum, tx) => sum + tx.amount, 0)
	const byAccount = [...groupSum(accountRows, (tx) => tx.accountId, (tx) => tx.amount).entries()]
		.map(([accountId, entry]) => ({
			accountId,
			name: entry.sample.accountName,
			amount: round(entry.total),
			percentage: accountTotal > 0 ? round((entry.total / accountTotal) * 100) : 0,
			count: entry.count,
		}))
		.sort((a, b) => b.amount - a.amount)

	const largest = [...categoryRows]
		.sort((a, b) => b.amount - a.amount)
		.slice(0, 5)
		.map((tx) => ({
			id: tx.id,
			description: tx.description,
			amount: round(tx.amount),
			date: tx.date,
			categoryName: tx.categoryName,
			categoryIcon: tx.categoryIcon,
			accountName: tx.accountName,
		}))

	const recurringList = input.subscriptions
		.filter((sub) => sub.status === "active" && sub.frequency !== "once")
		.filter((sub) => !input.accountId || sub.accountId === input.accountId)
		.map((sub) => ({
			id: sub.id,
			name: sub.name,
			amount: round(sub.amount),
			frequency: sub.frequency,
			intervalCount: sub.intervalCount,
			monthly: round(monthlyEquivalent(sub)),
			yearly: round(monthlyEquivalent(sub) * 12),
			nextRenewalDate: sub.nextRenewalDate,
		}))
		.sort((a, b) => b.monthly - a.monthly)
	const recurringMonthly = recurringList.reduce((sum, sub) => sum + sub.monthly, 0)

	const transferRows = periodRows.filter((tx) => tx.type === "transfer")
	const transfers = {
		buckets: periodBuckets.map((bucket) => {
			const rows = transferRows.filter((tx) => inRange(tx.date, bucket.start, bucket.end))
			let incoming = 0
			let outgoing = 0
			for (const tx of rows) {
				if (input.accountId && tx.toAccountId === input.accountId && tx.accountId !== input.accountId) incoming += tx.amount
				else outgoing += tx.amount
			}
			return { start: bucket.start, end: bucket.end, label: bucket.label, incoming: round(incoming), outgoing: round(outgoing) }
		}),
		list: [...transferRows]
			.sort((a, b) => (a.date < b.date ? 1 : -1))
			.slice(0, 20)
			.map((tx) => ({
				id: tx.id,
				description: tx.description,
				amount: round(tx.amount),
				date: tx.date,
				from: tx.accountName,
				to: tx.toAccountName,
			})),
	}

	const scopedAccounts = input.accounts.filter(
		(account) => !account.archived && (!input.accountId || account.id === input.accountId),
	)
	const currentBalance =
		scopedAccounts.reduce((sum, account) => sum + (account.type === "credit" ? -Math.abs(account.balance) : account.balance), 0) +
		(input.accountId ? 0 : input.investmentsValue)
	const series = balanceSeries(period.start, period.end, input.today, input.transactions, currentBalance, input.accountId)
	const previousSeries = balanceSeries(
		previous.start,
		previous.end,
		input.today,
		input.transactions,
		currentBalance,
		input.accountId,
	)

	const setAside = periodRows
		.filter(
			(tx) =>
				tx.type === "transfer" &&
				(tx.toAccountType === "savings" || tx.toAccountType === "investment" || tx.toAccountType === "credit"),
		)
		.reduce((sum, tx) => sum + tx.amount, 0)
	const savingsRate = totals.income > 0 ? round(((totals.income - totals.spent) / totals.income) * 100) : null

	const viewAmount = input.view === "income" ? totals.income : input.view === "transfer" ? totals.transfers : totals.spent
	const previousViewAmount =
		input.view === "income"
			? previousTotals.income
			: input.view === "transfer"
				? previousTotals.transfers
				: previousTotals.spent

	return {
		currency: input.currency,
		period: {
			kind: period.kind,
			start: period.start,
			end: period.end,
			title: periodTitle(period, input.settings),
			isCurrent: current,
		},
		previousPeriod: {
			start: previous.start,
			end: previous.end,
			title: periodTitle(previous, input.settings),
		},
		view: input.view,
		accountId: input.accountId,
		totals,
		previousTotals,
		comparison: {
			compares: period.kind !== "custom",
			current: round(viewAmount),
			previous: round(previousViewAmount),
			percent: period.kind === "custom" ? null : percentChange(viewAmount, previousViewAmount),
			previousLabel: periodTitle(previous, input.settings),
		},
		buckets,
		average: round(averagePerBar),
		averageUnit: unit,
		forecast,
		categories,
		byAccount,
		largest,
		recurring: {
			items: recurringList,
			monthly: round(recurringMonthly),
			yearly: round(recurringMonthly * 12),
		},
		transfers,
		netWorth: {
			current: round(currentBalance),
			start: series[0] ?? 0,
			change: round((series.at(-1) ?? 0) - (series[0] ?? 0)),
			series,
			previousSeries,
		},
		savingsRate,
		setAside: {
			amount: round(setAside),
			percentOfIncome: totals.income > 0 ? round((setAside / totals.income) * 100) : null,
		},
		pace: input.goals.filter((goal) => !goal.completed).map((goal) => goalPace(goal, input.today)),
		previousFullTotals: totalsOf(previousFullRows, input.accountId),
		rangeStartIso: startOfDayIso(period.start),
	}
}

export type Insights = ReturnType<typeof buildInsights>

/** Income against spending for the last `count` periods of the given kind, oldest first. */
export const buildCashflow = (options: {
	readonly kind: PeriodKind
	readonly anchor: DateOnly
	readonly count: number
	readonly settings: PeriodSettings
	readonly transactions: ReadonlyArray<InsightTransaction>
	readonly accountId: string | null
	readonly today: DateOnly
}) => {
	let period = resolvePeriod(options.kind === "custom" ? "month" : options.kind, options.anchor, options.settings)
	const periods: Period[] = []
	for (let index = 0; index < options.count; index += 1) {
		periods.unshift(period)
		period = shiftPeriod(period, -1, options.settings)
	}
	const scoped = options.transactions.filter((tx) => inAccountScope(tx, options.accountId))
	return periods.map((item) => {
		const rows = scoped.filter((tx) => inRange(tx.date, item.start, item.end) && tx.date <= options.today)
		const totals = totalsOf(rows, options.accountId)
		return {
			start: item.start,
			end: item.end,
			label: periodTitle(item, options.settings),
			income: totals.income,
			spent: totals.spent,
			net: totals.net,
		}
	})
}
