type CacheEntry = {
  readonly value: unknown;
  readonly storedAt: number;
};

const entries = new Map<string, CacheEntry>();
const inflight = new Map<string, Promise<unknown>>();

let userId: string | null = null;

const namespaced = (key: string): string => `${userId ?? "anon"}:${key}`;

export const setCacheUser = (id: string | null): void => {
  if (userId === id) return;
  userId = id;
  entries.clear();
  inflight.clear();
};

export const cacheUser = (): string | null => userId;

export const peekQuery = <T>(key: string): T | undefined => {
  const hit = entries.get(namespaced(key));
  return hit === undefined ? undefined : (hit.value as T);
};

export const writeQuery = (key: string, value: unknown): void => {
  entries.set(namespaced(key), { value, storedAt: Date.now() });
};

export const cachedQuery = async <T>(key: string, load: () => Promise<T>): Promise<T> => {
  const full = namespaced(key);
  const pending = inflight.get(full);
  if (pending) return pending as Promise<T>;
  const hit = entries.get(full);
  if (hit) return hit.value as T;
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
};

export const clearQueryCache = (): void => {
  entries.clear();
  inflight.clear();
};

export const queryCacheSize = (): number => entries.size;
