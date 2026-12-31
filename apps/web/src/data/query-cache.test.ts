import { beforeEach, describe, expect, it } from "vitest";
import {
  awaitCacheRevalidation,
  cachedQuery,
  clearQueryCache,
  flushQueryCache,
  invalidateQueries,
  peekQuery,
  queryCacheSize,
  readCachedUser,
  rememberUser,
  revalidateQuery,
  setCacheUser,
} from "./query-cache";

const installStorage = () => {
  const data = new Map<string, string>();
  const store = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() {
      return data.size;
    },
  };
  Object.defineProperty(globalThis, "localStorage", { value: store, configurable: true });
};

describe("query cache", () => {
  beforeEach(() => {
    installStorage();
    clearQueryCache();
    setCacheUser("user-a");
  });

  it("returns a cached value without calling the loader again", async () => {
    let calls = 0;
    const load = async () => {
      calls += 1;
      return { n: calls };
    };
    expect(await cachedQuery("GET /api/accounts", load)).toEqual({ n: 1 });
    expect(await cachedQuery("GET /api/accounts", load)).toEqual({ n: 1 });
    expect(calls).toBe(1);
    expect(peekQuery("GET /api/accounts")).toEqual({ n: 1 });
  });

  it("dedupes in-flight loaders for the same key", async () => {
    let calls = 0;
    const load = () =>
      new Promise<{ n: number }>((resolve) => {
        calls += 1;
        setTimeout(() => resolve({ n: calls }), 20);
      });
    const [a, b] = await Promise.all([
      cachedQuery("GET /api/dashboard/summary", load),
      cachedQuery("GET /api/dashboard/summary", load),
    ]);
    expect(a).toEqual({ n: 1 });
    expect(b).toEqual({ n: 1 });
    expect(calls).toBe(1);
  });

  it("refetches after invalidation", async () => {
    let calls = 0;
    const load = async () => {
      calls += 1;
      return calls;
    };
    expect(await cachedQuery("GET /api/transactions", load)).toBe(1);
    invalidateQueries();
    expect(await cachedQuery("GET /api/transactions", load)).toBe(2);
    expect(calls).toBe(2);
  });

  it("revalidateQuery bypasses the stored value and writes the new one", async () => {
    await cachedQuery("GET /api/user/settings", async () => ({ v: 1 }));
    const next = await revalidateQuery("GET /api/user/settings", async () => ({ v: 2 }));
    expect(next).toEqual({ v: 2 });
    expect(peekQuery("GET /api/user/settings")).toEqual({ v: 2 });
  });

  it("namespaces entries per user and wipes on user change", async () => {
    await cachedQuery("GET /api/accounts", async () => ["a"]);
    expect(queryCacheSize()).toBe(1);
    setCacheUser("user-b");
    expect(peekQuery("GET /api/accounts")).toBeUndefined();
    expect(await cachedQuery("GET /api/accounts", async () => ["b"])).toEqual(["b"]);
  });

  it("persists screen data per user and restores it after a wipe of memory", async () => {
    rememberUser({ id: "user-a", email: "a@b.c", name: "Ada", avatarUrl: null });
    await cachedQuery("GET /api/accounts", async () => [{ id: "acct" }]);
    flushQueryCache();
    const raw = localStorage.getItem("plutus:query-cache:v1");
    expect(raw).toContain("acct");
    clearQueryCache();
    localStorage.setItem("plutus:query-cache:v1", raw ?? "");
    setCacheUser("user-b");
    setCacheUser("user-a");
    expect(peekQuery("GET /api/accounts")).toEqual([{ id: "acct" }]);
    expect(readCachedUser()?.email).toBe("a@b.c");
  });

  it("revalidates a restored value once", async () => {
    rememberUser({ id: "user-a", email: "a@b.c", name: null, avatarUrl: null });
    await cachedQuery("GET /api/budgets", async () => ({ v: 1 }));
    flushQueryCache();
    const raw = localStorage.getItem("plutus:query-cache:v1") ?? "";
    clearQueryCache();
    localStorage.setItem("plutus:query-cache:v1", raw);
    setCacheUser("user-b");
    setCacheUser("user-a");
    let calls = 0;
    const load = async () => {
      calls += 1;
      return { v: 2 };
    };
    expect(await cachedQuery("GET /api/budgets", load)).toEqual({ v: 1 });
    await awaitCacheRevalidation();
    expect(calls).toBe(1);
    expect(peekQuery("GET /api/budgets")).toEqual({ v: 2 });
    expect(await cachedQuery("GET /api/budgets", load)).toEqual({ v: 2 });
    expect(calls).toBe(1);
  });

  it("drops passwords and non-screen payloads from storage", async () => {
    rememberUser({ id: "user-a", email: "a@b.c", name: null, avatarUrl: null });
    await cachedQuery("GET /api/user/settings", async () => ({ statementPassword: "secret" }));
    await cachedQuery("GET /api/export", async () => ({ file: "csv" }));
    flushQueryCache();
    const raw = localStorage.getItem("plutus:query-cache:v1") ?? "";
    expect(raw).not.toContain("secret");
    expect(raw).not.toContain("csv");
  });

  it("wipes persisted data on logout", async () => {
    rememberUser({ id: "user-a", email: "a@b.c", name: null, avatarUrl: null });
    await cachedQuery("GET /api/categories", async () => ["groceries"]);
    flushQueryCache();
    clearQueryCache();
    setCacheUser(null);
    expect(localStorage.getItem("plutus:query-cache:v1")).toBeNull();
  });
});
