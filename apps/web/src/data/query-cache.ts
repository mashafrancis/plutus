type CacheEntry = {
  readonly value: unknown;
  readonly storedAt: number;
};

export type CachedUser = {
  readonly id: string;
  readonly email: string;
  readonly name: string | null;
  readonly avatarUrl: string | null;
};

type PersistBlob = {
  readonly version: 1;
  readonly user: CachedUser;
  readonly entries: Record<string, unknown>;
};

const STORAGE_KEY = "plutus:query-cache:v1";
const PERSIST_PREFIXES = [
  "GET /api/dashboard",
  "GET /api/transactions",
  "GET /api/accounts",
  "GET /api/budgets",
  "GET /api/goals",
  "GET /api/subscriptions",
  "GET /api/investments",
  "GET /api/insights",
  "GET /api/categories",
  "GET /api/user/settings",
  "GET /api/quick-add",
];

const entries = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();
const fresh = new Set<string>();

let userId: string | null = null;
let cachedUser: CachedUser | null = null;
let staleGeneration = 0;
let persistTimer: ReturnType<typeof setTimeout> | undefined;

const namespaced = (key: string): string => `${userId ?? "anon"}:${key}`;

const storage = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};

const containsSecret = (value: unknown): boolean => {
  if (Array.isArray(value)) return value.some(containsSecret);
  if (value === null || typeof value !== "object") return false;
  for (const [key, child] of Object.entries(value)) {
    if (/password|token|secret|authorization/i.test(key)) return true;
    if (containsSecret(child)) return true;
  }
  return false;
};

const canPersist = (key: string, value: unknown): boolean =>
  PERSIST_PREFIXES.some((prefix) => key.startsWith(prefix)) && !containsSecret(value);

const readBlob = (): PersistBlob | null => {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PersistBlob;
    if (parsed?.version !== 1 || !parsed.user?.id || typeof parsed.entries !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
};

const writeBlob = (): void => {
  const store = storage();
  if (!store || !cachedUser) return;
  const persisted: Record<string, unknown> = {};
  const scope = `${cachedUser.id}:`;
  for (const [key, entry] of entries) {
    if (!key.startsWith(scope)) continue;
    const bare = key.slice(scope.length);
    if (canPersist(bare, entry.value)) persisted[bare] = entry.value;
  }
  const blob: PersistBlob = { version: 1, user: cachedUser, entries: persisted };
  try {
    store.setItem(STORAGE_KEY, JSON.stringify(blob));
  } catch {
    // Quota or private mode. The in-memory cache still works.
  }
};

const schedulePersist = (): void => {
  if (typeof setTimeout !== "function") {
    writeBlob();
    return;
  }
  if (persistTimer) clearTimeout(persistTimer);
  persistTimer = setTimeout(() => {
    persistTimer = undefined;
    writeBlob();
  }, 40);
};

const wipePersist = (): void => {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = undefined;
  }
  cachedUser = null;
  try {
    storage()?.removeItem(STORAGE_KEY);
  } catch {
    // Ignore storage failures.
  }
};

const hydrate = (id: string): void => {
  const blob = readBlob();
  if (!blob || blob.user.id !== id) return;
  cachedUser = blob.user;
  for (const [key, value] of Object.entries(blob.entries)) {
    if (!canPersist(key, value)) continue;
    entries.set(`${id}:${key}`, { value, storedAt: Date.now() });
  }
};

const restore = (): void => {
  const blob = readBlob();
  if (!blob) return;
  userId = blob.user.id;
  hydrate(blob.user.id);
};

restore();

export const readCachedUser = (): CachedUser | null => cachedUser ?? readBlob()?.user ?? null;

export const rememberUser = (user: CachedUser): void => {
  cachedUser = user;
  schedulePersist();
};

export const setCacheUser = (id: string | null): void => {
  if (userId === id) return;
  userId = id;
  entries.clear();
  inflight.clear();
  fresh.clear();
  if (id) hydrate(id);
  else wipePersist();
};

export const cacheUser = (): string | null => userId;

export const peekQuery = <T>(key: string): T | undefined => {
  const hit = entries.get(namespaced(key));
  return hit === undefined ? undefined : (hit.value as T);
};

export const writeQuery = (key: string, value: unknown): void => {
  const full = namespaced(key);
  entries.set(full, { value, storedAt: Date.now() });
  fresh.add(full);
  if (userId && canPersist(key, value)) schedulePersist();
};

export const cacheGeneration = (): number => staleGeneration;

export const awaitCacheRevalidation = async (): Promise<void> => {
  await Promise.allSettled(inflight.values());
};

export const cachedQuery = async <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const full = namespaced(key);
  const pending = inflight.get(full);
  if (pending) return pending as Promise<T>;
  const hit = entries.get(full);
  if (hit && fresh.has(full)) return hit.value as T;
  if (hit) {
    staleGeneration += 1;
    void revalidateQuery(key, load).catch(() => hit.value as T);
    return hit.value as T;
  }
  const run = load()
    .then((value) => {
      if (namespaced(key) === full) writeQuery(key, value);
      return value;
    })
    .finally(() => {
      if (inflight.get(full) === run) inflight.delete(full);
    });
  inflight.set(full, run);
  return run;
};

export const revalidateQuery = async <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const full = namespaced(key);
  const pending = inflight.get(full);
  if (pending) return pending as Promise<T>;
  const run = load()
    .then((value) => {
      if (namespaced(key) === full) writeQuery(key, value);
      return value;
    })
    .finally(() => {
      if (inflight.get(full) === run) inflight.delete(full);
    });
  inflight.set(full, run);
  return run;
};

export const invalidateQueries = (): void => {
  const scope = `${userId ?? "anon"}:`;
  for (const key of entries.keys()) {
    if (key.startsWith(scope)) entries.delete(key);
  }
  for (const key of inflight.keys()) {
    if (key.startsWith(scope)) inflight.delete(key);
  }
  for (const key of fresh) {
    if (key.startsWith(scope)) fresh.delete(key);
  }
  schedulePersist();
};

export const clearQueryCache = (): void => {
  entries.clear();
  inflight.clear();
  fresh.clear();
  wipePersist();
};

export const queryKeys = (): ReadonlyArray<string> => {
  const scope = `${userId ?? "anon"}:`;
  return [...entries.keys()].filter((key) => key.startsWith(scope)).map((key) => key.slice(scope.length));
};

export const dropQuery = (key: string): void => {
  const full = namespaced(key);
  entries.delete(full);
  fresh.delete(full);
  schedulePersist();
};

export const queryCacheSize = (): number => entries.size;

export const flushQueryCache = (): void => {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = undefined;
  }
  writeBlob();
};
