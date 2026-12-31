import { spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

import { chromium, type Browser, type Page } from "playwright";

import { fixtureAccountId, populatedFixture } from "./audit-responsive-fixtures";

const WEB_ROOT = join(import.meta.dirname, "..");
const PORT = Number(process.env.MEASURE_PORT ?? 4188);
const BASE = `http://localhost:${PORT}`;
const OUT = process.env.MEASURE_OUT ?? join(WEB_ROOT, "../../.audit-speed");
const API_DELAY_MS = Number(process.env.MEASURE_API_DELAY_MS ?? 400);
const TX_COUNT = Number(process.env.MEASURE_TX_COUNT ?? 500);
const LABEL = process.env.MEASURE_LABEL ?? "run";

const ACCOUNT_ID = fixtureAccountId;
const CATEGORY_ID = "22222222-2222-4222-8222-222222222222";

type RequestLog = {
  readonly method: string;
  readonly path: string;
  readonly startMs: number;
  readonly endMs: number;
};

type ScenarioResult = Record<string, number | string | boolean | null>;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const waitFor = async (url: string): Promise<void> => {
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Preview is still starting.
    }
    await sleep(250);
  }
  throw new Error(`server did not start at ${url}`);
};

const startPreview = async (): Promise<ChildProcess> => {
  try {
    const response = await fetch(`${BASE}/`);
    if (response.ok) throw new Error(`port ${PORT} is already serving`);
  } catch (error) {
    if (error instanceof Error && error.message.includes("already serving")) throw error;
  }
  const child = spawn(
    "bunx",
    ["vite", "preview", "--port", String(PORT), "--strictPort", "--host", "localhost"],
    { cwd: WEB_ROOT, stdio: "ignore" },
  );
  await waitFor(`${BASE}/`);
  if (child.exitCode !== null) throw new Error("preview exited");
  return child;
};

const transactions = (count: number) =>
  Array.from({ length: count }, (_, index) => {
    const day = String((index % 28) + 1).padStart(2, "0");
    return {
      id: `33333333-3333-4333-8333-${String(index).padStart(12, "0")}`,
      accountId: ACCOUNT_ID,
      categoryId: CATEGORY_ID,
      type: index % 7 === 0 ? "income" : "expense",
      amount: 100 + index,
      currency: "KES",
      convertedAmount: 100 + index,
      description:
        index === 0 ? "Neighborhood supermarket weekly shop" : `Merchant ${index} coffee`,
      date: `2026-12-${day}T12:00:00.000Z`,
      subscriptionId: null,
      toAccountId: null,
      notes: null,
    };
  });

type MockState = {
  settings: Record<string, unknown>;
  transactions: ReturnType<typeof transactions>;
  deleted?: ReturnType<typeof transactions>;
};

const fixtureBody = (
  state: MockState,
  path: string,
  search: string,
  method: string,
  payload: unknown,
): unknown => {
  if (path.startsWith("/api/user/settings")) {
    if (method !== "GET" && payload && typeof payload === "object") {
      state.settings = { ...state.settings, ...(payload as Record<string, unknown>) };
    }
    return { settings: state.settings };
  }
  if (path === "/api/transactions" || path.startsWith("/api/transactions?")) {
    if (method === "POST" && payload && typeof payload === "object") {
      const created = {
        ...state.transactions[0],
        ...(payload as Record<string, unknown>),
        id: "99999999-9999-4999-8999-999999999999",
      };
      state.transactions = [created, ...state.transactions];
      return { transaction: created };
    }
    const params = new URLSearchParams(search);
    const offset = Math.max(0, Number(params.get("offset") ?? 0));
    const limit = Math.min(
      Number(params.get("limit") ?? state.transactions.length),
      state.transactions.length,
    );
    return {
      transactions: state.transactions.slice(offset, offset + limit),
      total: state.transactions.length,
    };
  }
  if (path.startsWith("/api/transactions/") && method === "DELETE") {
    const id = path.slice("/api/transactions/".length);
    const removed = state.transactions.find((row) => row.id === id);
    if (removed) state.deleted = [...(state.deleted ?? []), removed];
    state.transactions = state.transactions.filter((row) => row.id !== id);
    return { success: true };
  }
  if (path.startsWith("/api/transactions/") && path.endsWith("/restore") && method === "POST") {
    const id = path.slice("/api/transactions/".length, -"/restore".length);
    const restored = (state.deleted ?? []).find((row) => row.id === id);
    if (restored) {
      state.deleted = (state.deleted ?? []).filter((row) => row.id !== id);
      state.transactions = [restored, ...state.transactions];
    }
    return { success: true };
  }
  if (
    path.startsWith("/api/transactions/") &&
    !path.includes("summary") &&
    !path.includes("spending") &&
    !path.includes("cashflow")
  ) {
    return { transaction: state.transactions[0] };
  }
  if (method !== "GET") {
    if (path.startsWith("/api/notifications")) return { count: 1, success: true };
    return { success: true };
  }
  return populatedFixture(path);
};

const mockApi = async (
  page: Page,
  log: RequestLog[],
  txCount: number,
  delayMs: number,
): Promise<void> => {
  const started = Date.now();
  const settingsFixture = populatedFixture("/api/user/settings") as {
    settings: Record<string, unknown>;
  };
  const state: MockState = {
    settings: { ...settingsFixture.settings },
    transactions: transactions(txCount),
  };
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const startMs = Date.now() - started;
    let payload: unknown = null;
    try {
      payload = request.postDataJSON();
    } catch {
      payload = null;
    }
    await sleep(delayMs);
    const body = fixtureBody(state, url.pathname, url.search, request.method(), payload);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
    log.push({
      method: request.method(),
      path: `${url.pathname}${url.search}`,
      startMs,
      endMs: Date.now() - started,
    });
  });
  await page.route("**/v1/shape**", async (route) => {
    await route.fulfill({
      status: 503,
      headers: { "X-Plutus-Sync": "disabled" },
      body: "",
    });
  });
};

const throttlePhone = async (page: Page): Promise<void> => {
  const client = await page.context().newCDPSession(page);
  await client.send("Network.emulateNetworkConditions", {
    offline: false,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8,
    latency: 150,
  });
  await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
};

const installCls = async (page: Page): Promise<void> => {
  await page.addInitScript(() => {
    const state = { cls: 0 };
    (window as unknown as { __cls: { cls: number } }).__cls = state;
    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          const shift = entry as PerformanceEntry & { hadRecentInput?: boolean; value?: number };
          if (!shift.hadRecentInput) state.cls += shift.value ?? 0;
        }
      });
      observer.observe({ type: "layout-shift", buffered: true });
    } catch {
      // Layout Instability API is missing.
    }
  });
};

const readCls = (page: Page) =>
  page.evaluate(() => (window as unknown as { __cls?: { cls: number } }).__cls?.cls ?? 0);

const headingVisible = (page: Page, title: string) =>
  page.getByRole("heading", { name: title, exact: true }).first();

const waitForHeading = async (page: Page, title: string, timeout = 30000) => {
  await headingVisible(page, title).waitFor({ state: "visible", timeout });
};

const LOADED_TEXT: Record<string, string> = {
  "/dashboard": "128,450.55",
  "/transactions": "Merchant 27 coffee",
  "/accounts": "Everyday checking with a very long account name",
  [`/accounts/${ACCOUNT_ID}`]: "128,450.55",
  "/insights": "December 2026",
  "/budgets": "17,550",
  "/categories": "Groceries",
  "/quick-add": "No Quick Add templates yet",
  "/subscriptions": "Cloud storage",
  "/investments": "World equity ETF",
  "/goals": "40,000",
  "/settings": "Base Currency",
};

const waitForLoaded = async (page: Page, path: string, timeout = 30000) => {
  const text = LOADED_TEXT[path];
  if (!text) return;
  await page.getByText(text, { exact: false }).first().waitFor({ state: "visible", timeout });
};

const bundleTable = () => {
  const assets = join(WEB_ROOT, "dist/assets");
  const files = readdirSync(assets).filter((name) => name.endsWith(".js") || name.endsWith(".css"));
  return files
    .map((name) => {
      const buf = readFileSync(join(assets, name));
      return { name, bytes: buf.length, gzip: gzipSync(buf).length };
    })
    .sort((a, b) => b.gzip - a.gzip);
};

const duplicateFetches = (log: RequestLog[]) => {
  const counts = new Map<string, number>();
  for (const entry of log) {
    if (entry.method !== "GET") continue;
    counts.set(entry.path, (counts.get(entry.path) ?? 0) + 1);
  }
  return Object.fromEntries([...counts.entries()].filter(([, count]) => count > 1));
};

const waterfall = (log: RequestLog[], paths: string[]) => {
  const hits = log.filter((entry) => paths.some((path) => entry.path.startsWith(path)));
  if (hits.length === 0)
    return { firstStartMs: null, lastEndMs: null, spanMs: null, starts: [] as number[] };
  const starts = hits.map((entry) => entry.startMs);
  const firstStartMs = Math.min(...starts);
  const lastEndMs = Math.max(...hits.map((entry) => entry.endMs));
  return { firstStartMs, lastEndMs, spanMs: lastEndMs - firstStartMs, starts };
};

async function withPage(
  browser: Browser,
  options: { width: number; height: number; phone: boolean; txCount: number },
  run: (page: Page, log: RequestLog[]) => Promise<ScenarioResult>,
): Promise<ScenarioResult> {
  const context = await browser.newContext({
    viewport: { width: options.width, height: options.height },
    deviceScaleFactor: options.phone ? 2 : 1,
    isMobile: options.phone,
    hasTouch: options.phone,
  });
  const page = await context.newPage();
  const log: RequestLog[] = [];
  await installCls(page);
  await mockApi(page, log, options.txCount, API_DELAY_MS);
  if (options.phone) await throttlePhone(page);
  try {
    const result = await run(page, log);
    return { ...result, cls: await readCls(page) };
  } finally {
    await context.close();
  }
}

const measureColdOpen = (browser: Browser) =>
  withPage(
    browser,
    { width: 390, height: 844, phone: true, txCount: TX_COUNT },
    async (page, log) => {
      const t0 = Date.now();
      await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
      await waitForHeading(page, "Dashboard");
      await waitForLoaded(page, "/dashboard");
      const readyMs = Date.now() - t0;
      const settings = log.filter((entry) => entry.path.startsWith("/api/user/settings"));
      const dash = waterfall(log, [
        "/api/user/settings",
        "/api/dashboard/",
        "/api/accounts",
        "/api/categories",
        "/api/transactions",
        "/api/quick-add",
      ]);
      return {
        coldOpenMs: readyMs,
        settingsFetches: settings.length,
        dashboardWaterfallSpanMs: dash.spanMs,
        dashboardFirstRequestMs: dash.firstStartMs,
        duplicateGets: JSON.stringify(duplicateFetches(log)),
        requestCount: log.length,
      };
    },
  );

const measureWarmOpen = (browser: Browser) =>
  withPage(browser, { width: 390, height: 844, phone: true, txCount: TX_COUNT }, async (page) => {
    await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
    await waitForHeading(page, "Dashboard");
    await waitForLoaded(page, "/dashboard");
    const t0 = Date.now();
    await page.reload({ waitUntil: "domcontentloaded" });
    await waitForHeading(page, "Dashboard");
    await waitForLoaded(page, "/dashboard");
    return { warmOpenMs: Date.now() - t0 };
  });

const measureTabSwitch = (browser: Browser) =>
  withPage(browser, { width: 390, height: 844, phone: true, txCount: TX_COUNT }, async (page) => {
    await page.goto(`${BASE}/dashboard`, { waitUntil: "domcontentloaded" });
    await waitForHeading(page, "Dashboard");
    await waitForLoaded(page, "/dashboard");
    const t0 = Date.now();
    await page.locator('nav[aria-label="Primary"] a[href="/transactions"]').click();
    const stayedOnDashboard = await headingVisible(page, "Dashboard")
      .isVisible()
      .catch(() => false);
    await waitForHeading(page, "Transactions");
    await waitForLoaded(page, "/transactions");
    const firstSwitchMs = Date.now() - t0;
    await page.locator('nav[aria-label="Primary"] a[href="/dashboard"]').click();
    await waitForHeading(page, "Dashboard");
    await waitForLoaded(page, "/dashboard");
    const t1 = Date.now();
    await page.locator('nav[aria-label="Primary"] a[href="/transactions"]').click();
    await waitForHeading(page, "Transactions");
    await waitForLoaded(page, "/transactions");
    return {
      tabSwitchMs: firstSwitchMs,
      cachedTabSwitchMs: Date.now() - t1,
      oldPageVisibleDuringSwitch: stayedOnDashboard,
    };
  });

const measureSave = (browser: Browser) =>
  withPage(browser, { width: 390, height: 844, phone: true, txCount: TX_COUNT }, async (page) => {
    await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
    await waitForHeading(page, "Transactions");
    await page.getByRole("button", { name: "Add Transaction" }).click();
    await page.locator('input[name="amount"]').fill("12.50");
    await page.locator('select[name="categoryId"]').selectOption(CATEGORY_ID);
    await page.locator('input[name="description"]').fill("Speed check");
    const t0 = Date.now();
    await page.getByRole("button", { name: "Add Transaction" }).last().click();
    await page
      .getByRole("heading", { name: "Add Transaction" })
      .waitFor({ state: "hidden", timeout: 15000 });
    return { saveMs: Date.now() - t0 };
  });

const measureSettings = (browser: Browser) =>
  withPage(browser, { width: 390, height: 844, phone: true, txCount: 20 }, async (page) => {
    await page.goto(`${BASE}/settings`, { waitUntil: "domcontentloaded" });
    await waitForHeading(page, "Settings");
    const toggle = page.locator("#notifications");
    await toggle.waitFor({ state: "visible" });
    const t0 = Date.now();
    await toggle.click();
    await page.getByText("Notifications disabled").waitFor({ timeout: 15000 });
    return { settingsToggleSettledMs: Date.now() - t0 };
  });

const measureDelete = (browser: Browser) =>
  withPage(browser, { width: 1280, height: 800, phone: false, txCount: 20 }, async (page) => {
    await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
    await waitForHeading(page, "Transactions");
    const firstRow = page.locator('[aria-label^="Edit "]').first();
    await firstRow.waitFor();
    const rowLabel = (await firstRow.getAttribute("aria-label")) ?? "";
    const rowText = rowLabel.replace(/^Edit /, "");
    await page.getByRole("button", { name: "Transaction options" }).first().click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("button", { name: "Delete", exact: true });
    const dialogShown = await confirm.isVisible().catch(() => false);
    const t0 = Date.now();
    if (dialogShown) await confirm.click();
    await page
      .getByText(rowText, { exact: true })
      .first()
      .waitFor({ state: "hidden", timeout: 15000 });
    return {
      deleteMs: Date.now() - t0,
      confirmDialogShown: dialogShown,
    };
  });

const measureList = (browser: Browser, txCount: number) =>
  withPage(browser, { width: 390, height: 844, phone: true, txCount }, async (page) => {
    await page.goto(`${BASE}/transactions`, { waitUntil: "domcontentloaded" });
    await waitForHeading(page, "Transactions");
    await waitForLoaded(page, "/transactions");
    const nodes = await page.evaluate(() => document.querySelectorAll("*").length);
    const search = page.locator('input[name="search"]');
    await search.waitFor();
    const t0 = Date.now();
    await search.pressSequentially("coffee", { delay: 20 });
    await page
      .getByText("Neighborhood supermarket weekly shop")
      .waitFor({ state: "detached", timeout: 15000 });
    const oldest = txCount > 500 ? `Merchant ${txCount - 1} coffee` : null;
    let oldestFound = oldest === null;
    if (oldest) {
      await search.fill("");
      await search.pressSequentially(oldest, { delay: 0 });
      oldestFound = await page
        .getByText(oldest, { exact: true })
        .first()
        .waitFor({ timeout: 15000 })
        .then(() => true)
        .catch(() => false);
    }
    return {
      [`nodes${txCount}`]: nodes,
      [`searchTypeMs${txCount}`]: Date.now() - t0,
      ...(oldest ? { [`searchFindsOldest${txCount}`]: oldestFound } : {}),
    };
  });

const measureCls = (
  browser: Browser,
  width: number,
  height: number,
  phone: boolean,
  path: string,
  title: string,
) =>
  withPage(browser, { width, height, phone, txCount: TX_COUNT }, async (page) => {
    await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
    await waitForHeading(page, title);
    await waitForLoaded(page, path);
    await sleep(500);
    return { [`cls:${path}:${width}`]: await readCls(page) };
  });

const CLS_PAGES: ReadonlyArray<readonly [string, string]> = [
  ["/dashboard", "Dashboard"],
  ["/transactions", "Transactions"],
  ["/accounts", "Accounts"],
  [`/accounts/${ACCOUNT_ID}`, "Everyday checking with a very long account name"],
  ["/insights", "Insights"],
  ["/budgets", "Budgets"],
  ["/categories", "Categories"],
  ["/quick-add", "Quick Add"],
  ["/subscriptions", "Subscriptions"],
  ["/investments", "Investments"],
  ["/goals", "Goals"],
  ["/settings", "Settings"],
];

const clsScenarios = (browser: Browser): Array<[string, () => Promise<ScenarioResult>]> =>
  CLS_PAGES.flatMap(([path, title]) => {
    const slug = path.replaceAll("/", "-").replace(/^-/, "");
    return [
      [
        `clsPhone-${slug}`,
        () => measureCls(browser, 390, 844, true, path, title),
      ],
      [
        `clsDesktop-${slug}`,
        () => measureCls(browser, 1280, 800, false, path, title),
      ],
    ] as Array<[string, () => Promise<ScenarioResult>]>;
  });

const main = async () => {
  mkdirSync(OUT, { recursive: true });
  const preview = await startPreview();
  const browser = await chromium.launch({ headless: true });
  const results: Record<string, unknown> = {
    label: LABEL,
    apiDelayMs: API_DELAY_MS,
    txCount: TX_COUNT,
    bundle: bundleTable(),
  };
  const scenarios: Array<[string, () => Promise<ScenarioResult>]> = [
    ["coldOpen", () => measureColdOpen(browser)],
    ["warmOpen", () => measureWarmOpen(browser)],
    ["tabSwitch", () => measureTabSwitch(browser)],
    ["save", () => measureSave(browser)],
    ["settings", () => measureSettings(browser)],
    ["delete", () => measureDelete(browser)],
    ["list500", () => measureList(browser, 500)],
    ["list5000", () => measureList(browser, 5000)],
    ...clsScenarios(browser),
  ];
  try {
    for (const [name, run] of scenarios) {
      try {
        results[name] = await run();
        console.error(`ok ${name}`);
      } catch (error) {
        results[name] = { error: error instanceof Error ? error.message : String(error) };
        console.error(`fail ${name}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  } finally {
    await browser.close();
    preview.kill("SIGTERM");
  }
  const outFile = join(OUT, `${LABEL}.json`);
  writeFileSync(outFile, `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 2));
  console.log(`wrote ${outFile}`);
};

await main();
