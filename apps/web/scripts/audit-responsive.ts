import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { chromium, type Page } from "playwright";

import { emptyFixture, fixtureAccountId, populatedFixture } from "./audit-responsive-fixtures";

type Issue = {
  readonly route: string;
  readonly state: string;
  readonly width: number;
  readonly theme: string;
  readonly kind: string;
  readonly detail: string;
};

type Baseline = {
  readonly issues: number;
  readonly byKind: Readonly<Record<string, number>>;
};

const WEB_ROOT = join(import.meta.dirname, "..");
const WIDTHS = [360, 390, 430, 768, 1024, 1280] as const;
const THEMES = ["light", "dark"] as const;
const PORT = Number(process.env.AUDIT_RESPONSIVE_PORT ?? 4177);
const BASE = `http://localhost:${PORT}`;
const OUT = process.env.AUDIT_RESPONSIVE_OUT ?? join(WEB_ROOT, "../../.audit-responsive");
const BASELINE_PATH = join(import.meta.dirname, "audit-responsive.baseline.json");

const ROUTES: ReadonlyArray<{ path: string; auth: boolean }> = [
  { path: "/", auth: false },
  { path: "/login", auth: false },
  { path: "/dashboard", auth: true },
  { path: "/accounts", auth: true },
  { path: `/accounts/${fixtureAccountId}`, auth: true },
  { path: "/transactions", auth: true },
  { path: "/insights", auth: true },
  { path: "/budgets", auth: true },
  { path: "/categories", auth: true },
  { path: "/quick-add", auth: true },
  { path: "/subscriptions", auth: true },
  { path: "/investments", auth: true },
  { path: "/goals", auth: true },
  { path: "/settings", auth: true },
  { path: "/500", auth: false },
  { path: "/missing-route", auth: false },
];

const args = new Set(process.argv.slice(2));
const screenshotAll = args.has("--screenshots");
const quick = args.has("--quick");
const writeBaseline = args.has("--write-baseline");

const waitFor = async (url: string): Promise<void> => {
  for (let i = 0; i < 80; i++) {
    try {
      const response = await fetch(url);
      if (response.ok) return;
    } catch {
      // Server is still starting.
    }
    await Bun.sleep(250);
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
  const child = spawn("bun", ["run", "dev", "--", "--port", String(PORT), "--strictPort", "--host", "localhost"], {
    cwd: WEB_ROOT,
    stdio: "ignore",
    env: { ...process.env, PORT: String(PORT), HOST: "localhost" },
  });
  try {
    await waitFor(`${BASE}/`);
  } catch (error) {
    child.kill("SIGTERM");
    throw error;
  }
  if (child.exitCode !== null) throw new Error(`preview exited with ${child.exitCode}`);
  return child;
};

const mockApi = async (page: Page, signedIn: boolean, empty: boolean): Promise<void> => {
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    if (!signedIn && url.pathname === "/api/auth/me") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ user: null }),
      });
      return;
    }
    const body = empty ? emptyFixture(url.pathname) : populatedFixture(url.pathname);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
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

const inspect = async (
  page: Page,
  width: number,
): Promise<Array<{ kind: string; detail: string }>> =>
  page.evaluate((viewportWidth) => {
    const issues: Array<{ kind: string; detail: string }> = [];
    const doc = document.documentElement;
    if (doc.scrollWidth > doc.clientWidth + 1) {
      issues.push({
        kind: "horizontal-overflow",
        detail: `scrollWidth ${doc.scrollWidth} > clientWidth ${doc.clientWidth}`,
      });
    }

    const labelOf = (el: Element): string => {
      const text = (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 48);
      return `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ""}${text ? ` "${text}"` : ""}`;
    };

    const visible = (el: Element): boolean => {
      const style = getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0)
        return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    };

    const intersectsViewport = (rect: DOMRect): boolean =>
      rect.right > 0 &&
      rect.left < viewportWidth &&
      rect.bottom > 0 &&
      rect.top < window.innerHeight;

    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      if (!visible(el)) continue;
      const rect = el.getBoundingClientRect();
      if (!intersectsViewport(rect)) continue;
      if (rect.right > viewportWidth + 1 || rect.left < -1) {
        issues.push({
          kind: "viewport-overflow",
          detail: `${labelOf(el)} left ${Math.round(rect.left)} right ${Math.round(rect.right)}`,
        });
      }
    }

    if (viewportWidth <= 430) {
      const targets = document.querySelectorAll(
        "a, button, input, select, textarea, [role='button'], [role='menuitem']",
      );
      for (const el of Array.from(targets)) {
        if (!visible(el)) continue;
        const rect = el.getBoundingClientRect();
        if (rect.right <= 0 || rect.left >= viewportWidth) continue;
        if (rect.width < 44 || rect.height < 44) {
          issues.push({
            kind: "touch-target",
            detail: `${labelOf(el)} ${Math.round(rect.width)}x${Math.round(rect.height)}`,
          });
        }
      }
    }

    const wrapSelector = [
      "[data-slot='table-cell']",
      "[data-slot='table-head']",
      "[data-amount]",
      "[data-date]",
      "[data-name]",
      "[data-status]",
    ].join(",");
    for (const el of Array.from(document.querySelectorAll(wrapSelector))) {
      if (!visible(el)) continue;
      const text = (el.textContent ?? "").trim();
      if (!text) continue;
      const style = getComputedStyle(el);
      const line = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.25;
      if (el.scrollHeight > line * 1.6 && style.whiteSpace !== "nowrap") {
        issues.push({ kind: "cell-wrap", detail: `${labelOf(el)} wraps` });
      }
    }

    const skipBorder = (el: Element): boolean => {
      const tag = el.tagName.toLowerCase();
      if (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        tag === "button" ||
        tag === "td" ||
        tag === "th" ||
        tag === "tr" ||
        tag === "table" ||
        tag === "svg" ||
        tag === "img" ||
        el.getAttribute("data-slot") === "button" ||
        el.getAttribute("data-slot") === "checkbox-box"
      )
        return true;
      return false;
    };

    const hasBorder = (el: Element): boolean => {
      if (skipBorder(el)) return false;
      const style = getComputedStyle(el);
      const widths = [
        style.borderTopWidth,
        style.borderRightWidth,
        style.borderBottomWidth,
        style.borderLeftWidth,
      ];
      return widths.some((value) => Number.parseFloat(value) > 0);
    };

    for (const el of Array.from(document.body.querySelectorAll("*"))) {
      if (!visible(el) || !hasBorder(el)) continue;
      let parent = el.parentElement;
      while (parent && parent !== document.body) {
        if (hasBorder(parent)) {
          issues.push({
            kind: "nested-border",
            detail: `${labelOf(el)} inside ${labelOf(parent)}`,
          });
          break;
        }
        parent = parent.parentElement;
      }
    }

    const layered = Array.from(document.body.querySelectorAll("*")).filter((el) => {
      if (!visible(el)) return false;
      const position = getComputedStyle(el).position;
      return position === "fixed" || position === "sticky";
    });
    const clippedRect = (el: Element): DOMRect => {
      let rect = el.getBoundingClientRect();
      let parent = el.parentElement;
      while (parent) {
        const style = getComputedStyle(parent);
        const clips = [style.overflowX, style.overflowY].some(
          (value) => value === "auto" || value === "scroll" || value === "hidden" || value === "clip",
        );
        if (clips) {
          const pr = parent.getBoundingClientRect();
          const left = Math.max(rect.left, pr.left);
          const top = Math.max(rect.top, pr.top);
          const right = Math.min(rect.right, pr.right);
          const bottom = Math.min(rect.bottom, pr.bottom);
          rect = new DOMRect(left, top, Math.max(0, right - left), Math.max(0, bottom - top));
        }
        parent = parent.parentElement;
      }
      return rect;
    };

    for (let i = 0; i < layered.length; i++) {
      const a = layered[i];
      if (!a) continue;
      const ar = clippedRect(a);
      if (!intersectsViewport(ar) || ar.width === 0 || ar.height === 0) continue;
      for (let j = i + 1; j < layered.length; j++) {
        const b = layered[j];
        if (!b) continue;
        if (a.contains(b) || b.contains(a)) continue;
        const br = clippedRect(b);
        if (!intersectsViewport(br) || br.width === 0 || br.height === 0) continue;
        const overlap = !(
          ar.right <= br.left ||
          ar.left >= br.right ||
          ar.bottom <= br.top ||
          ar.top >= br.bottom
        );
        if (overlap) {
          issues.push({ kind: "fixed-overlap", detail: `${labelOf(a)} overlaps ${labelOf(b)}` });
        }
      }
    }

    return issues;
  }, width);

const slug = (value: string): string =>
  value.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "root";

const countByKind = (issues: readonly Issue[]): Record<string, number> =>
  issues.reduce<Record<string, number>>((counts, issue) => {
    counts[issue.kind] = (counts[issue.kind] ?? 0) + 1;
    return counts;
  }, {});

const readBaseline = (): Baseline | null => {
  if (!existsSync(BASELINE_PATH)) return null;
  return JSON.parse(readFileSync(BASELINE_PATH, "utf8")) as Baseline;
};

const run = async (): Promise<void> => {
  mkdirSync(OUT, { recursive: true });
  const preview = await startPreview();
  let browser: Awaited<ReturnType<typeof chromium.launch>> | undefined;
  const issues: Issue[] = [];
  const widths = quick ? ([390, 1280] as const) : WIDTHS;
  const states: Array<{ name: string; empty: boolean }> = [
    { name: "populated", empty: false },
    { name: "empty", empty: true },
  ];

  try {
    browser = await chromium.launch({ headless: true });
    for (const theme of THEMES) {
      for (const width of widths) {
        for (const route of ROUTES) {
          for (const state of states) {
            if (!route.auth && state.empty) continue;
            const page = await browser.newPage({ viewport: { width, height: 844 } });
            await mockApi(page, route.auth, state.empty);
            await page.addInitScript((nextTheme) => {
              localStorage.setItem("plutus-theme", nextTheme);
              sessionStorage.setItem("plutus-electric-unavailable", "1");
            }, theme);
            console.error(`audit ${theme} ${width} ${state.name} ${route.path}`);
            const pageErrors: string[] = [];
            page.on("pageerror", (error) => pageErrors.push(error.message));
            await page.goto(`${BASE}${route.path}`, {
              waitUntil: "domcontentloaded",
              timeout: 15000,
            });
            try {
              await page.waitForFunction(
                () => {
                  const text = document.body?.innerText ?? "";
                  const pulsing = document.querySelector("[class*='animate-pulse']");
                  return text.length > 0 && !text.includes("Loading") && pulsing === null;
                },
                undefined,
                { timeout: 8000 },
              );
            } catch {
              throw new Error(`route did not become ready: ${theme} ${width} ${state.name} ${route.path}`);
            }
            if (pageErrors.length > 0) {
              throw new Error(`page error on ${route.path}: ${pageErrors[0]}`);
            }
            await page.waitForTimeout(100);
            const found = await inspect(page, width);
            for (const issue of found) {
              issues.push({ route: route.path, state: state.name, width, theme, ...issue });
            }
            if (screenshotAll) {
              const file = join(OUT, `${slug(route.path)}-${state.name}-${width}-${theme}.png`);
              await page.screenshot({ path: file, fullPage: true });
            }
            await page.close();
          }
        }
      }
    }
  } finally {
    await browser?.close();
    preview.kill("SIGTERM");
  }

  const byKind = countByKind(issues);
  const summary = { issues: issues.length, byKind, items: issues.slice(0, 400) };
  writeFileSync(join(OUT, "report.json"), `${JSON.stringify(summary, null, 2)}\n`);
  console.log(`responsive audit: ${issues.length} issues`);
  for (const [kind, count] of Object.entries(byKind)) console.log(`${kind}: ${count}`);
  for (const issue of issues.slice(0, 40)) {
    console.error(
      `${issue.kind} ${issue.route} ${issue.state} ${issue.width} ${issue.theme} ${issue.detail}`,
    );
  }

  if (writeBaseline) {
    writeFileSync(BASELINE_PATH, `${JSON.stringify({ issues: issues.length, byKind }, null, 2)}\n`);
    process.exit(0);
  }

  const baseline = readBaseline();
  if (!baseline) {
    if (issues.length > 0) process.exit(1);
    return;
  }
  if (issues.length > baseline.issues) {
    console.error(`responsive issues rose from ${baseline.issues} to ${issues.length}`);
    process.exit(1);
  }
  for (const [kind, count] of Object.entries(byKind)) {
    const allowed = baseline.byKind[kind] ?? 0;
    if (count > allowed) {
      console.error(`${kind} rose from ${allowed} to ${count}`);
      process.exit(1);
    }
  }
  if (baseline.issues === 0 && issues.length > 0) process.exit(1);
};

await run();
