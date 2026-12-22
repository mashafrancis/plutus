#!/usr/bin/env node
/**
 * Check statement import against the real API and a disposable Postgres database.
 *
 * Reads the Etica and Qona statement PDFs with the web app's parsers, imports
 * them through POST /api/data/import, and checks accounts, transfers, balances,
 * the investment holding, and that importing the same files again changes nothing.
 *
 * Usage: node .cursor/skills/verify-plutus/scripts/check-import.mjs [etica.pdf] [qona.pdf] [qona password]
 */
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const [eticaPdf = `${process.env.HOME}/Downloads/statement.pdf`, qonaPdf = `${process.env.HOME}/Downloads/066011_2026_12_02_07_13_15_PM.pdf`, qonaPassword = "178521"] =
  process.argv.slice(2);
const apiPort = process.env.PLUTUS_IMPORT_API_PORT ?? "8798";
const pg = {
  user: process.env.PLUTUS_VERIFY_PGUSER ?? "postgres",
  container: process.env.PLUTUS_VERIFY_PG_CONTAINER ?? "plutus-postgres-1",
  password: process.env.PLUTUS_VERIFY_PGPASSWORD ?? "postgres",
};
const db = `plutus_import_${process.pid}`;
const apiUrl = `http://127.0.0.1:${apiPort}`;

const psql = (database, sql) => {
  const result = spawnSync(
    "docker",
    ["exec", "-i", "-e", `PGPASSWORD=${pg.password}`, pg.container, "psql", "-U", pg.user, "-d", database, "-v", "ON_ERROR_STOP=1", "-Atq"],
    { encoding: "utf8", input: sql },
  );
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || `psql failed: ${sql}`);
  return result.stdout.trim();
};

const failures = [];
const check = (label, actual, expected) => {
  const pass = JSON.stringify(actual) === JSON.stringify(expected);
  console.log(`${pass ? "PASS" : "FAIL"} ${label}: ${JSON.stringify(actual)}${pass ? "" : ` (expected ${JSON.stringify(expected)})`}`);
  if (!pass) failures.push(label);
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const parseStatements = () => {
  const script = `
    import { readFileSync } from "node:fs";
    import * as pdfjs from "pdfjs-dist/legacy/build/pdf.mjs";
    import { reconstructLines } from "./src/import/lines.ts";
    import { statementTextToDraft } from "./src/import/pdf.ts";
    const read = async (file, password) => {
      const doc = await pdfjs.getDocument({ data: new Uint8Array(readFileSync(file)), password }).promise;
      const pages = [];
      for (let p = 1; p <= doc.numPages; p++) {
        const content = await (await doc.getPage(p)).getTextContent();
        pages.push(reconstructLines(content.items.filter((i) => "str" in i).map((i) => ({ str: i.str, x: i.transform[4], y: i.transform[5], width: i.width, charWidth: i.width > 0 ? i.width / Math.max(i.str.length, 1) : 4 }))));
      }
      return statementTextToDraft(pages.join("\\f"));
    };
    const etica = await read(${JSON.stringify(eticaPdf)}, "");
    const qona = await read(${JSON.stringify(qonaPdf)}, ${JSON.stringify(qonaPassword)});
    console.log(JSON.stringify({ etica, qona }));
  `;
  const result = spawnSync("bun", ["-e", script], { cwd: resolve(root, "apps/web"), encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || "Parsing failed");
  const line = result.stdout.trim().split("\n").at(-1);
  const parsed = JSON.parse(line);
  if (!parsed.etica.ok || !parsed.qona.ok) throw new Error(`Parsing failed: ${line}`);
  return { etica: parsed.etica.draft, qona: parsed.qona.draft };
};

const api = async (sessionId, path, options = {}) => {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: {
      Cookie: `plutus_session=${sessionId}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  const text = await response.text();
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {
    body = text;
  }
  return { status: response.status, body };
};

const main = async () => {
  const scratch = mkdtempSync(resolve(tmpdir(), "plutus-import-"));
  let apiProc = null;
  let createdDevVars = false;
  const devVars = resolve(root, "apps/api/.dev.vars");

  const cleanup = () => {
    if (apiProc?.pid) {
      try {
        process.kill(-apiProc.pid, "SIGTERM");
      } catch {
        // Already stopped.
      }
    }
    try {
      psql("postgres", `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${db}' AND pid <> pg_backend_pid()`);
      psql("postgres", `DROP DATABASE IF EXISTS "${db}"`);
    } catch {
      // Best-effort drop.
    }
    if (createdDevVars && existsSync(devVars)) rmSync(devVars);
    rmSync(scratch, { recursive: true, force: true });
  };
  process.on("exit", cleanup);

  try {
    for (const file of [eticaPdf, qonaPdf]) if (!existsSync(file)) throw new Error(`Missing statement ${file}`);
    const drafts = parseStatements();
    check("Etica rows parsed", drafts.etica.rows.length, 42);
    check("Qona rows parsed", drafts.qona.rows.map((row) => [row.note, row.amount, row.type]), [["SAFARICOM NOVEMBER 2026", 7500, "deposit"]]);

    psql("postgres", `CREATE DATABASE "${db}" OWNER "${pg.user}"`);
    psql(db, `CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    psql(db, (await import("node:fs")).readFileSync(resolve(root, "packages/db/migrations/0001_initial_schema.sql"), "utf8"));

    if (!existsSync(devVars)) {
      writeFileSync(devVars, "GOOGLE_CLIENT_ID=local-verify\nGOOGLE_CLIENT_SECRET=local-verify\n");
      createdDevVars = true;
    }
    const build = spawnSync("bun", ["run", "build"], { cwd: resolve(root, "apps/api"), encoding: "utf8" });
    if (build.status !== 0) throw new Error(build.stderr || build.stdout || "API build failed");

    const conn = `postgres://${pg.user}:${pg.password}@127.0.0.1:5432/${db}`;
    apiProc = spawn("bunx", ["wrangler", "dev", "--config", "wrangler.toml", "--port", apiPort, "--ip", "127.0.0.1"], {
      cwd: resolve(root, "apps/api"),
      detached: true,
      env: { ...process.env, CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: conn },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const log = [];
    apiProc.stdout.on("data", (chunk) => log.push(chunk.toString()));
    apiProc.stderr.on("data", (chunk) => log.push(chunk.toString()));
    let ready = false;
    for (let i = 0; i < 90 && !ready; i++) {
      try {
        ready = (await fetch(`${apiUrl}/api/health`)).ok;
      } catch {
        // Starting.
      }
      if (!ready) await sleep(500);
    }
    if (!ready) throw new Error(`API did not start\n${log.join("")}`);

    const userId = psql(db, `INSERT INTO users (email, google_id, name) VALUES ('import@plutus.local', 'google-import', 'Import User') RETURNING id`);
    const sessionId = psql(db, `INSERT INTO sessions (user_id, expires_at) VALUES ('${userId}', NOW() + interval '1 day') RETURNING id`);

    const createAccount = async (name, type, balance) => {
      const response = await api(sessionId, "/api/accounts", {
        method: "POST",
        body: JSON.stringify({ name, type, currency: "KES", balance, icon: null, color: null }),
      });
      if (!response.body?.account) throw new Error(`account create failed ${JSON.stringify(response.body)}`);
      return response.body.account.id;
    };
    const mpesaId = await createAccount("MPESA", "checking", 0);
    const eticaId = await createAccount("Etica", "investment", 0);

    // MPESA rows as the M-PESA statement import stores them.
    const mpesaRows = [
      ["2026-11-30T16:13:00.000Z", "Received from Etica Capital", 200000, "Investment Withdrawal", "income"],
      ["2026-12-01T18:42:00.000Z", "Received from Etica Capital", 200000, "Investment Withdrawal", "income"],
      ["2026-12-02T11:31:00.000Z", "Received from Etica Capital", 90000, "Investment Withdrawal", "income"],
      ["2026-12-05T10:28:00.000Z", "Received from Etica Capital", 50000, "Investment Withdrawal", "income"],
      ["2026-12-08T09:38:00.000Z", "Received from Etica Capital", 30000, "Investment Withdrawal", "income"],
      ["2026-12-08T16:02:00.000Z", "Received from Etica Capital", 30000, "Investment Withdrawal", "income"],
      ["2026-12-14T08:27:00.000Z", "Received from Etica Capital", 20000, "Investment Withdrawal", "income"],
      ["2026-12-15T08:24:00.000Z", "Received from Etica Capital", 100000, "Investment Withdrawal", "income"],
      ["2026-12-16T16:44:00.000Z", "Received from Etica Capital", 20000, "Investment Withdrawal", "income"],
      ["2026-12-17T05:26:00.000Z", "Received from Etica Capital", 250000, "Investment Withdrawal", "income"],
      ["2026-12-19T10:55:00.000Z", "Etica Capital Deposit", 70000, "Investments", "expense"],
      ["2026-12-21T08:00:00.000Z", "Etica Capital Deposit", 150000, "Investments", "expense"],
      ["2026-12-02T09:00:00.000Z", "Don Bosco Shrine", 7500, "Donations", "expense"],
    ];
    const seeded = await api(sessionId, "/api/data/import", {
      method: "POST",
      body: JSON.stringify({
        accountId: mpesaId,
        rows: mpesaRows.map(([date, note, amount, category, type]) => ({ date, note, amount, category, type })),
        subscriptions: [],
      }),
    });
    check("MPESA seed import status", seeded.status, 201);
    const balanceOf = (id) => Number(psql(db, `SELECT balance FROM accounts WHERE id = '${id}'`));
    const mpesaBefore = balanceOf(mpesaId);

    const eticaBody = {
      account: { _tag: "existing", id: eticaId },
      fundingAccountId: mpesaId,
      openingBalance: drafts.etica.openingBalance,
      institution: drafts.etica.source.institution,
      holding: { name: "Etica", type: "mutual_fund", asOf: drafts.etica.asOf },
      rows: drafts.etica.rows,
      subscriptions: [],
    };
    const etica = await api(sessionId, "/api/data/import", { method: "POST", body: JSON.stringify(eticaBody) });
    check("Etica import status", etica.status, 201);
    const er = etica.body.result ?? {};
    check("Etica transfers matched to MPESA rows", er.transfersMatched, 11);
    check("Etica new transfers", er.transfersCreated, 0);
    check("Etica opening balance applied", er.openingBalanceApplied, true);
    check("Etica rows imported", er.imported, 42);
    check("Etica balance equals statement closing balance", balanceOf(eticaId), 1161223.96);
    check("MPESA balance unchanged", balanceOf(mpesaId), mpesaBefore);
    check(
      "MPESA rows converted to transfers",
      Number(psql(db, `SELECT count(*) FROM transactions WHERE user_id = '${userId}' AND type = 'transfer' AND (account_id = '${eticaId}' OR to_account_id = '${eticaId}')`)),
      11,
    );
    check(
      "Etica rows left as income or expense on MPESA",
      Number(psql(db, `SELECT count(*) FROM transactions WHERE account_id = '${mpesaId}' AND type <> 'transfer' AND description ILIKE '%etica%'`)),
      1,
    );
    const holding = psql(db, `SELECT purchase_price || '|' || current_price || '|' || quantity || '|' || type FROM investments WHERE user_id = '${userId}' AND account_id = '${eticaId}'`);
    const [cost, value] = holding.split("|").map(Number);
    check("Etica holding value", value, 1161223.96);
    check("Etica holding gain", Math.round((value - cost) * 100) / 100, 6432.34);
    check(
      "Etica holding snapshot",
      Number(psql(db, `SELECT count(*) FROM investment_snapshots s JOIN investments i ON i.id = s.investment_id WHERE i.account_id = '${eticaId}'`)),
      1,
    );

    const qonaBody = {
      account: { _tag: "new", name: drafts.qona.source.suggestedName, type: "investment", currency: "KES" },
      fundingAccountId: null,
      openingBalance: drafts.qona.openingBalance,
      institution: drafts.qona.source.institution,
      holding: { name: "Qona", type: "other", asOf: drafts.qona.asOf },
      rows: drafts.qona.rows,
      subscriptions: [],
    };
    const qona = await api(sessionId, "/api/data/import", { method: "POST", body: JSON.stringify(qonaBody) });
    check("Qona import status", qona.status, 201);
    check("Qona account created", qona.body.result?.accountCreated, true);
    const qonaId = qona.body.result?.accountId;
    check("Qona account type", psql(db, `SELECT type FROM accounts WHERE id = '${qonaId}'`), "investment");
    check("Qona balance", balanceOf(qonaId), 162400);
    check("MPESA balance unchanged by Qona", balanceOf(mpesaId), mpesaBefore);
    check(
      "Qona holding",
      psql(db, `SELECT name || '|' || current_price FROM investments WHERE account_id = '${qonaId}'`),
      "Qona|162400.0000",
    );

    const snapshot = () =>
      psql(
        db,
        `SELECT (SELECT count(*) FROM transactions WHERE user_id = '${userId}') || '|' || (SELECT count(*) FROM accounts WHERE user_id = '${userId}') || '|' || (SELECT count(*) FROM investments WHERE user_id = '${userId}') || '|' || (SELECT count(*) FROM investment_snapshots WHERE user_id = '${userId}') || '|' || (SELECT string_agg(name || ':' || balance, ',' ORDER BY name) FROM accounts WHERE user_id = '${userId}') || '|' || (SELECT string_agg(purchase_price::text, ',' ORDER BY name) FROM investments WHERE user_id = '${userId}')`,
      );
    const before = snapshot();
    const eticaAgain = await api(sessionId, "/api/data/import", { method: "POST", body: JSON.stringify(eticaBody) });
    const qonaAgain = await api(sessionId, "/api/data/import", { method: "POST", body: JSON.stringify(qonaBody) });
    check("Etica re-import imported rows", eticaAgain.body.result?.imported, 0);
    check("Etica re-import skipped rows", eticaAgain.body.result?.skipped, 42);
    check("Qona re-import imported rows", qonaAgain.body.result?.imported, 0);
    check("Qona re-import created another account", qonaAgain.body.result?.accountCreated, false);
    check("Re-import leaves stored data unchanged", snapshot(), before);

    console.log(failures.length === 0 ? "check=pass" : `check=fail (${failures.length})`);
    process.exitCode = failures.length === 0 ? 0 : 2;
  } catch (error) {
    console.error(error);
    console.log("check=error");
    process.exitCode = 1;
  } finally {
    cleanup();
    process.exit(process.exitCode ?? 0);
  }
};

await main();
