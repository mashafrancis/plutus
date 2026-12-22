/**
 * ElectricSQL live sync through the same-origin shape proxy.
 *
 * Requests go to `/v1/shape` on the page origin so the session cookie is sent
 * and the browser applies no cross-origin credential rules. The dev server
 * proxies that path to the Electric sync worker.
 */
import {
  ShapeStream,
  isChangeMessage,
  isControlMessage,
  snakeCamelMapper,
  type Message,
  type Row,
} from "@electric-sql/client";

const configuredUrl =
  import.meta.env.VITE_ELECTRIC_URL?.trim() || import.meta.env.VITE_ELECTRIC_SYNC_URL?.trim() || "";

export type SyncState = "idle" | "connecting" | "syncing" | "synced" | "error";

interface SyncStatus {
  state: SyncState;
  error: string | null;
  lastSync: number | null;
}

export type SupportedTable =
  | "categories"
  | "accounts"
  | "transactions"
  | "subscriptions"
  | "investments"
  | "investment_snapshots"
  | "goals"
  | "notifications"
  | "activities"
  | "user_profiles"
  | "user_settings"
  | "budgets"
  | "quick_add_templates"
  | "exchange_rates";

interface ShapeEntry {
  readonly stream: ShapeStream<Row>;
  readonly abort: AbortController;
  readonly rows: Map<string, Row>;
  readonly listeners: Set<(rows: Row[]) => void>;
  ready: boolean;
}

const syncStatuses = new Map<string, SyncStatus>();
const shapes = new Map<string, ShapeEntry>();

const numericFields = new Set([
  "balance",
  "amount",
  "convertedAmount",
  "quantity",
  "purchasePrice",
  "currentPrice",
  "targetAmount",
  "currentAmount",
  "notifyDaysBefore",
  "dashboardDateRange",
  "onboardingStep",
  "price",
  "totalValue",
  "rate",
]);

const booleanFields = new Set([
  "isArchived",
  "isDefault",
  "autoRenew",
  "isCompleted",
  "isRead",
  "notificationsEnabled",
  "emailNotifications",
  "onboardingCompleted",
]);

export const normalizeRow = (row: Row): Row => {
  const normalized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    if (value === null || value === undefined) {
      normalized[key] = value ?? null;
    } else if (numericFields.has(key)) {
      const number = Number(value);
      normalized[key] = Number.isFinite(number) ? number : 0;
    } else if (booleanFields.has(key)) {
      normalized[key] =
        value === true || value === "true" || value === "t" || value === 1 || value === "1";
    } else if (
      typeof value === "string" &&
      /At$|Date$/.test(key) &&
      /^\d{4}-\d{2}-\d{2} /.test(value)
    ) {
      normalized[key] = new Date(value.replace(" ", "T")).toISOString();
    } else {
      normalized[key] = value;
    }
  }
  return normalized as Row;
};

/**
 * Shape requests use the same-origin `/v1/shape` proxy, which is available
 * unless the configuration explicitly disables it with `off`.
 */
const UNAVAILABLE_KEY = "plutus-electric-unavailable";

const readUnavailable = (): boolean => {
  try {
    return sessionStorage.getItem(UNAVAILABLE_KEY) === "1";
  } catch {
    return false;
  }
};

let unavailable = typeof sessionStorage === "undefined" ? false : readUnavailable();

export const isElectricAvailable = (): boolean =>
  configuredUrl.toLowerCase() !== "off" && !unavailable;

export const getSyncStatus = (table: string): SyncStatus =>
  syncStatuses.get(table) ?? { state: "idle", error: null, lastSync: null };

const updateSyncStatus = (table: string, partial: Partial<SyncStatus>): void => {
  syncStatuses.set(table, { ...getSyncStatus(table), ...partial });
};

const shapeUrl = (): string => {
  const origin = typeof window === "undefined" ? "http://localhost" : window.location.origin;
  return new URL("/v1/shape", origin).toString();
};

const publish = (entry: ShapeEntry): void => {
  const rows = Array.from(entry.rows.values());
  for (const listener of entry.listeners) listener(rows);
};

const createShape = (table: SupportedTable): ShapeEntry => {
  const abort = new AbortController();
  const rows = new Map<string, Row>();
  const listeners = new Set<(rows: Row[]) => void>();

  const stream = new ShapeStream<Row>({
    url: shapeUrl(),
    params: { table, replica: "full" },
    columnMapper: snakeCamelMapper(),
    signal: abort.signal,
    fetchClient: async (input, init) => {
      if (unavailable) {
        abort.abort();
        throw new DOMException("Electric sync is unavailable", "AbortError");
      }
      const response = await fetch(input, { ...init, credentials: "include" });
      const disabled = response.headers.get("X-Plutus-Sync") === "disabled";
      if (disabled || response.status === 503) {
        unavailable = true;
        if (disabled) {
          try {
            sessionStorage.setItem(UNAVAILABLE_KEY, "1");
          } catch {
            // Storage can be blocked. The in-memory flag still stops this page.
          }
        }
        stopAllSync();
        throw new DOMException("Electric sync is unavailable", "AbortError");
      }
      return response;
    },
    onError: (error) => {
      updateSyncStatus(table, {
        state: "error",
        error: error instanceof Error ? error.message : String(error),
      });
      // Stop this stream after its retries fail. Page data continues to
      // load through the REST API.
    },
  });

  const entry: ShapeEntry = { stream, abort, rows, listeners, ready: false };
  updateSyncStatus(table, { state: "connecting", error: null });

  stream.subscribe(
    (messages: Message<Row>[]) => {
      let changed = false;
      let upToDate = false;
      for (const message of messages) {
        if (isControlMessage(message)) {
          if (message.headers.control === "must-refetch") {
            rows.clear();
            entry.ready = false;
          }
          if (message.headers.control === "up-to-date") upToDate = true;
          continue;
        }
        if (!isChangeMessage(message)) continue;
        if (message.headers.operation === "delete") {
          rows.delete(message.key);
        } else {
          const previous = rows.get(message.key) ?? {};
          rows.set(message.key, normalizeRow({ ...previous, ...message.value }));
        }
        changed = true;
      }

      if (upToDate) {
        entry.ready = true;
        updateSyncStatus(table, { state: "synced", lastSync: Date.now(), error: null });
      }
      if (entry.ready && (changed || upToDate)) publish(entry);
    },
    (error) => {
      updateSyncStatus(table, {
        state: "error",
        error: error instanceof Error ? error.message : String(error),
      });
    },
  );

  shapes.set(table, entry);
  return entry;
};

/**
 * Subscribes to a table's shape. The listener receives every row once the
 * initial snapshot is complete, including an empty snapshot. The returned
 * function removes the listener and stops the stream when nobody listens.
 */
export const startShapeSync = <T extends Row>(
  table: SupportedTable,
  onData?: (data: T[]) => void,
): (() => void) => {
  if (!isElectricAvailable()) return () => {};

  const entry = shapes.get(table) ?? createShape(table);
  const listener = onData as ((rows: Row[]) => void) | undefined;
  if (listener) {
    entry.listeners.add(listener);
    if (entry.ready) listener(Array.from(entry.rows.values()));
  }

  let stopped = false;
  return () => {
    if (stopped) return;
    stopped = true;
    if (listener) entry.listeners.delete(listener);
    if (entry.listeners.size === 0) stopShapeSync(table);
  };
};

export const stopShapeSync = (table: SupportedTable): void => {
  const entry = shapes.get(table);
  if (!entry) return;
  entry.abort.abort();
  entry.stream.unsubscribeAll();
  shapes.delete(table);
  updateSyncStatus(table, { state: "idle" });
};

export const getShapeData = <T extends Row>(table: SupportedTable): T[] | null => {
  const entry = shapes.get(table);
  if (!entry?.ready) return null;
  return Array.from(entry.rows.values()) as T[];
};

export const stopAllSync = (): void => {
  for (const table of Array.from(shapes.keys())) stopShapeSync(table as SupportedTable);
};

/** Emits the current rows whenever the shape changes after its initial snapshot. */
export const shapeChanges = <T extends Row>(
  table: SupportedTable,
  emit: (rows: T[]) => void,
): (() => void) => startShapeSync<T>(table, emit);
