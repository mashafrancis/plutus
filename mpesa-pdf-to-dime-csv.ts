/**
 * M-PESA statement (password-protected PDF) -> Dime-compatible CSV
 * ---------------------------------------------------------------------------
 * Converts a Safaricom M-PESA "Full Statement" PDF into the CSV format that the
 * Dime budgeting app (https://github.com/rafsoh/dimeApp) imports:
 *
 *   Date,Note,Amount,Category,Type
 *   2026-12-21 08:00:57 +0000,Etica Capital Deposit,150000.00,Investments,Expense
 *
 * Prerequisites
 *   - Node.js >= 20
 *   - npm i effect@^3 @effect/platform@^0.97 @effect/platform-node@^0.108
 *   - Poppler's "pdftotext" on PATH (apt install poppler-utils / brew install poppler).
 *     It handles the PDF password and produces the column layout this parser relies on.
 *
 * Usage
 *   npx tsx mpesa-pdf-to-dime-csv.ts --input statement.pdf --password 123456 --output dime.csv
 *   Flags: --strict-reconcile (default) aborts when totals differ from the PDF summary;
 *          --no-strict-reconcile only logs a warning.
 *   The password may also be supplied via the MPESA_PDF_PASSWORD environment variable.
 *
 * Pipeline
 *   PdfExtractor -> StatementParser -> reconcile -> TransactionCategorizer -> DimeCsvSerializer -> file
 *
 * Each step is an Effect service (Context.Tag + Layer), so a larger app can swap
 * pdftotext for pdfjs-dist, move the rule table into a database, or replace the
 * categorizer with an LLM-backed implementation without touching the pipeline.
 *
 * Dime importer quirks this script accounts for
 *   - Dime splits lines on "," and does not parse quoted fields, so commas are removed from every field.
 *   - Dime reads timestamps as UTC and shows them in local time, so EAT (UTC+3) times are shifted to UTC "+0000".
 *   - Dime ignores the Type column on import and defaults new categories to Expense; income
 *     categories therefore use names distinct from expense categories (e.g. "Transfers Received")
 *     so they can be switched to Income during Dime's category-mapping step.
 */
import { Command, CommandExecutor, FileSystem } from "@effect/platform"
import { NodeContext, NodeRuntime } from "@effect/platform-node"
import { Array as Arr, Context, Data, Effect, Either, Layer, Match, Option, ParseResult, Schema, Stream } from "effect"

// =============================================================================
// Domain: money (integer cents, so totals reconcile to the exact cent)
// =============================================================================

/** Non-negative amount in Kenyan cents (1 Ksh = 100 cents). */
export const Cents = Schema.Int.pipe(Schema.nonNegative(), Schema.brand("Cents"))
export type Cents = typeof Cents.Type

const decodeCents = Schema.decodeUnknownSync(Cents)

/** Parses "1,234.56" / "-1,234.56" into cents. Returns none for malformed input. */
const parseAmountToCents = (raw: string): Option.Option<Cents> => {
  const cleaned = raw.replace(/,/g, "").replace(/^-/, "")
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return Option.none()
  const [whole = "0", frac = ""] = cleaned.split(".")
  return Option.some(decodeCents(Number(whole) * 100 + Number(frac.padEnd(2, "0"))))
}

export const formatCents = (value: Cents): string =>
  Math.floor(value / 100) + "." + String(value % 100).padStart(2, "0")

const formatCentsWithSeparators = (value: Cents): string =>
  formatCents(value).replace(/\B(?=(\d{3})+(?!\d))/g, ",")

const sumCents = (values: ReadonlyArray<Cents>): Cents => decodeCents(values.reduce<number>((acc, v) => acc + v, 0))

const absDiff = (a: Cents, b: Cents): Cents => decodeCents(Math.abs(a - b))

// =============================================================================
// Domain: categories
// =============================================================================

export const ExpenseCategory = Schema.Literal(
  "Airtime & Data",
  "Bank Transfers",
  "Cash Withdrawal",
  "Donations",
  "Entertainment",
  "Fashion",
  "Fees",
  "Food",
  "Food Delivery",
  "Government Services",
  "Groceries",
  "Healthcare",
  "Investments",
  "Loans",
  "Other",
  "Personal Care",
  "Savings",
  "Shopping",
  "Subscriptions",
  "Transfers",
  "Transport",
  "Utilities"
)
export type ExpenseCategory = typeof ExpenseCategory.Type

/** Income categories deliberately use names distinct from expense categories (see header). */
export const IncomeCategory = Schema.Literal(
  "Bank Deposit Received",
  "Cashback & Rewards",
  "Investment Withdrawal",
  "Loan Received",
  "Other Income",
  "Refunds",
  "Savings Withdrawal",
  "Transfers Received"
)
export type IncomeCategory = typeof IncomeCategory.Type

export const TransactionType = Schema.Literal("Expense", "Income")
export type TransactionType = typeof TransactionType.Type

// =============================================================================
// Domain: statement model
// =============================================================================

/** Local (EAT, UTC+3) wall-clock time as printed on the statement: "yyyy-MM-dd HH:mm:ss". */
export const EatTimestamp = Schema.String.pipe(
  Schema.pattern(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
  Schema.brand("EatTimestamp")
)
export type EatTimestamp = typeof EatTimestamp.Type

export const Direction = Schema.Literal("PaidIn", "PaidOut")
export type Direction = typeof Direction.Type

export const MpesaTransaction = Schema.Struct({
  page: Schema.Int.pipe(Schema.positive()),
  receiptNo: Schema.String.pipe(Schema.pattern(/^[A-Z0-9]{10}$/)),
  completedAt: EatTimestamp,
  /** Details column with wrapped lines joined by single spaces. */
  details: Schema.String.pipe(Schema.minLength(1)),
  status: Schema.String,
  direction: Direction,
  /** Always positive; the sign lives in "direction". */
  amountCents: Cents,
  balanceCents: Cents
})
export type MpesaTransaction = typeof MpesaTransaction.Type

const SummaryLine = Schema.Struct({
  label: Schema.String,
  paidInCents: Cents,
  paidOutCents: Cents
})

export const StatementSummary = Schema.Struct({
  customerName: Schema.optional(Schema.String),
  mobileNumber: Schema.optional(Schema.String),
  statementPeriod: Schema.optional(Schema.String),
  lines: Schema.Array(SummaryLine),
  totalPaidInCents: Cents,
  totalPaidOutCents: Cents
})
export type StatementSummary = typeof StatementSummary.Type

export const ParsedStatement = Schema.Struct({
  summary: StatementSummary,
  transactions: Schema.Array(MpesaTransaction)
})
export type ParsedStatement = typeof ParsedStatement.Type

export const Categorization = Schema.Union(
  Schema.Struct({ type: Schema.Literal("Expense"), category: ExpenseCategory }),
  Schema.Struct({ type: Schema.Literal("Income"), category: IncomeCategory })
)
export type Categorization = typeof Categorization.Type

export const CategorizedTransaction = Schema.Struct({
  transaction: MpesaTransaction,
  note: Schema.String,
  categorization: Categorization,
  /** False when no rule matched and the fallback category was used. */
  matched: Schema.Boolean
})
export type CategorizedTransaction = typeof CategorizedTransaction.Type

const UtcTimestamp = Schema.String.pipe(Schema.pattern(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} \+0000$/))

/** A field that is safe for Dime: no commas, quotes or line breaks. */
const DimeField = Schema.String.pipe(Schema.pattern(/^[^,"\r\n]*$/))

export const DimeCsvRow = Schema.Struct({
  Date: UtcTimestamp,
  Note: DimeField,
  Amount: Schema.String.pipe(Schema.pattern(/^\d+\.\d{2}$/)),
  Category: DimeField,
  Type: TransactionType
})
export type DimeCsvRow = typeof DimeCsvRow.Type

export const ReconciliationReport = Schema.Struct({
  transactionCount: Schema.Int,
  paidInCount: Schema.Int,
  paidOutCount: Schema.Int,
  summaryPaidInCents: Cents,
  summaryPaidOutCents: Cents,
  computedPaidInCents: Cents,
  computedPaidOutCents: Cents,
  paidInDifferenceCents: Cents,
  paidOutDifferenceCents: Cents,
  reconciled: Schema.Boolean
})
export type ReconciliationReport = typeof ReconciliationReport.Type

// =============================================================================
// Domain: tagged errors
// =============================================================================

export class CliUsageError extends Data.TaggedError("CliUsageError")<{
  readonly message: string
}> {}

export class PdfExtractionError extends Data.TaggedError("PdfExtractionError")<{
  readonly filePath: string
  readonly reason: string
}> {}

export class StatementParseError extends Data.TaggedError("StatementParseError")<{
  readonly reason: string
  readonly page?: number
  readonly line?: string
}> {}

export class ReconciliationError extends Data.TaggedError("ReconciliationError")<{
  readonly report: ReconciliationReport
}> {}

export class CsvWriteError extends Data.TaggedError("CsvWriteError")<{
  readonly filePath: string
  readonly reason: string
}> {}

export type ConversionError =
  | CliUsageError
  | PdfExtractionError
  | StatementParseError
  | ReconciliationError
  | CsvWriteError

// =============================================================================
// Service: PdfExtractor
// =============================================================================

export interface ExtractedPdf {
  readonly filePath: string
  /** Layout-preserving text of the whole document; pages are separated by form feed (\f). */
  readonly text: string
  readonly pages: ReadonlyArray<string>
}

export interface PdfExtractorService {
  readonly extract: (input: {
    readonly filePath: string
    readonly password: string
  }) => Effect.Effect<ExtractedPdf, PdfExtractionError>
}

export class PdfExtractor extends Context.Tag("PdfExtractor")<PdfExtractor, PdfExtractorService>() {}

/** Uses Poppler's pdftotext: pdftotext -upw <password> -layout <file> - */
export const PdfExtractorLive = Layer.effect(
  PdfExtractor,
  Effect.gen(function* () {
    const fs = yield* FileSystem.FileSystem
    const executor = yield* CommandExecutor.CommandExecutor
    return {
      extract: ({ filePath, password }) =>
        Effect.gen(function* () {
          const exists = yield* fs.exists(filePath).pipe(
            Effect.mapError((e) => new PdfExtractionError({ filePath, reason: e.message }))
          )
          if (!exists) {
            return yield* new PdfExtractionError({ filePath, reason: "File not found" })
          }
          const command = Command.make("pdftotext", "-upw", password, "-layout", filePath, "-")
          const [exitCode, stdout, stderr] = yield* Effect.scoped(
            Effect.gen(function* () {
              const proc = yield* Command.start(command)
              return yield* Effect.all(
                [
                  proc.exitCode,
                  proc.stdout.pipe(Stream.decodeText(), Stream.mkString),
                  proc.stderr.pipe(Stream.decodeText(), Stream.mkString)
                ],
                { concurrency: "unbounded" }
              )
            })
          ).pipe(
            Effect.mapError(
              (e) =>
                new PdfExtractionError({
                  filePath,
                  reason: "Could not run pdftotext (is Poppler installed and on PATH?): " + e.message
                })
            )
          )
          if (exitCode !== 0) {
            const reason = /incorrect password/i.test(stderr)
              ? "Incorrect PDF password"
              : "pdftotext exited with code " + exitCode + ": " + stderr.trim()
            return yield* new PdfExtractionError({ filePath, reason })
          }
          if (stdout.trim().length === 0) {
            return yield* new PdfExtractionError({ filePath, reason: "pdftotext produced no text" })
          }
          return { filePath, text: stdout, pages: stdout.split("\f") }
        }).pipe(Effect.provideService(CommandExecutor.CommandExecutor, executor))
    } satisfies PdfExtractorService
  })
)

// =============================================================================
// Service: StatementParser
// =============================================================================

export interface StatementParserService {
  readonly parse: (pdf: ExtractedPdf) => Effect.Effect<ParsedStatement, StatementParseError>
}

export class StatementParser extends Context.Tag("StatementParser")<StatementParser, StatementParserService>() {}

const ROW_START = /^([A-Z0-9]{10})\s+(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})\s*(.*)$/
const TABLE_HEADER = /Receipt No\.?\s+Completion Time\s+Details/
const TABLE_END = /^\s*Disclaimer:/
const STATUS_AND_AMOUNTS = /^(.*?)\s*(Completed|Failed|Pending|Cancelled|Reversed)\s+(.*)$/
const MONEY = /-?[\d,]+\.\d{2}/g
const SUMMARY_LINE = /^\s*([A-Z][A-Z0-9 ()\/&.'-]*?):\s+(-?[\d,]+\.\d{2})\s+(-?[\d,]+\.\d{2})\s*$/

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

const optionalField = (key: string, value: Option.Option<string>): Record<string, string> =>
  Option.match(value, { onNone: () => ({}), onSome: (v) => ({ [key]: v }) })

const parseSummary = (text: string): Either.Either<StatementSummary, StatementParseError> => {
  const lines = text.split(/\r?\n/)
  const start = lines.findIndex((l) => /^\s*SUMMARY\s*$/.test(l))
  const end = lines.findIndex((l) => /DETAILED STATEMENT/.test(l))
  if (start < 0 || end < 0 || end < start) {
    return Either.left(new StatementParseError({ reason: "SUMMARY section not found" }))
  }
  const summaryLines: Array<typeof SummaryLine.Type> = []
  for (const line of lines.slice(start + 1, end)) {
    const m = SUMMARY_LINE.exec(line)
    if (!m) continue
    const paidIn = parseAmountToCents(m[2] ?? "")
    const paidOut = parseAmountToCents(m[3] ?? "")
    if (Option.isNone(paidIn) || Option.isNone(paidOut)) {
      return Either.left(new StatementParseError({ reason: "Malformed SUMMARY amount", line }))
    }
    summaryLines.push({
      label: collapse(m[1] ?? ""),
      paidInCents: paidIn.value,
      paidOutCents: paidOut.value
    })
  }
  const total = summaryLines.find((l) => l.label === "TOTAL")
  if (!total) {
    return Either.left(new StatementParseError({ reason: "TOTAL line not found in SUMMARY" }))
  }
  const field = (label: string): Option.Option<string> =>
    Arr.findFirst(lines, (l) => l.trimStart().startsWith(label)).pipe(
      Option.map((l) => collapse(l.trimStart().slice(label.length))),
      Option.filter((v) => v.length > 0)
    )
  return Schema.decodeUnknownEither(StatementSummary)({
    ...optionalField("customerName", field("Customer Name:")),
    ...optionalField("mobileNumber", field("Mobile Number:")),
    ...optionalField("statementPeriod", field("Statement Period:")),
    lines: summaryLines,
    totalPaidInCents: total.paidInCents,
    totalPaidOutCents: total.paidOutCents
  }).pipe(
    Either.mapLeft(
      (e) => new StatementParseError({ reason: "Invalid SUMMARY: " + ParseResult.TreeFormatter.formatErrorSync(e) })
    )
  )
}

const collectRowDrafts = (
  pages: ReadonlyArray<string>
): Either.Either<ReadonlyArray<RowDraft>, StatementParseError> => {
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
          continuations: []
        }
        continue
      }
      if (line.trim().length === 0) continue
      // Wrapped detail text belonging to the current row (continuation lines never
      // carry the status / amount columns).
      if (current !== undefined) current.continuations.push(line.trim())
    }
    flush()
  }
  if (!sawTable) {
    return Either.left(
      new StatementParseError({
        reason: "No DETAILED STATEMENT table header found; is this an M-PESA statement?"
      })
    )
  }
  if (drafts.length === 0) {
    return Either.left(new StatementParseError({ reason: "No transactions found in the statement table" }))
  }
  return Either.right(drafts)
}

const draftToTransaction = (draft: RowDraft): Either.Either<MpesaTransaction, StatementParseError> => {
  const fail = (reason: string) =>
    Either.left(
      new StatementParseError({ reason, page: draft.page, line: draft.firstLineRest })
    )

  const m = STATUS_AND_AMOUNTS.exec(draft.firstLineRest)
  if (!m) return fail("Row " + draft.receiptNo + ": could not find transaction status")
  const status = m[2] ?? ""
  const amounts = (m[3] ?? "").match(MONEY) ?? []
  if (amounts.length !== 2) {
    return fail("Row " + draft.receiptNo + ": expected amount + balance, found " + amounts.length + " amount(s)")
  }
  const amountRaw = amounts[0] ?? ""
  const amount = parseAmountToCents(amountRaw)
  const balance = parseAmountToCents(amounts[1] ?? "")
  if (Option.isNone(amount) || Option.isNone(balance)) {
    return fail("Row " + draft.receiptNo + ": malformed amount")
  }

  const direction: Direction = amountRaw.startsWith("-") ? "PaidOut" : "PaidIn"
  const candidate = {
    page: draft.page,
    receiptNo: draft.receiptNo,
    completedAt: draft.completedAt,
    details: collapse([m[1] ?? "", ...draft.continuations].join(" ")),
    status,
    direction,
    amountCents: amount.value,
    balanceCents: balance.value
  }
  return Schema.decodeUnknownEither(MpesaTransaction)(candidate).pipe(
    Either.mapLeft(
      (e) =>
        new StatementParseError({
          reason: "Row " + draft.receiptNo + ": " + ParseResult.TreeFormatter.formatErrorSync(e),
          page: draft.page
        })
    )
  )
}

export const StatementParserLive = Layer.succeed(StatementParser, {
  parse: (pdf) =>
    Effect.gen(function* () {
      const summary = yield* parseSummary(pdf.text)
      const drafts = yield* collectRowDrafts(pdf.pages)
      const transactions = yield* Effect.forEach(drafts, (d) => draftToTransaction(d))
      return { summary, transactions } satisfies ParsedStatement
    })
} satisfies StatementParserService)

// =============================================================================
// Reconciliation
// =============================================================================

/** Tolerance of 0.01 Ksh (= 1 cent). Integer-cent arithmetic makes the comparison exact. */
const RECONCILE_TOLERANCE_CENTS = 1

export const reconcile = (statement: ParsedStatement): ReconciliationReport => {
  const paidIn = statement.transactions.filter((t) => t.direction === "PaidIn")
  const paidOut = statement.transactions.filter((t) => t.direction === "PaidOut")
  const computedPaidInCents = sumCents(paidIn.map((t) => t.amountCents))
  const computedPaidOutCents = sumCents(paidOut.map((t) => t.amountCents))
  const paidInDifferenceCents = absDiff(computedPaidInCents, statement.summary.totalPaidInCents)
  const paidOutDifferenceCents = absDiff(computedPaidOutCents, statement.summary.totalPaidOutCents)
  return {
    transactionCount: statement.transactions.length,
    paidInCount: paidIn.length,
    paidOutCount: paidOut.length,
    summaryPaidInCents: statement.summary.totalPaidInCents,
    summaryPaidOutCents: statement.summary.totalPaidOutCents,
    computedPaidInCents,
    computedPaidOutCents,
    paidInDifferenceCents,
    paidOutDifferenceCents,
    reconciled:
      paidInDifferenceCents <= RECONCILE_TOLERANCE_CENTS && paidOutDifferenceCents <= RECONCILE_TOLERANCE_CENTS
  }
}

// =============================================================================
// Service: TransactionCategorizer
// =============================================================================

export interface CategoryAssignment {
  readonly note: string
  readonly categorization: Categorization
  readonly matched: boolean
}

export interface TransactionCategorizerService {
  readonly categorize: (transaction: MpesaTransaction) => CategoryAssignment
}

export class TransactionCategorizer extends Context.Tag("TransactionCategorizer")<
  TransactionCategorizer,
  TransactionCategorizerService
>() {}

/**
 * Declarative rule table. Rules are tested in order against the full details text
 * (case-insensitive); the first match wins. Add new merchants by inserting a row,
 * or replace the whole table with rules loaded from a database.
 */
export interface CategoryRule {
  readonly pattern: RegExp
  /** Clean note shown in Dime. "null" marks a pattern handled by a dedicated branch. */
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
  // refunds / rewards (income-only; see INCOME_ONLY_BY_NOTE)
  { pattern: /GlobalPay reversal|Funds received from Business 903470/i, note: "M-PESA GlobalPay Reversal/Refund", category: "Other" },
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
  { pattern: /Paprika Limited - The Daily Nairobi Hospital/i, note: "Paprika - The Daily Nairobi Hospital", category: "Food" },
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
  { pattern: /MARY WANGUI KAHITI/i, note: "Mary Wangui Kahiti (merchant)", category: "Other" }
]

/** Income that is a refund or a reward gets its own income category, keyed by rule note. */
const INCOME_ONLY_BY_NOTE: ReadonlyMap<string, IncomeCategory> = new Map<string, IncomeCategory>([
  ["M-PESA GlobalPay Reversal/Refund", "Refunds"],
  ["Airtel Money Transfer Reversal", "Refunds"],
  ["GlobalPay Card Cashback", "Cashback & Rewards"],
  ["Loop Promotion Payment", "Cashback & Rewards"]
])

/** Expense categories that get a distinct income category name when money comes in. */
const INCOME_SPLIT: ReadonlyMap<ExpenseCategory, IncomeCategory> = new Map<ExpenseCategory, IncomeCategory>([
  ["Transfers", "Transfers Received"],
  ["Bank Transfers", "Bank Deposit Received"],
  ["Savings", "Savings Withdrawal"],
  ["Investments", "Investment Withdrawal"],
  ["Loans", "Loan Received"]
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

const findRule = (details: string): Option.Option<CategoryRule & { readonly note: string }> =>
  Arr.findFirst(
    CATEGORY_RULES,
    (rule): rule is CategoryRule & { readonly note: string } => rule.note !== null && rule.pattern.test(details)
  )

/** Port of the verified categorisation. Returns the category before the income/expense split. */
const matchDetails = (d: string): Option.Option<RawMatch> => {
  const personIn = PERSON_IN.exec(d)
  if (personIn) {
    return Option.some({ note: "Received from " + titleCase(personIn[2] ?? ""), category: "Transfers" })
  }

  const personOut = PERSON_OUT.exec(d)
  if (personOut) {
    const kind = personOut[1] ?? ""
    const prefix = kind.includes("Small Business") || kind.includes("SME") ? "Paid to" : "Sent to"
    return Option.some({ note: prefix + " " + titleCase(personOut[3] ?? ""), category: "Transfers" })
  }

  if (AIRTEL_IN.test(d)) return Option.some({ note: "Received from Airtel Money", category: "Transfers" })

  const airtelOut = AIRTEL_OUT.exec(d)
  if (airtelOut) {
    return Option.some({ note: "Sent to Airtel Money " + (airtelOut[1] ?? ""), category: "Transfers" })
  }

  if (d.startsWith("Offnet C2B Transaction Reversal")) {
    return Option.some({ note: "Airtel Money Transfer Reversal", category: "Other" })
  }

  if (d.startsWith("Business Payment from")) {
    const rule = findRule(d)
    if (Option.isSome(rule)) {
      return Option.some({ note: "Received from " + rule.value.note, category: rule.value.category })
    }
    if (d.includes("CELLULANT")) return Option.some({ note: "Received from Cellulant", category: "Transfers" })
  }

  if (d.startsWith("Customer Withdrawal At Agent Till")) {
    const m = AGENT_WITHDRAWAL.exec(d)
    return Option.some({ note: "Agent Withdrawal - " + collapse(m?.[1] ?? ""), category: "Cash Withdrawal" })
  }

  const rule = findRule(d)
  if (Option.isNone(rule)) return Option.none()
  const { note, category, pattern } = rule.value
  const isEtica = pattern.source.includes("ETICA")
  if (category === "Bank Transfers" || isEtica) {
    if (d.startsWith("Business Payment")) {
      return Option.some({ note: "Received from " + note, category })
    }
    return Option.some({ note: note + " Deposit", category })
  }
  return Option.some({ note, category })
}

const incomeCategoryFor = (raw: RawMatch): IncomeCategory => {
  const incomeOnly = INCOME_ONLY_BY_NOTE.get(raw.note.replace(/^Received from /, ""))
  if (incomeOnly !== undefined) return incomeOnly
  const split = INCOME_SPLIT.get(raw.category)
  if (split !== undefined) return split
  // Income that matched a spending category (e.g. a merchant refund) falls back to "Other Income".
  return "Other Income"
}

const toCategorization = (direction: Direction, raw: Option.Option<RawMatch>): Categorization =>
  Match.value(direction).pipe(
    Match.when(
      "PaidOut",
      (): Categorization => ({ type: "Expense", category: Option.isSome(raw) ? raw.value.category : "Other" })
    ),
    Match.when(
      "PaidIn",
      (): Categorization => ({
        type: "Income",
        category: Option.isSome(raw) ? incomeCategoryFor(raw.value) : "Other Income"
      })
    ),
    Match.exhaustive
  )

export const categorizeTransaction = (transaction: MpesaTransaction): CategoryAssignment => {
  const raw = matchDetails(transaction.details)
  const note = Option.isSome(raw) ? raw.value.note : transaction.details
  return {
    note: note.replace(/,/g, ""),
    categorization: toCategorization(transaction.direction, raw),
    matched: Option.isSome(raw)
  }
}

export const TransactionCategorizerLive = Layer.succeed(TransactionCategorizer, {
  categorize: categorizeTransaction
} satisfies TransactionCategorizerService)

// =============================================================================
// Service: DimeCsvSerializer
// =============================================================================

export interface DimeCsvSerializerService {
  readonly toRow: (item: CategorizedTransaction) => Effect.Effect<DimeCsvRow, StatementParseError>
  readonly serialize: (rows: ReadonlyArray<DimeCsvRow>) => string
}

export class DimeCsvSerializer extends Context.Tag("DimeCsvSerializer")<
  DimeCsvSerializer,
  DimeCsvSerializerService
>() {}

export const DIME_CSV_HEADER = "Date,Note,Amount,Category,Type"

/** Nairobi (EAT) is UTC+3 all year, with no daylight saving time. */
const EAT_OFFSET_MS = 3 * 60 * 60 * 1000

const pad = (n: number): string => String(n).padStart(2, "0")

/** "2026-12-21 11:00:57" (EAT) -> "2026-12-21 08:00:57 +0000" (UTC). */
export const eatToUtcStamp = (local: EatTimestamp): Option.Option<string> => {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(local)
  if (!m) return Option.none()
  const parts = m.slice(1, 7).map(Number)
  const [y, mo, d, h, mi, s] = parts
  if (
    y === undefined ||
    mo === undefined ||
    d === undefined ||
    h === undefined ||
    mi === undefined ||
    s === undefined ||
    parts.some((p) => Number.isNaN(p))
  ) {
    return Option.none()
  }
  const utc = new Date(Date.UTC(y, mo - 1, d, h, mi, s) - EAT_OFFSET_MS)
  return Option.some(
    utc.getUTCFullYear() +
      "-" +
      pad(utc.getUTCMonth() + 1) +
      "-" +
      pad(utc.getUTCDate()) +
      " " +
      pad(utc.getUTCHours()) +
      ":" +
      pad(utc.getUTCMinutes()) +
      ":" +
      pad(utc.getUTCSeconds()) +
      " +0000"
  )
}

/** Removes characters that would break Dime's comma splitting. */
const sanitizeField = (value: string): string => collapse(value.replace(/[,"\r\n]/g, " "))

export const DimeCsvSerializerLive = Layer.succeed(DimeCsvSerializer, {
  toRow: (item) =>
    Effect.gen(function* () {
      const date = yield* Option.match(eatToUtcStamp(item.transaction.completedAt), {
        onNone: () =>
          Effect.fail(
            new StatementParseError({
              reason:
                "Invalid timestamp " + item.transaction.completedAt + " on " + item.transaction.receiptNo
            })
          ),
        onSome: (v) => Effect.succeed(v)
      })
      const candidate = {
        Date: date,
        Note: sanitizeField(item.note),
        Amount: formatCents(item.transaction.amountCents),
        Category: sanitizeField(item.categorization.category),
        Type: item.categorization.type
      }
      return yield* Schema.decodeUnknown(DimeCsvRow)(candidate).pipe(
        Effect.mapError(
          (e) =>
            new StatementParseError({
              reason:
                "Row " +
                item.transaction.receiptNo +
                " failed CSV validation: " +
                ParseResult.TreeFormatter.formatErrorSync(e)
            })
        )
      )
    }),
  serialize: (rows) =>
    [DIME_CSV_HEADER, ...rows.map((r) => [r.Date, r.Note, r.Amount, r.Category, r.Type].join(","))].join("\n") +
    "\n"
} satisfies DimeCsvSerializerService)

// =============================================================================
// Pipeline
// =============================================================================

export interface ConvertOptions {
  readonly input: string
  readonly password: string
  readonly output: string
  /** When true, a Paid In / Paid Out mismatch against the PDF summary aborts the conversion. */
  readonly strictReconcile: boolean
}

export interface ConvertResult {
  readonly output: string
  readonly reconciliation: ReconciliationReport
  readonly rows: ReadonlyArray<DimeCsvRow>
  readonly unmatched: ReadonlyArray<MpesaTransaction>
}

export const convertMpesaPdfToDimeCsv = (
  options: ConvertOptions
): Effect.Effect<
  ConvertResult,
  PdfExtractionError | StatementParseError | ReconciliationError | CsvWriteError,
  PdfExtractor | StatementParser | TransactionCategorizer | DimeCsvSerializer | FileSystem.FileSystem
> =>
  Effect.gen(function* () {
    const extractor = yield* PdfExtractor
    const parser = yield* StatementParser
    const categorizer = yield* TransactionCategorizer
    const serializer = yield* DimeCsvSerializer
    const fs = yield* FileSystem.FileSystem

    yield* Effect.logInfo("Extracting " + options.input)
    const pdf = yield* extractor.extract({ filePath: options.input, password: options.password })

    const statement = yield* parser.parse(pdf)
    const pageCount = pdf.pages.filter((p) => p.trim().length > 0).length
    yield* Effect.logInfo("Parsed " + statement.transactions.length + " transactions from " + pageCount + " pages")

    const reconciliation = reconcile(statement)
    const summaryText =
      "Paid In " +
      formatCentsWithSeparators(reconciliation.computedPaidInCents) +
      " vs summary " +
      formatCentsWithSeparators(reconciliation.summaryPaidInCents) +
      "; Paid Out " +
      formatCentsWithSeparators(reconciliation.computedPaidOutCents) +
      " vs summary " +
      formatCentsWithSeparators(reconciliation.summaryPaidOutCents)
    if (reconciliation.reconciled) {
      yield* Effect.logInfo("Reconciled with statement summary: " + summaryText)
    } else if (options.strictReconcile) {
      return yield* new ReconciliationError({ report: reconciliation })
    } else {
      yield* Effect.logWarning("Totals do not match the statement summary: " + summaryText)
    }

    const categorized: ReadonlyArray<CategorizedTransaction> = statement.transactions.map((transaction) => {
      const a = categorizer.categorize(transaction)
      return { transaction, note: a.note, categorization: a.categorization, matched: a.matched }
    })
    const unmatched = categorized.filter((c) => !c.matched).map((c) => c.transaction)
    if (unmatched.length > 0) {
      yield* Effect.logWarning(
        unmatched.length + " transaction(s) matched no rule and were placed in Other / Other Income",
        Arr.dedupe(unmatched.map((t) => t.details))
      )
    }

    const rows = yield* Effect.forEach(categorized, (c) => serializer.toRow(c))
    const csv = serializer.serialize(rows)

    yield* fs
      .writeFileString(options.output, csv)
      .pipe(Effect.mapError((e) => new CsvWriteError({ filePath: options.output, reason: e.message })))
    yield* Effect.logInfo("Wrote " + rows.length + " rows to " + options.output)

    return { output: options.output, reconciliation, rows, unmatched }
  })

/** All conversion services with their default implementations. */
export const ConversionLive = Layer.mergeAll(
  PdfExtractorLive,
  StatementParserLive,
  TransactionCategorizerLive,
  DimeCsvSerializerLive
)

// =============================================================================
// CLI
// =============================================================================

export const USAGE =
  "Usage: npx tsx mpesa-pdf-to-dime-csv.ts --input <statement.pdf> --password <pdf password> --output <dime.csv> [--strict-reconcile | --no-strict-reconcile]"

export const parseCliArgs = (
  argv: ReadonlyArray<string>,
  env: Readonly<Record<string, string | undefined>>
): Either.Either<ConvertOptions, CliUsageError> => {
  const values = new Map<string, string>()
  let strictReconcile = true
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] ?? ""
    if (arg === "--strict-reconcile") {
      strictReconcile = true
      continue
    }
    if (arg === "--no-strict-reconcile") {
      strictReconcile = false
      continue
    }
    const eq = /^--(input|password|output)=(.*)$/.exec(arg)
    if (eq) {
      values.set(eq[1] ?? "", eq[2] ?? "")
      continue
    }
    const named = /^--(input|password|output)$/.exec(arg)
    if (named) {
      const next = argv[i + 1]
      if (next === undefined) {
        return Either.left(new CliUsageError({ message: "Missing value for " + arg + ". " + USAGE }))
      }
      values.set(named[1] ?? "", next)
      i++
      continue
    }
    return Either.left(new CliUsageError({ message: "Unknown argument: " + arg + ". " + USAGE }))
  }
  const input = values.get("input")
  const output = values.get("output")
  const password = values.get("password") ?? env["MPESA_PDF_PASSWORD"]
  if (input === undefined || input.length === 0) {
    return Either.left(new CliUsageError({ message: "--input is required. " + USAGE }))
  }
  if (output === undefined || output.length === 0) {
    return Either.left(new CliUsageError({ message: "--output is required. " + USAGE }))
  }
  if (password === undefined) {
    return Either.left(new CliUsageError({ message: "--password (or MPESA_PDF_PASSWORD) is required. " + USAGE }))
  }
  return Either.right({ input, password, output, strictReconcile })
}

const describeError = (error: ConversionError): string =>
  Match.value(error).pipe(
    Match.tag("CliUsageError", (e) => e.message),
    Match.tag("PdfExtractionError", (e) => "Could not read PDF " + e.filePath + ": " + e.reason),
    Match.tag(
      "StatementParseError",
      (e) => "Could not parse statement" + (e.page !== undefined ? " (page " + e.page + ")" : "") + ": " + e.reason
    ),
    Match.tag(
      "ReconciliationError",
      (e) =>
        "Reconciliation failed: Paid In " +
        formatCentsWithSeparators(e.report.computedPaidInCents) +
        " vs " +
        formatCentsWithSeparators(e.report.summaryPaidInCents) +
        ", Paid Out " +
        formatCentsWithSeparators(e.report.computedPaidOutCents) +
        " vs " +
        formatCentsWithSeparators(e.report.summaryPaidOutCents)
    ),
    Match.tag("CsvWriteError", (e) => "Could not write " + e.filePath + ": " + e.reason),
    Match.exhaustive
  )

const CONVERSION_ERROR_TAGS: ReadonlyArray<string> = [
  "CliUsageError",
  "PdfExtractionError",
  "StatementParseError",
  "ReconciliationError",
  "CsvWriteError"
]

const isConversionError = (u: unknown): u is ConversionError =>
  typeof u === "object" &&
  u !== null &&
  "_tag" in u &&
  typeof u._tag === "string" &&
  CONVERSION_ERROR_TAGS.includes(u._tag)

const main = Effect.gen(function* () {
  const options = yield* parseCliArgs(process.argv.slice(2), process.env)
  const result = yield* convertMpesaPdfToDimeCsv(options)
  const expenses = result.rows.filter((r) => r.Type === "Expense").length
  yield* Effect.logInfo(
    "Done: " +
      result.rows.length +
      " rows (" +
      expenses +
      " Expense, " +
      (result.rows.length - expenses) +
      " Income), " +
      result.unmatched.length +
      " uncategorised"
  )
}).pipe(
  Effect.provide(ConversionLive),
  Effect.provide(NodeContext.layer),
  Effect.catchAll((error) =>
    Effect.gen(function* () {
      if (isConversionError(error)) {
        yield* Effect.logError(describeError(error))
      } else {
        yield* Effect.logError("Unexpected error", error)
      }
      return yield* Effect.fail(error)
    })
  )
)

NodeRuntime.runMain(main)
