export type ImportType = "income" | "expense"

/** One transaction in the Dime CSV shape: Date, Note, Amount, Category, Type. */
export interface ImportRow {
	/** ISO 8601 UTC timestamp. */
	readonly date: string
	readonly note: string
	/** Always positive; the sign lives in `type`. */
	readonly amount: number
	readonly category: string
	readonly type: ImportType
}

export type Frequency = "daily" | "weekly" | "monthly" | "quarterly" | "yearly"

export interface DetectedSubscription {
	readonly name: string
	readonly amount: number
	readonly frequency: Frequency
	readonly rowIndexes: ReadonlyArray<number>
}

export type ImportFailure = { readonly ok: false; readonly error: string }
