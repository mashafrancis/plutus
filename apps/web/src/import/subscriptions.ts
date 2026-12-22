import type { DetectedSubscription, Frequency, ImportRow } from "./types"

const DAY_MS = 24 * 60 * 60 * 1000

export const FREQUENCY_OPTIONS: ReadonlyArray<{ value: Frequency; label: string }> = [
	{ value: "daily", label: "Daily" },
	{ value: "weekly", label: "Weekly" },
	{ value: "monthly", label: "Monthly" },
	{ value: "quarterly", label: "Quarterly" },
	{ value: "yearly", label: "Yearly" },
]

export const isFrequency = (value: string): value is Frequency =>
	FREQUENCY_OPTIONS.some((option) => option.value === value)

const frequencyForGap = (days: number): Frequency => {
	if (days <= 2) return "daily"
	if (days <= 10) return "weekly"
	if (days <= 45) return "monthly"
	if (days <= 120) return "quarterly"
	return "yearly"
}

const median = (values: ReadonlyArray<number>): number => {
	const sorted = [...values].sort((a, b) => a - b)
	const middle = Math.floor(sorted.length / 2)
	if (sorted.length % 2 === 1) return sorted[middle] ?? 0
	return ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
}

/** Next renewal after a charge, one period later. */
export const addPeriod = (iso: string, frequency: Frequency): string => {
	const date = new Date(iso)
	switch (frequency) {
		case "daily":
			date.setUTCDate(date.getUTCDate() + 1)
			break
		case "weekly":
			date.setUTCDate(date.getUTCDate() + 7)
			break
		case "monthly":
			date.setUTCMonth(date.getUTCMonth() + 1)
			break
		case "quarterly":
			date.setUTCMonth(date.getUTCMonth() + 3)
			break
		case "yearly":
			date.setUTCFullYear(date.getUTCFullYear() + 1)
			break
	}
	return date.toISOString()
}

/**
 * Groups expense rows in the Subscriptions category by note. The frequency
 * comes from the median gap between charges. A single charge is monthly.
 */
export const detectSubscriptions = (rows: ReadonlyArray<ImportRow>): DetectedSubscription[] => {
	const groups = new Map<string, { name: string; indexes: number[] }>()
	rows.forEach((row, index) => {
		if (row.type !== "expense" || row.category.trim().toLowerCase() !== "subscriptions") return
		const name = row.note.trim()
		const key = name.toLowerCase()
		const group = groups.get(key) ?? { name, indexes: [] }
		group.indexes.push(index)
		groups.set(key, group)
	})

	return [...groups.values()].map(({ name, indexes }) => {
		const charges = indexes
			.map((index) => ({ index, row: rows[index] }))
			.filter((charge): charge is { index: number; row: ImportRow } => charge.row !== undefined)
			.sort((a, b) => Date.parse(a.row.date) - Date.parse(b.row.date))
		const gaps: number[] = []
		for (let i = 1; i < charges.length; i++) {
			const previous = charges[i - 1]
			const current = charges[i]
			if (previous && current) gaps.push((Date.parse(current.row.date) - Date.parse(previous.row.date)) / DAY_MS)
		}
		const latest = charges.at(-1)
		return {
			name,
			amount: latest?.row.amount ?? 0,
			frequency: gaps.length > 0 ? frequencyForGap(median(gaps)) : "monthly",
			rowIndexes: charges.map((charge) => charge.index),
		}
	})
}
