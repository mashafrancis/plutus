import { describe, expect, it } from "vitest"
import { formatCurrency, setAmountPreferences, splitFigures } from "./format"

const figures = (text: string) => splitFigures(text).filter((part) => part.figure).map((part) => part.text)

describe("splitFigures", () => {
	it("marks dollar amounts and leaves the surrounding words", () => {
		expect(splitFigures("of $1,200.50 left")).toEqual([
			{ text: "of ", figure: false },
			{ text: "$1,200.50", figure: true },
			{ text: " left", figure: false },
		])
	})

	it("marks the default KES amount, including the no-break space", () => {
		const amount = formatCurrency(45000.5, "KES")
		expect(amount.startsWith("KES")).toBe(true)
		expect(figures(`Sets opening balance to ${amount} if the account is empty.`)).toEqual([amount])
	})

	it("marks prefixed currency symbols", () => {
		expect(figures(formatCurrency(45000.5, "CAD"))).toEqual([formatCurrency(45000.5, "CAD")])
		expect(figures(formatCurrency(45000.5, "INR"))).toEqual([formatCurrency(45000.5, "INR")])
		expect(figures(formatCurrency(45000.5, "CHF"))).toEqual([formatCurrency(45000.5, "CHF")])
		expect(figures(formatCurrency(45000.5, "BRL"))).toEqual([formatCurrency(45000.5, "BRL")])
	})

	it("keeps an ASCII or unicode minus with the amount", () => {
		expect(figures("Net -$1,200.00 this week")).toEqual(["-$1,200.00"])
		expect(figures("Net −$1,200.00 this week")).toEqual(["−$1,200.00"])
		expect(figures(`Net ${formatCurrency(-1200, "KES")} this week`)).toEqual([formatCurrency(-1200, "KES")])
	})

	it("marks percents and ignores bare decimals in prose", () => {
		expect(figures("12.5% of income")).toEqual(["12.5%"])
		expect(figures("Evaluate expressions such as 12 + 4.50 in amount fields")).toEqual([])
		expect(figures("Last 30 days")).toEqual([])
	})

	it("marks privacy-masked digits", () => {
		setAmountPreferences({ privacyMode: true })
		try {
			expect(figures(formatCurrency(1250.5, "USD"))).toEqual(["$•,•••.••"])
			expect(figures(`Balance ${formatCurrency(45000.5, "KES")}`)).toEqual([formatCurrency(45000.5, "KES")])
		} finally {
			setAmountPreferences({ privacyMode: false })
		}
	})
})
