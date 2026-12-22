import { mkdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createRequire } from "node:module";

const stateDir = process.env.PLUTUS_VERIFY_STATE;
const toolsDir = process.env.PLUTUS_VERIFY_TOOLS;
if (!stateDir) {
  console.error("PLUTUS_VERIFY_STATE is required");
  process.exit(1);
}
if (!toolsDir) {
  console.error("PLUTUS_VERIFY_TOOLS is required");
  process.exit(1);
}

const require = createRequire(resolve(toolsDir, "package.json"));
const playwright = require("playwright-core");
const { chromium } = playwright;

const webUrl = process.env.PLUTUS_VERIFY_WEB_URL ?? "http://127.0.0.1:3000";
const chromePath = process.env.PLUTUS_VERIFY_CHROME ?? "/usr/local/bin/chrome";
const cookieFile = resolve(stateDir, "cookie");
const storageFile = resolve(stateDir, "storage.json");

const args = process.argv.slice(2);
const command = args.shift();

const flag = (name) => {
  const index = args.indexOf(name);
  if (index === -1) return undefined;
  return args[index + 1];
};

const launchBrowser = async () => {
  const browser = await chromium.launch({
    executablePath: chromePath,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext(
    existsSync(storageFile) ? { storageState: storageFile } : undefined,
  );
  if (existsSync(cookieFile)) {
    const sessionId = readFileSync(cookieFile, "utf8").trim();
    if (sessionId) {
      await context.addCookies([
        {
          name: "plutus_session",
          value: sessionId,
          domain: "127.0.0.1",
          path: "/",
          httpOnly: true,
          secure: false,
          sameSite: "Lax",
        },
      ]);
    }
  }
  const page = await context.newPage();
  const failures = [];
  page.on("requestfailed", (request) => {
    failures.push(`${request.failure()?.errorText ?? "failed"} ${request.url()}`);
  });
  page.on("console", (message) => {
    if (message.type() === "error") failures.push(`console: ${message.text()}`);
  });
  return { browser, context, page, failures };
};

const persist = async (context) => {
  await context.storageState({ path: storageFile });
};

const withPage = async (fn) => {
  const session = await launchBrowser();
  try {
    const current = flag("--url");
    if (current && command !== "goto") {
      await session.page.goto(current.startsWith("http") ? current : `${webUrl}${current}`, {
        waitUntil: "networkidle",
        timeout: 20000,
      });
      await session.page.waitForTimeout(800);
    }
    const result = await fn(session);
    await persist(session.context);
    return result;
  } finally {
    await session.browser.close();
  }
};

const ensureParent = (path) => {
  mkdirSync(dirname(path), { recursive: true });
};

if (command === "goto") {
  const path = args[0] ?? "/";
  await withPage(async ({ page, failures }) => {
    await page.goto(path.startsWith("http") ? path : `${webUrl}${path}`, {
      waitUntil: "networkidle",
      timeout: 20000,
    });
    await page.waitForTimeout(800);
    const text = await page.locator("body").innerText();
    console.log(`url=${page.url()}`);
    console.log(text);
    if (failures.length) {
      console.error("browser-failures:");
      for (const failure of failures) console.error(failure);
    }
  });
} else if (command === "text") {
  await withPage(async ({ page }) => {
    console.log(await page.locator("body").innerText());
  });
} else if (command === "click") {
  const role = flag("--role");
  const name = flag("--name");
  const selector = flag("--selector");
  await withPage(async ({ page }) => {
    if (selector) await page.locator(selector).click();
    else await page.getByRole(role, { name }).click();
    await page.waitForTimeout(800);
    console.log(`url=${page.url()}`);
    console.log(await page.locator("body").innerText());
  });
} else if (command === "fill") {
  const selector = flag("--selector");
  const value = flag("--value") ?? "";
  await withPage(async ({ page }) => {
    await page.locator(selector).fill(value);
    console.log(`filled ${selector}`);
  });
} else if (command === "screenshot") {
  const path = flag("--path");
  if (!path) {
    console.error("--path is required");
    process.exit(1);
  }
  await withPage(async ({ page }) => {
    ensureParent(path);
    await page.screenshot({ path, fullPage: true });
    console.log(path);
  });
} else if (command === "snapshot") {
  const path = flag("--path");
  if (!path) {
    console.error("--path is required");
    process.exit(1);
  }
  await withPage(async ({ page }) => {
    ensureParent(path);
    const snapshot = await page.locator("body").ariaSnapshot();
    writeFileSync(path, snapshot);
    console.log(path);
  });
} else if (command === "failures") {
  await withPage(async ({ failures }) => {
    if (!failures.length) console.log("none");
    else for (const failure of failures) console.log(failure);
  });
} else {
  console.error("usage: browser.mjs goto|text|click|fill|screenshot|snapshot|failures");
  process.exit(1);
}
