/**
 * Safaricom M-PESA "Full Statement" text -> Dime-shaped import rows.
 *
 * Port of the mpesa-pdf-to-dime-csv converter. It reads layout-preserving
 * text where pages are separated by a form feed, the same shape pdftotext
 * -layout produces. pdf.ts builds that text from pdfjs text items.
 */
import type { ImportFailure, ImportRow } from "./types"

export type ExpenseCategory =
	| "Airtime & Data"
	| "Bank Transfers"
	| "Cash Withdrawal"
	| "Donations"
	| "Entertainment"
	| "Fashion"
	| "Fees"
	| "Food"
	| "Food Delivery"
	| "Government Services"
	| "Groceries"
	| "Healthcare"
	| "Investments"
	| "Loans"
	| "Other"
	| "Personal Care"
	| "Savings"
	| "Shopping"
	| "Subscriptions"
	| "Transfers"
	| "Transport"
	| "Utilities"

export type IncomeCategory =
	| "Bank Deposit Received"
	| "Cashback & Rewards"
	| "Investment Withdrawal"
	| "Loan Received"
	| "Other Income"
	| "Refunds"
	| "Savings Withdrawal"
	| "Transfers Received"

export type Direction = "PaidIn" | "PaidOut"

export interface MpesaTransaction {
	readonly page: number
	readonly receiptNo: string
	/** Local (EAT, UTC+3) wall-clock time as printed: "yyyy-MM-dd HH:mm:ss". */
	readonly completedAt: string
	readonly details: string
	readonly status: string
	readonly direction: Direction
	/** Always positive, in Kenyan cents. */
	readonly amountCents: number
	readonly balanceCents: number
}

export interface StatementSummary {
	readonly totalPaidInCents: number
	readonly totalPaidOutCents: number
}

export interface ParsedStatement {
	readonly summary: StatementSummary
	readonly transactions: ReadonlyArray<MpesaTransaction>
}

export type Categorization =
	| { readonly type: "Expense"; readonly category: ExpenseCategory }
	| { readonly type: "Income"; readonly category: IncomeCategory }

export interface ReconciliationReport {
	readonly transactionCount: number
	readonly summaryPaidInCents: number
	readonly summaryPaidOutCents: number
	readonly computedPaidInCents: number
	readonly computedPaidOutCents: number
	readonly reconciled: boolean
}

export type StatementResult =
	| {
			readonly ok: true
			readonly rows: ReadonlyArray<ImportRow>
			readonly reconciliation: ReconciliationReport
			readonly unmatched: number
	  }
	| ImportFailure

type Parsed<T> = { readonly ok: true; readonly value: T } | ImportFailure

const fail = (error: string): ImportFailure => ({ ok: false, error })

/** Parses "1,234.56" / "-1,234.56" into cents. Returns null for malformed input. */
const parseAmountToCents = (raw: string): number | null => {
	const cleaned = raw.replace(/,/g, "").replace(/^-/, "")
	if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null
	const [whole = "0", frac = ""] = cleaned.split(".")
	return Number(whole) * 100 + Number(frac.padEnd(2, "0"))
}

export const formatCents = (value: number): string =>
	Math.floor(value / 100) + "." + String(value % 100).padStart(2, "0")

const ROW_START = /^\s*([A-Z0-9]{10})\s+(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\s*(.*)$/
const TABLE_HEADER = /Receipt No\.?\s+Completion Time\s+Details/
const TABLE_END = /^\s*Disclaimer:/
const STATUS_AND_AMOUNTS = /^(.*?)\s*(Completed|Failed|Pending|Cancelled|Reversed)\s+(.*)$/
const MONEY = /-?[\d,]+\.\d{2}/g
const SUMMARY_LINE = /^\s*([A-Z][A-Z0-9 ()/&.'-]*?):\s+(-?[\d,]+\.\d{2})\s+(-?[\d,]+\.\d{2})\s*$/

const collapse = (s: string): string =>
	s
		.split(/\s+/)
		.filter((p) => p.length > 0)
		.join(" ")

interface RowDraft {
	readonly page: number
	readonly receiptNo: string
	readonly completedAt: string
	readonly firstLineRest: string
	readonly continuations: Array<string>
}

const parseSummary = (text: string): Parsed<StatementSummary> => {
	const lines = text.split(/\r?\n/)
	const start = lines.findIndex((l) => /^\s*SUMMARY\s*$/.test(l))
	const end = lines.findIndex((l) => /DETAILED STATEMENT/.test(l))
	if (start < 0 || end < 0 || end < start) {
		return fail("This PDF has no M-PESA statement summary.")
	}
	for (const line of lines.slice(start + 1, end)) {
		const m = SUMMARY_LINE.exec(line)
		if (!m || collapse(m[1] ?? "") !== "TOTAL") continue
		const paidIn = parseAmountToCents(m[2] ?? "")
		const paidOut = parseAmountToCents(m[3] ?? "")
		if (paidIn === null || paidOut === null) return fail("The statement summary has an amount we could not read.")
		return { ok: true, value: { totalPaidInCents: paidIn, totalPaidOutCents: paidOut } }
	}
	return fail("The statement summary has no TOTAL line.")
}

const collectRowDrafts = (pages: ReadonlyArray<string>): Parsed<ReadonlyArray<RowDraft>> => {
	const drafts: Array<RowDraft> = []
	let sawTable = false
	for (const [pageIndex, page] of pages.entries()) {
		let inTable = false
		let current: RowDraft | undefined
		const flush = () => {
			if (current !== undefined) drafts.push(current)
			current = undefined
		}
		for (const line of page.split(/\r?\n/)) {
			if (TABLE_HEADER.test(line)) {
				sawTable = true
				inTable = true
				continue
			}
			if (!inTable) continue
			if (TABLE_END.test(line)) {
				inTable = false
				flush()
				continue
			}
			const start = ROW_START.exec(line)
			if (start) {
				flush()
				current = {
					page: pageIndex + 1,
					receiptNo: start[1] ?? "",
					completedAt: start[2] ?? "",
					firstLineRest: start[3] ?? "",
					continuations: [],
				}
				continue
			}
			if (line.trim().length === 0) continue
			// Wrapped detail text belonging to the current row.
			if (current !== undefined) current.continuations.push(line.trim())
		}
		flush()
	}
	if (!sawTable) return fail("No statement table was found. Is this an M-PESA statement?")
	if (drafts.length === 0) return fail("The statement table has no transactions.")
	return { ok: true, value: drafts }
}

const draftToTransaction = (draft: RowDraft): Parsed<MpesaTransaction> => {
	const m = STATUS_AND_AMOUNTS.exec(draft.firstLineRest)
	if (!m) return fail(`Row ${draft.receiptNo}: could not find the transaction status.`)
	const amounts = (m[3] ?? "").match(MONEY) ?? []
	if (amounts.length !== 2) {
		return fail(`Row ${draft.receiptNo}: expected an amount and a balance, found ${amounts.length}.`)
	}
	const amountRaw = amounts[0] ?? ""
	const amount = parseAmountToCents(amountRaw)
	const balance = parseAmountToCents(amounts[1] ?? "")
	if (amount === null || balance === null) return fail(`Row ${draft.receiptNo}: the amount could not be read.`)
	if (!/^[A-Z0-9]{10}$/.test(draft.receiptNo)) return fail(`Unexpected receipt number ${draft.receiptNo}.`)

	const details = collapse([m[1] ?? "", ...draft.continuations].join(" "))
	return {
		ok: true,
		value: {
			page: draft.page,
			receiptNo: draft.receiptNo,
			completedAt: draft.completedAt,
			details: details.length > 0 ? details : draft.receiptNo,
			status: m[2] ?? "",
			direction: amountRaw.startsWith("-") ? "PaidOut" : "PaidIn",
			amountCents: amount,
			balanceCents: balance,
		},
	}
}

export const parseStatement = (text: string): Parsed<ParsedStatement> => {
	const summary = parseSummary(text)
	if (!summary.ok) return summary
	const drafts = collectRowDrafts(text.split("\f"))
	if (!drafts.ok) return drafts
	const transactions: MpesaTransaction[] = []
	for (const draft of drafts.value) {
		const transaction = draftToTransaction(draft)
		if (!transaction.ok) return transaction
		transactions.push(transaction.value)
	}
	return { ok: true, value: { summary: summary.value, transactions } }
}

/** Tolerance of 0.01 Ksh. Integer-cent arithmetic makes the comparison exact. */
const RECONCILE_TOLERANCE_CENTS = 1

export const reconcile = (statement: ParsedStatement): ReconciliationReport => {
	let computedPaidInCents = 0
	let computedPaidOutCents = 0
	for (const t of statement.transactions) {
		if (t.direction === "PaidIn") computedPaidInCents += t.amountCents
		else computedPaidOutCents += t.amountCents
	}
	return {
		transactionCount: statement.transactions.length,
		summaryPaidInCents: statement.summary.totalPaidInCents,
		summaryPaidOutCents: statement.summary.totalPaidOutCents,
		computedPaidInCents,
		computedPaidOutCents,
		reconciled:
			Math.abs(computedPaidInCents - statement.summary.totalPaidInCents) <= RECONCILE_TOLERANCE_CENTS &&
			Math.abs(computedPaidOutCents - statement.summary.totalPaidOutCents) <= RECONCILE_TOLERANCE_CENTS,
	}
}

/**
 * Declarative rule table. Rules are tested in order against the full details
 * text (case-insensitive); the first match wins. A null note marks a pattern
 * handled by a dedicated branch.
 */
export interface CategoryRule {
	readonly pattern: RegExp
	readonly note: string | null
	readonly category: ExpenseCategory
}

export const CATEGORY_RULES: ReadonlyArray<CategoryRule> = [
	// fees
	{ pattern: /Customer Transfer of Funds Charge/i, note: "M-PESA Transfer Fee", category: "Fees" },
	{ pattern: /^Pay Bill Charge/i, note: "M-PESA Paybill Fee", category: "Fees" },
	{ pattern: /^Withdrawal Charge/i, note: "M-PESA Withdrawal Fee", category: "Fees" },
	{ pattern: /^Pay Merchant Charge/i, note: "M-PESA Merchant Fee", category: "Fees" },
	// loans (Fuliza)
	{ pattern: /^OverDraft of Credit Party/i, note: "Fuliza Overdraft Received", category: "Loans" },
	{ pattern: /^OD Loan Repayment/i, note: "Fuliza Overdraft Repayment", category: "Loans" },
	// savings / investments
	{ pattern: /^Unit Trust Invest To/i, note: "Ziidi MMF Investment", category: "Savings" },
	{ pattern: /^Unit Trust Withdraw From/i, note: "Ziidi MMF Withdrawal", category: "Savings" },
	{ pattern: /^Ziidi Trader Customer Buying Shares/i, note: "Ziidi Trader - Buy Shares", category: "Investments" },
	{ pattern: /^Ziidi Trader Dividends/i, note: "Ziidi Trader Dividends", category: "Investments" },
	// cash
	{ pattern: /^Customer Withdrawal At Agent Till \d+ - (.*)/i, note: null, category: "Cash Withdrawal" },
	{ pattern: /^Customer Bundle Purchase/i, note: "Safaricom Postpaid Bundle", category: "Airtime & Data" },
	// card (GlobalPay) merchants
	{ pattern: /CURSOR/i, note: "Cursor", category: "Subscriptions" },
	{ pattern: /APPLE\.COM\/BILL/i, note: "Apple", category: "Subscriptions" },
	{ pattern: /YouTube/i, note: "YouTube Premium", category: "Subscriptions" },
	{ pattern: /Google One/i, note: "Google One", category: "Subscriptions" },
	{ pattern: /Prime Video|PRIME VIDEO/i, note: "Prime Video", category: "Subscriptions" },
	{ pattern: /NETFLIX|Netflix/i, note: "Netflix", category: "Subscriptions" },
	{ pattern: /ANTHROPIC/i, note: "Anthropic Claude", category: "Subscriptions" },
	{ pattern: /OPENPANEL/i, note: "OpenPanel (Polar)", category: "Subscriptions" },
	{ pattern: /ANIMATIONSDEV/i, note: "Animations.dev (Polar)", category: "Subscriptions" },
	{ pattern: /JetBrains/i, note: "JetBrains", category: "Subscriptions" },
	{ pattern: /Canva/i, note: "Canva", category: "Subscriptions" },
	{ pattern: /CLOUDFLARE/i, note: "Cloudflare", category: "Subscriptions" },
	{ pattern: /CLICKHOUSE/i, note: "ClickHouse", category: "Subscriptions" },
	{ pattern: /MIDDLEWARE/i, note: "Middleware", category: "Subscriptions" },
	{ pattern: /PLNTSCALE/i, note: "PlanetScale (temp hold)", category: "Subscriptions" },
	{ pattern: /PADDLE\.NET/i, note: "Paddle (ReUI)", category: "Subscriptions" },
	{ pattern: /DODOPAY/i, note: "Dodo Payments", category: "Subscriptions" },
	{ pattern: /DAVINCI/i, note: "DaVinci (London)", category: "Subscriptions" },
	{ pattern: /ZED INDUSTRIES/i, note: "Zed Industries", category: "Subscriptions" },
	{ pattern: /US GRAPHICS/i, note: "US Graphics", category: "Subscriptions" },
	{ pattern: /MAPLE/i, note: "Maple (card payment)", category: "Subscriptions" },
	{ pattern: /MAKISUO/i, note: "Makisuo LLC", category: "Subscriptions" },
	{ pattern: /Glovo/i, note: "Glovo", category: "Food" },
	// refunds / rewards (income-only)
	{
		pattern: /GlobalPay reversal|Funds received from Business 903470/i,
		note: "M-PESA GlobalPay Reversal/Refund",
		category: "Other",
	},
	{ pattern: /cashback promotion/i, note: "GlobalPay Card Cashback", category: "Other" },
	{ pattern: /Promotion Payment/i, note: "Loop Promotion Payment", category: "Other" },
	// utilities
	{ pattern: /KPLC PREPAID/i, note: "KPLC Prepaid Tokens", category: "Utilities" },
	{ pattern: /Safaricom Domain and Web Hosting/i, note: "Safaricom Domain & Web Hosting", category: "Subscriptions" },
	// food delivery / restaurants / cafes
	{ pattern: /TINGG Acc\. Glov/i, note: "Glovo", category: "Food Delivery" },
	{ pattern: /MC FRYS/i, note: "McFry's", category: "Food" },
	{ pattern: /FOGO GAUCHO/i, note: "Fogo Gaucho Churrascaria", category: "Food" },
	{ pattern: /TAIDYS RESTAURANT/i, note: "Taidys Restaurant", category: "Food" },
	{ pattern: /SHAWARMA 254/i, note: "Shawarma 254", category: "Food" },
	{ pattern: /THIRTY FOUR EATS/i, note: "Thirty Four Eats", category: "Food" },
	{ pattern: /STEAK AND PANCAKE/i, note: "Steak and Pancake", category: "Food" },
	{ pattern: /FOR YOU RESTAURANT/i, note: "For You Restaurant", category: "Food" },
	{ pattern: /Kenya Meat Processors - Restaurant/i, note: "Kenya Meat Processors Restaurant", category: "Food" },
	{ pattern: /Big Square/i, note: "Big Square", category: "Food" },
	{ pattern: /BBROOD/i, note: "Bbrood Kenya", category: "Food" },
	{ pattern: /Cake City/i, note: "Cake City Langata", category: "Food" },
	{ pattern: /Montys/i, note: "Monty's Kenya", category: "Food" },
	{ pattern: /LA BAITA/i, note: "La Baita Lounge", category: "Food" },
	{ pattern: /DIRECT DELI/i, note: "Direct Deli", category: "Food" },
	{ pattern: /BRAEBURN SCHOOLS LIMITED CLUB/i, note: "Braeburn Schools Club Coffee Shop", category: "Food" },
	{ pattern: /TSEBO/i, note: "Tsebo Facilities (Cafeteria)", category: "Food" },
	{ pattern: /AFEX/i, note: "Afex", category: "Food" },
	{ pattern: /AROVA HOTEL/i, note: "Arova Hotel", category: "Food" },
	{ pattern: /Under the Radar/i, note: "Under the Radar Nairobi", category: "Food" },
	{
		pattern: /Paprika Limited - The Daily Nairobi Hospital/i,
		note: "Paprika - The Daily Nairobi Hospital",
		category: "Food",
	},
	// groceries
	{ pattern: /NAIVAS/i, note: "Naivas", category: "Groceries" },
	{ pattern: /CARREFOUR/i, note: "Carrefour", category: "Groceries" },
	{ pattern: /QUICK MART/i, note: "Quickmart T-Mall", category: "Groceries" },
	{ pattern: /Amal Butchery/i, note: "Amal Butchery", category: "Groceries" },
	{ pattern: /KM SPRING MEAT/i, note: "KM Spring Meat House", category: "Groceries" },
	// shopping
	{ pattern: /LC WAIKIKI/i, note: "LC Waikiki", category: "Fashion" },
	{ pattern: /Bata/i, note: "Bata", category: "Fashion" },
	{ pattern: /City Walk/i, note: "City Walk Nairobi Mega", category: "Shopping" },
	{ pattern: /SALIK HOUSEHOLD/i, note: "Salik Household", category: "Shopping" },
	{ pattern: /BREES BEES/i, note: "Brees Bees", category: "Shopping" },
	{ pattern: /White rose/i, note: "White Rose Nairobi West", category: "Shopping" },
	{ pattern: /JAJEMELO/i, note: "Jajemelo Ltd", category: "Shopping" },
	{ pattern: /Midwest Print Hub/i, note: "Midwest Print Hub", category: "Shopping" },
	{ pattern: /YP PROJECT/i, note: "YP Project", category: "Shopping" },
	// personal care / health
	{ pattern: /FADE FACTORY/i, note: "Fade Factory Barber Shop", category: "Personal Care" },
	{ pattern: /PHARMAPLUS/i, note: "Pharmaplus Pharmacy", category: "Healthcare" },
	{ pattern: /GOODLIFE PHARMACY/i, note: "Goodlife Pharmacy", category: "Healthcare" },
	// transport
	{ pattern: /MOJA EXPRESSWAY/i, note: "Moja Expressway Toll", category: "Transport" },
	{ pattern: /GLADYS TECHNOLOGIES.*Uber/i, note: "Uber", category: "Transport" },
	{ pattern: /TOTALENERGIES/i, note: "TotalEnergies Sagana River", category: "Transport" },
	{ pattern: /YUKOS OIL/i, note: "Yukos Oil", category: "Transport" },
	{ pattern: /WYSS LOGISTICS/i, note: "Wyss Logistics", category: "Other" },
	{ pattern: /CAMIREL/i, note: "Camirel Ltd", category: "Other" },
	// church / donations
	{ pattern: /SALESIANS OF DON BOSCO|S\.D\.B - SHRINE|Don Bosco/i, note: "Don Bosco Shrine", category: "Donations" },
	{ pattern: /Holy Family Basilica/i, note: "Holy Family Basilica", category: "Donations" },
	{ pattern: /ST CATHERINE OF ALEXANDRIA/i, note: "St Catherine of Alexandria Parish", category: "Donations" },
	{ pattern: /BLESSED SACRAMENT/i, note: "Blessed Sacrament Catholic Church", category: "Donations" },
	{ pattern: /DAUGHTERS OF ST PAUL/i, note: "Daughters of St Paul", category: "Donations" },
	// entertainment
	{ pattern: /MADFUN EVENTS/i, note: "Madfun Events", category: "Entertainment" },
	// government
	{ pattern: /E- CITIZEN/i, note: "eCitizen", category: "Government Services" },
	{ pattern: /CREDITINFO/i, note: "Creditinfo Credit Score", category: "Other" },
	// bank / sacco / investment transfers
	{ pattern: /ETICA CAPITAL/i, note: "Etica Capital", category: "Investments" },
	{ pattern: /STANBIC BANK/i, note: "Stanbic Bank", category: "Bank Transfers" },
	{ pattern: /NCBA BANK/i, note: "NCBA Bank", category: "Bank Transfers" },
	{ pattern: /Equity Paybill|Equity Bulk/i, note: "Equity Bank", category: "Bank Transfers" },
	{ pattern: /DTB/i, note: "DTB Bank", category: "Bank Transfers" },
	{ pattern: /Co- operative Bank/i, note: "Co-operative Bank", category: "Bank Transfers" },
	{ pattern: /KCB/i, note: "KCB Bank", category: "Bank Transfers" },
	{ pattern: /IM BANK/i, note: "I&M Bank", category: "Bank Transfers" },
	{ pattern: /Family Bank/i, note: "Family Bank", category: "Bank Transfers" },
	{ pattern: /Absa Bank/i, note: "Absa Bank", category: "Bank Transfers" },
	{ pattern: /Standard Chartered/i, note: "Standard Chartered Bank", category: "Bank Transfers" },
	{ pattern: /CARITAS MFB/i, note: "Caritas Microfinance Bank", category: "Bank Transfers" },
	{ pattern: /Qona/i, note: "Qona Sacco", category: "Bank Transfers" },
	// remaining merchants
	{ pattern: /Prestige Bookshop/i, note: "Prestige Bookshop", category: "Shopping" },
	{ pattern: /IT4IT WELFARE/i, note: "IT4IT Welfare", category: "Other" },
	{ pattern: /CORE BILLING & BSS STAFF WELFARE/i, note: "Core Billing & BSS Staff Welfare", category: "Other" },
	{ pattern: /PESAPAL/i, note: "Pesapal", category: "Other" },
	{ pattern: /TikoHUB/i, note: "TikoHUB", category: "Other" },
	{ pattern: /iPay Ltd/i, note: "iPay", category: "Other" },
	{ pattern: /LOOP BIZ/i, note: "Loop Biz", category: "Other" },
	{ pattern: /QUIDEXPLUS/i, note: "Quidexplus Kenya", category: "Other" },
	{ pattern: /HESS EXCELLENCE/i, note: "Hess Excellence Ltd", category: "Other" },
	{ pattern: /SASA PAY/i, note: "Sasa Pay", category: "Other" },
	{ pattern: /CECILIA KASISI KAVULI/i, note: "Cecilia Kasisi Kavuli (merchant)", category: "Other" },
	{ pattern: /FELISTER NJERI THUO/i, note: "Felister Njeri Thuo (merchant)", category: "Other" },
	{ pattern: /STEPHEN MAINA GACHANJA/i, note: "Stephen Maina Gachanja (merchant)", category: "Other" },
	{ pattern: /MUCHIRI NDAMBIRI/i, note: "Muchiri Ndambiri (merchant)", category: "Other" },
	{ pattern: /MOULINE AWUOR OKWAMA/i, note: "Mouline Awuor Okwama (merchant)", category: "Other" },
	{ pattern: /IRINE NYAMBURA MWANGI/i, note: "Irine Nyambura Mwangi (merchant)", category: "Other" },
	{ pattern: /PAUL NZEI/i, note: "Paul Nzei (merchant)", category: "Other" },
	{ pattern: /Kibet S Reuben/i, note: "Kibet S Reuben (merchant)", category: "Other" },
	{ pattern: /MARY WANGUI KAHITI/i, note: "Mary Wangui Kahiti (merchant)", category: "Other" },
]

/** Income that is a refund or a reward gets its own income category, keyed by rule note. */
const INCOME_ONLY_BY_NOTE: ReadonlyMap<string, IncomeCategory> = new Map<string, IncomeCategory>([
	["M-PESA GlobalPay Reversal/Refund", "Refunds"],
	["Airtel Money Transfer Reversal", "Refunds"],
	["GlobalPay Card Cashback", "Cashback & Rewards"],
	["Loop Promotion Payment", "Cashback & Rewards"],
])

/** Expense categories that get a distinct income category name when money comes in. */
const INCOME_SPLIT: ReadonlyMap<ExpenseCategory, IncomeCategory> = new Map<ExpenseCategory, IncomeCategory>([
	["Transfers", "Transfers Received"],
	["Bank Transfers", "Bank Deposit Received"],
	["Savings", "Savings Withdrawal"],
	["Investments", "Investment Withdrawal"],
	["Loans", "Loan Received"],
])

const PERSON_OUT =
	/^(Customer Transfer(?: Fuliza MPesa)? to|Customer Payment to Small Business to|Customer Send Money to Micro SME Business(?: with Fuliza MPesa)? to) - (\S+) (.*)$/
const PERSON_IN = /^Funds received from - (\S+) (.*)$/
const AIRTEL_IN = /^Offnet B2C Transfer by \S+AIRTEL MONEY.*$/
const AIRTEL_OUT = /^Offnet C2B Transfer to \S+ - AIRTEL MONEY\. for Mobile No\. (\d+)/
const AGENT_WITHDRAWAL = /^Customer Withdrawal At Agent Till \d+ - (.*)$/

const titleCase = (name: string): string =>
	collapse(name)
		.split(" ")
		.map((w) => w.slice(0, 1).toUpperCase() + w.slice(1).toLowerCase())
		.join(" ")

interface RawMatch {
	readonly note: string
	readonly category: ExpenseCategory
}

const findRule = (details: string) =>
	CATEGORY_RULES.find(
		(rule): rule is CategoryRule & { readonly note: string } => rule.note !== null && rule.pattern.test(details),
	)

const matchDetails = (d: string): RawMatch | undefined => {
	const personIn = PERSON_IN.exec(d)
	if (personIn) {
		return { note: "Received from " + titleCase(personIn[2] ?? ""), category: "Transfers" }
	}

	const personOut = PERSON_OUT.exec(d)
	if (personOut) {
		const kind = personOut[1] ?? ""
		const prefix = kind.includes("Small Business") || kind.includes("SME") ? "Paid to" : "Sent to"
		return { note: prefix + " " + titleCase(personOut[3] ?? ""), category: "Transfers" }
	}

	if (AIRTEL_IN.test(d)) return { note: "Received from Airtel Money", category: "Transfers" }

	const airtelOut = AIRTEL_OUT.exec(d)
	if (airtelOut) return { note: "Sent to Airtel Money " + (airtelOut[1] ?? ""), category: "Transfers" }

	if (d.startsWith("Offnet C2B Transaction Reversal")) {
		return { note: "Airtel Money Transfer Reversal", category: "Other" }
	}

	if (d.startsWith("Business Payment from")) {
		const rule = findRule(d)
		if (rule) return { note: "Received from " + rule.note, category: rule.category }
		if (d.includes("CELLULANT")) return { note: "Received from Cellulant", category: "Transfers" }
	}

	if (d.startsWith("Customer Withdrawal At Agent Till")) {
		const m = AGENT_WITHDRAWAL.exec(d)
		return { note: "Agent Withdrawal - " + collapse(m?.[1] ?? ""), category: "Cash Withdrawal" }
	}

	const rule = findRule(d)
	if (!rule) return undefined
	const { note, category, pattern } = rule
	if (category === "Bank Transfers" || pattern.source.includes("ETICA")) {
		if (d.startsWith("Business Payment")) return { note: "Received from " + note, category }
		return { note: note + " Deposit", category }
	}
	return { note, category }
}

const incomeCategoryFor = (raw: RawMatch): IncomeCategory =>
	INCOME_ONLY_BY_NOTE.get(raw.note.replace(/^Received from /, "")) ?? INCOME_SPLIT.get(raw.category) ?? "Other Income"

export interface CategoryAssignment {
	readonly note: string
	readonly categorization: Categorization
	readonly matched: boolean
}

export const categorizeTransaction = (transaction: MpesaTransaction): CategoryAssignment => {
	const raw = matchDetails(transaction.details)
	const note = (raw ? raw.note : transaction.details).replace(/,/g, "")
	if (transaction.direction === "PaidOut") {
		return {
			note,
			categorization: { type: "Expense", category: raw ? raw.category : "Other" },
			matched: raw !== undefined,
		}
	}
	return {
		note,
		categorization: { type: "Income", category: raw ? incomeCategoryFor(raw) : "Other Income" },
		matched: raw !== undefined,
	}
}

/** Nairobi (EAT) is UTC+3 all year, with no daylight saving time. */
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000

/** "2026-12-21 11:00:57" (EAT) -> ISO UTC. */
export const eatToUtcIso = (local: string): string | null => {
	const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(local)
	if (!m) return null
	const [y, mo, d, h, mi, s] = m.slice(1, 7).map(Number)
	if (y === undefined || mo === undefined || d === undefined || h === undefined || mi === undefined || s === undefined) {
		return null
	}
	return new Date(Date.UTC(y, mo - 1, d, h, mi, s) - EAT_OFFSET_MS).toISOString()
}

const sanitizeField = (value: string): string => collapse(value.replace(/[,"\r\n]/g, " "))

/** Converts layout text of an M-PESA statement into import rows. */
export const statementTextToRows = (text: string): StatementResult => {
	const statement = parseStatement(text)
	if (!statement.ok) return statement
	const rows: ImportRow[] = []
	let unmatched = 0
	for (const transaction of statement.value.transactions) {
		// Zero-amount rows (for example balance enquiries) move no money.
		if (transaction.amountCents === 0) continue
		const date = eatToUtcIso(transaction.completedAt)
		if (!date) return fail(`Invalid timestamp ${transaction.completedAt} on ${transaction.receiptNo}.`)
		const assignment = categorizeTransaction(transaction)
		if (!assignment.matched) unmatched++
		rows.push({
			date,
			note: sanitizeField(assignment.note).slice(0, 500) || transaction.receiptNo,
			amount: transaction.amountCents / 100,
			category: sanitizeField(assignment.categorization.category),
			type: assignment.categorization.type === "Income" ? "income" : "expense",
		})
	}
	return { ok: true, rows, reconciliation: reconcile(statement.value), unmatched }
}
