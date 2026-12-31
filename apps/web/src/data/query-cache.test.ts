import { beforeEach, describe, expect, it } from "vitest";
import {
  cachedQuery,
  clearQueryCache,
  invalidateQueries,
  peekQuery,
  queryCacheSize,
  revalidateQuery,
  setCacheUser,
} from "./query-cache";

describe("query cache", () => {
  beforeEach(() => {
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
});
