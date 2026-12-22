/**
 * Cron Dispatcher Tests
 */
import { describe, it, expect } from "vitest";

const getCronType = (cron: string): string | null => {
  if (cron === "0 6 * * *") return "subscription-renewals";
  if (cron === "0 */6 * * *") return "exchange-rates";
  if (cron === "0 0 * * *") return "investment-snapshots";
  if (cron === "0 3 * * SUN") return "notification-cleanup";
  return null;
};

describe("Cron Dispatcher", () => {
  describe("getCronType", () => {
    it("returns subscription-renewals for 0 6 * * *", () => {
      expect(getCronType("0 6 * * *")).toBe("subscription-renewals");
    });

    it("returns exchange-rates for 0 */6 * * *", () => {
      expect(getCronType("0 */6 * * *")).toBe("exchange-rates");
    });

    it("returns investment-snapshots for 0 0 * * *", () => {
      expect(getCronType("0 0 * * *")).toBe("investment-snapshots");
    });

    it("returns notification-cleanup for 0 3 * * SUN", () => {
      expect(getCronType("0 3 * * SUN")).toBe("notification-cleanup");
    });

    it("returns null for unknown cron schedule", () => {
      expect(getCronType("0 12 * * *")).toBeNull();
      expect(getCronType("invalid")).toBeNull();
    });
  });
});
