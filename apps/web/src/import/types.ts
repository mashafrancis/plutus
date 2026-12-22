/**
 * `deposit` and `withdrawal` are principal moving into or out of the account
 * being imported. With a funding account they become transfers. Without one
 * they are stored as income and expense.
 */
export type ImportType = "income" | "expense" | "deposit" | "withdrawal"

export type AccountType = "checking" | "savings" | "credit" | "cash" | "investment"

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

/** Where a statement came from, read from its header text. */
export interface StatementSource {
	readonly institution: string | null
	readonly accountNumber: string | null
	readonly currency: string | null
	readonly suggestedType: AccountType
	/** Account name to match or create, for example "Etica". */
	readonly suggestedName: string | null
}

export interface Reconciliation {
	readonly reconciled: boolean
	readonly detail: string
}

/** Everything one imported file says, whatever its format. */
export interface StatementDraft {
	readonly source: StatementSource
	readonly openingBalance: number | null
	readonly closingBalance: number | null
	/** Latest transaction date in the file, used to date the investment snapshot. */
	readonly asOf: string | null
	readonly rows: ReadonlyArray<ImportRow>
	readonly reconciliation: Reconciliation | null
	/** Rows that matched no category rule. */
	readonly unmatched: number
}

export type Frequency = "daily" | "weekly" | "monthly" | "quarterly" | "yearly"

export interface DetectedSubscription {
	readonly name: string
	readonly amount: number
	readonly frequency: Frequency
	readonly rowIndexes: ReadonlyArray<number>
}

export type ImportFailure = { readonly ok: false; readonly error: string }
