/**
 * Notification Cleanup Cron Job
 *
 * Runs at 0 3 * * SUN (3 AM every Sunday)
 * Prunes old read notifications (> 30 days).
 */
import { Effect } from "effect";
import * as PgClient from "@effect/sql-pg/PgClient";

const RETENTION_DAYS = 30;

export const processNotificationCleanup = Effect.gen(function* () {
  const sql = yield* PgClient.PgClient;
  const cutoffDate = new Date();
  cutoffDate.setDate(cutoffDate.getDate() - RETENTION_DAYS);

  const countResult = yield* sql`
		SELECT COUNT(*) as count
		FROM notifications
		WHERE is_read = true AND created_at < ${cutoffDate.toISOString()}
	`.pipe(Effect.mapError((e) => new Error(`Failed to count old notifications: ${String(e)}`)));

  const countToDelete = Number(countResult[0]?.count ?? 0);

  if (countToDelete > 0) {
    yield* sql`
			DELETE FROM notifications
			WHERE is_read = true AND created_at < ${cutoffDate.toISOString()}
		`.pipe(Effect.mapError((e) => new Error(`Failed to delete old notifications: ${String(e)}`)));
  }

  return {
    deleted: countToDelete,
    retentionDays: RETENTION_DAYS,
    cutoffDate: cutoffDate.toISOString(),
  };
});
