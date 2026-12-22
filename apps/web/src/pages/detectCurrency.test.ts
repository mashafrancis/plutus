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

	it.each([
		["America/Regina", "en-US", "CAD"],
		["America/St_Johns", "en-US", "CAD"],
		["America/Coral_Harbour", "en-US", "CAD"],
		["America/Bahia", "en-US", "BRL"],
		["America/Fortaleza", "en-US", "BRL"],
		["America/Detroit", "en-GB", "USD"],
		["America/Indianapolis", "en-GB", "USD"],
		["America/Louisville", "en-GB", "USD"],
		["America/Puerto_Rico", "en-GB", "USD"],
		["Europe/Busingen", "de-CH", "CHF"],
		["Europe/Vaduz", "de-CH", "CHF"],
		["Europe/Jersey", "en-GB", "GBP"],
		["Europe/Guernsey", "en-US", "GBP"],
		["Europe/Isle_of_Man", "en-US", "GBP"],
		["Atlantic/Canary", "en-US", "EUR"],
		["Asia/Nicosia", "en-US", "EUR"],
		["Asia/Urumqi", "en-US", "CNY"],
		["Indian/Christmas", "en-US", "AUD"],
		["Antarctica/Macquarie", "en-US", "AUD"],
	])("uses %s with language %s to detect %s", (timeZone, language, currency) => {
		expect(detectCurrency(timeZone, language)).toBe(currency)
	})
})
