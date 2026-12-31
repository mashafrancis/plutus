/**
 * Cron Job Dispatcher
 */
import { Effect, Redacted, pipe, Metric } from "effect";
import * as PgClient from "@effect/sql-pg/PgClient";
import { processSubscriptionRenewals } from "./subscription-renewals.js";
import { processExchangeRatesRefresh } from "./exchange-rates.js";
import { processInvestmentSnapshots } from "./investment-snapshots.js";
import { processNotificationCleanup } from "./notification-cleanup.js";
import { processBudgetAlerts } from "./budgets.js";
import { processReminders } from "./reminders.js";
import { processDeletedRowPurge } from "./purge-deleted.js";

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

const cronRuns = Metric.counter("plutus.cron.runs", { incremental: true });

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
      yield* Effect.logWarning(`Unknown cron schedule: ${cron}`);
      yield* Metric.update(
        Metric.withAttributes(cronRuns, { "cron.type": "unknown", outcome: "failure" }),
        1,
      );
      return { error: "Unknown cron schedule", cron };
    }

    yield* Effect.log(`[Cron] Running ${cronType} at ${new Date(scheduledTime).toISOString()}`);

    const PgLive = PgClient.layer({ url: Redacted.make(connectionString) });

    const runJob = <A>(
      job: Effect.Effect<A, unknown, PgClient.PgClient>,
    ): Effect.Effect<A | { _error: string }> =>
      pipe(
        job,
        Effect.provide(PgLive),
        Effect.catch((error: unknown) => Effect.succeed({ _error: String(error) })),
        Effect.tap((result) => {
          if (result && typeof result === "object") {
            const counts = Object.fromEntries(
              Object.entries(result)
                .filter(([, value]) => typeof value === "number")
                .map(([key, value]) => [`job.${key}`, value]),
            );
            if ("errors" in result && Array.isArray(result.errors)) {
              counts["job.errors"] = result.errors.length;
            }
            return Effect.annotateCurrentSpan(counts);
          }
          return Effect.void;
        }),
        Effect.withSpan(`job.${cronType}`, { attributes: { "cron.type": cronType } }),
      );

    const result = yield* (() => {
      switch (cronType) {
        case "subscription-renewals":
          return runJob(
            Effect.all({
              subscriptions: processSubscriptionRenewals,
              budgets: processBudgetAlerts,
              reminders: processReminders,
            }),
          );
        case "exchange-rates":
          return runJob(processExchangeRatesRefresh);
        case "investment-snapshots":
          return runJob(
            Effect.all({
              snapshots: processInvestmentSnapshots,
              purged: processDeletedRowPurge,
            }),
          );
        case "notification-cleanup":
          return runJob(processNotificationCleanup);
      }
    })();

    if (result && typeof result === "object" && "_error" in result) {
      yield* Effect.logError(`[Cron] ${cronType} failed:`, result._error);
      yield* Effect.annotateCurrentSpan({ "cron.type": cronType, "cron.outcome": "failure" });
      yield* Metric.update(
        Metric.withAttributes(cronRuns, { "cron.type": cronType, outcome: "failure" }),
        1,
      );
      return { success: false, cronType, error: result._error as string, scheduledTime };
    }

    yield* Effect.log(`[Cron] ${cronType} completed:`, result);
    yield* Effect.annotateCurrentSpan({ "cron.type": cronType, "cron.outcome": "success" });
    yield* Metric.update(
      Metric.withAttributes(cronRuns, { "cron.type": cronType, outcome: "success" }),
      1,
    );
    return { success: true, cronType, result, scheduledTime };
  });
