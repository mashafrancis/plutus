import { describe, expect, it } from "vitest"
import { detectCurrency } from "./Settings"

describe("detectCurrency", () => {
	it("uses the Nairobi timezone when the browser language is en-US", () => {
		expect(detectCurrency("Africa/Nairobi", "en-US")).toBe("KES")
	})

	it("uses the Toronto timezone for Canadian dollars", () => {
		expect(detectCurrency("America/Toronto", "en-US")).toBe("CAD")
	})

	it("uses euros for other European timezones", () => {
		expect(detectCurrency("Europe/Berlin", "de-DE")).toBe("EUR")
	})

	it("falls back to the language region when the timezone is unknown", () => {
		expect(detectCurrency("Etc/Unknown", "en-GB")).toBe("GBP")
	})
})
