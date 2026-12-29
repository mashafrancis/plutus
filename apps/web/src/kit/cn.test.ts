import { describe, expect, it } from "vitest"
import { cn } from "./cn"

describe("cn", () => {
	it("keeps ramp sizes beside text colors", () => {
		expect(cn("text-muted-foreground text-body")).toBe("text-muted-foreground text-body")
		expect(cn("text-muted-foreground text-caption")).toBe("text-muted-foreground text-caption")
		expect(cn("text-kpi", "text-chart-2")).toBe("text-kpi text-chart-2")
		expect(cn("text-caption", "bg-primary text-primary-foreground")).toBe(
			"text-caption bg-primary text-primary-foreground",
		)
	})

	it("still lets a later size replace an earlier size", () => {
		expect(cn("text-sm", "text-body")).toBe("text-body")
		expect(cn("text-kpi", "text-sm")).toBe("text-sm")
	})
})
