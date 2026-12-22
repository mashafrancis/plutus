/**
 * Cron Job Dispatcher
 */
import { Effect, Redacted, pipe } from "effect";
import * as PgClient from "@effect/sql-pg/PgClient";
import { processSubscriptionRenewals } from "./subscription-renewals.js";
import { processExchangeRatesRefresh } from "./exchange-rates.js";
import { processInvestmentSnapshots } from "./investment-snapshots.js";
import { processNotificationCleanup } from "./notification-cleanup.js";

type CronType =
  | "subscription-renewals"
  | "exchange-rates"
  | "investment-snapshots"
  | "notification-cleanup";

export const getCronType = (cron: string): CronType | null => {
  if (cron === "0 6 * * *") return "subscription-renewals";
  if (cron === "0 */6 * * *") return "exchange-rates";
  if (cron === "0 0 * * *") return "investment-snapshots";
  if (cron === "0 3 * * SUN") return "notification-cleanup";
  return null;
};

interface CronResult {
  success: boolean;
  cronType: CronType;
  result?: unknown;
  error?: string;
  scheduledTime: number;
}

export const dispatchCronJob = (
  scheduledTime: number,
  cron: string,
  connectionString: string,
): Effect.Effect<CronResult | { error: string; cron: string }> =>
  Effect.gen(function* () {
    const cronType = getCronType(cron);

    if (!cronType) {
      console.warn(`Unknown cron schedule: ${cron}`);
      return { error: "Unknown cron schedule", cron };
    }

    console.log(`[Cron] Running ${cronType} at ${new Date(scheduledTime).toISOString()}`);

    const PgLive = PgClient.layer({ url: Redacted.make(connectionString) });

    const runJob = <A>(
      job: Effect.Effect<A, unknown, PgClient.PgClient>,
    ): Effect.Effect<A | { _error: string }> =>
      pipe(
        job,
        Effect.provide(PgLive),
        Effect.catch((error: unknown) => Effect.succeed({ _error: String(error) })),
      );

    const result = yield* (() => {
      switch (cronType) {
        case "subscription-renewals":
          return runJob(processSubscriptionRenewals);
        case "exchange-rates":
          return runJob(processExchangeRatesRefresh);
        case "investment-snapshots":
          return runJob(processInvestmentSnapshots);
        case "notification-cleanup":
          return runJob(processNotificationCleanup);
      }
    })();

    if (result && typeof result === "object" && "_error" in result) {
      console.error(`[Cron] ${cronType} failed:`, result._error);
      return { success: false, cronType, error: result._error as string, scheduledTime };
    }

    console.log(`[Cron] ${cronType} completed:`, result);
    return { success: true, cronType, result, scheduledTime };
  });
