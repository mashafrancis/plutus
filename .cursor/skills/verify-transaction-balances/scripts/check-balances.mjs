#!/usr/bin/env node
/**
 * Check that Plutus account balances stay equal to the stored transaction ledger.
 * Runs the real API against a disposable Postgres database.
 */
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
const apiPort = process.env.PLUTUS_FORMAL_API_PORT ?? "8797";
const pg = {
  host: process.env.PLUTUS_VERIFY_PGHOST ?? "127.0.0.1",
  port: process.env.PLUTUS_VERIFY_PGPORT ?? "5432",
  user: process.env.PLUTUS_VERIFY_PGUSER ?? "plutus",
  password: process.env.PLUTUS_VERIFY_PGPASSWORD ?? "plutus",
};
const db = `plutus_formal_${process.pid}`;
const apiUrl = `http://127.0.0.1:${apiPort}`;

const psql = (database, sql) => {
  const result = spawnSync(
    "psql",
    [
      "-h",
      pg.host,
      "-p",
      pg.port,
      "-U",
      pg.user,
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-Atqc",
      sql,
    ],
    { encoding: "utf8", env: { ...process.env, PGPASSWORD: pg.password } },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `psql failed: ${sql}`);
  }
  return result.stdout.trim();
};

const psqlFile = (database, file) => {
  const result = spawnSync(
    "psql",
    [
      "-h",
      pg.host,
      "-p",
      pg.port,
      "-U",
      pg.user,
      "-d",
      database,
      "-v",
      "ON_ERROR_STOP=1",
      "-f",
      file,
    ],
    { encoding: "utf8", env: { ...process.env, PGPASSWORD: pg.password } },
  );
  if (result.status !== 0) {
    throw new Error(result.stderr || result.stdout || `psql file failed: ${file}`);
  }
};

const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

const waitForHealth = async () => {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch(`${apiUrl}/api/health`);
      if (response.ok) return;
    } catch {
      // Worker is still starting.
    }
    await sleep(500);
  }
  throw new Error(`API did not become ready at ${apiUrl}`);
};

const api = async (sessionId, path, options = {}) => {
  const response = await fetch(`${apiUrl}${path}`, {
    ...options,
    headers: {
      Cookie: `plutus_session=${sessionId}`,
      ...(options.body ? { "Content-Type": "application/json" } : {}),
      ...options.headers,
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

const signedAmount = (tx, accountId) => {
  if (tx.type === "transfer") {
    if (tx.accountId === accountId) return -Number(tx.amount);
    if (tx.toAccountId === accountId) return Number(tx.amount);
    return 0;
  }
  if (tx.accountId !== accountId) return 0;
  return tx.type === "income" ? Number(tx.amount) : -Number(tx.amount);
};

const ledgerBalance = (opening, transactions, accountId) =>
  transactions.reduce((sum, tx) => sum + signedAmount(tx, accountId), opening);

const findings = [];

class FindingStop extends Error {
  constructor() {
    super("ledger mismatch");
    this.name = "FindingStop";
  }
}

const recordFinding = (finding) => {
  findings.push(finding);
  console.log(`FINDING ${finding.id}`);
  console.log(finding.story);
};

const main = async () => {
  const scratch = mkdtempSync(resolve(tmpdir(), "plutus-formal-"));
  let apiProc = null;
  let createdDevVars = false;
  const devVars = resolve(root, "apps/api/.dev.vars");

  const cleanup = () => {
    if (apiProc?.pid) {
      try {
        process.kill(-apiProc.pid, "SIGTERM");
      } catch {
        try {
          apiProc.kill("SIGTERM");
        } catch {
          // Already stopped.
        }
      }
    }
    try {
      psql(
        "postgres",
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '${db}' AND pid <> pg_backend_pid()`,
      );
      psql("postgres", `DROP DATABASE IF EXISTS "${db}"`);
    } catch {
      // Best-effort drop.
    }
    if (createdDevVars && existsSync(devVars)) rmSync(devVars);
    rmSync(scratch, { recursive: true, force: true });
  };

  process.on("exit", cleanup);
  process.on("SIGINT", () => process.exit(1));
  process.on("SIGTERM", () => process.exit(1));

  try {
    psql("postgres", `CREATE DATABASE "${db}" OWNER "${pg.user}"`);
    psql(db, `CREATE EXTENSION IF NOT EXISTS "uuid-ossp"`);
    psqlFile(db, resolve(root, "packages/db/migrations/0001_initial_schema.sql"));

    if (!existsSync(devVars)) {
      writeFileSync(devVars, "GOOGLE_CLIENT_ID=local-verify\nGOOGLE_CLIENT_SECRET=local-verify\n");
      createdDevVars = true;
    }

    const build = spawnSync("bun", ["run", "build"], {
      cwd: resolve(root, "apps/api"),
      encoding: "utf8",
      env: { ...process.env, PATH: `${process.env.HOME}/.bun/bin:${process.env.PATH}` },
    });
    if (build.status !== 0) {
      throw new Error(build.stderr || build.stdout || "API build failed");
    }

    const conn = `postgres://${pg.user}:${pg.password}@${pg.host}:${pg.port}/${db}`;
    const logFile = resolve(scratch, "api.log");
    apiProc = spawn(
      "bunx",
      ["wrangler", "dev", "--config", "wrangler.toml", "--port", apiPort, "--ip", "127.0.0.1"],
      {
        cwd: resolve(root, "apps/api"),
        detached: true,
        env: {
          ...process.env,
          PATH: `${process.env.HOME}/.bun/bin:${process.env.PATH}`,
          CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE: conn,
        },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    const log = [];
    apiProc.stdout.on("data", (chunk) => log.push(chunk.toString()));
    apiProc.stderr.on("data", (chunk) => log.push(chunk.toString()));
    apiProc.on("exit", () => writeFileSync(logFile, log.join("")));

    try {
      await waitForHealth();
    } catch (error) {
      const details = log.join("").trim();
      throw new Error(
        `${error instanceof Error ? error.message : String(error)}${details ? `\n${details}` : ""}`,
      );
    }

    const userId = psql(
      db,
      `INSERT INTO users (email, google_id, name) VALUES ('formal@plutus.local', 'google-formal', 'Formal User') RETURNING id`,
    );
    const sessionId = psql(
      db,
      `INSERT INTO sessions (user_id, expires_at) VALUES ('${userId}', NOW() + interval '1 day') RETURNING id`,
    );
    const category = await api(sessionId, "/api/categories", {
      method: "POST",
      body: JSON.stringify({ name: "Food", icon: "x", color: "red", type: "expense" }),
    });
    if (category.status !== 201 && category.status !== 200) {
      throw new Error(
        `category create failed: ${category.status} ${JSON.stringify(category.body)}`,
      );
    }
    const categoryId = category.body.category.id;

    const opening = { checking: 100, savings: 40 };
    const checking = await api(sessionId, "/api/accounts", {
      method: "POST",
      body: JSON.stringify({
        name: "Checking",
        type: "checking",
        currency: "USD",
        balance: opening.checking,
        icon: null,
        color: null,
      }),
    });
    const savings = await api(sessionId, "/api/accounts", {
      method: "POST",
      body: JSON.stringify({
        name: "Savings",
        type: "savings",
        currency: "USD",
        balance: opening.savings,
        icon: null,
        color: null,
      }),
    });
    const checkingId = checking.body.account.id;
    const savingsId = savings.body.account.id;

    const readAccount = async (id) => {
      const result = await api(sessionId, `/api/accounts/${id}`);
      if (result.status !== 200)
        throw new Error(`read account failed: ${JSON.stringify(result.body)}`);
      return result.body.account;
    };
    const readTransactions = async () => {
      const result = await api(sessionId, "/api/transactions?limit=100");
      if (result.status !== 200)
        throw new Error(`list transactions failed: ${JSON.stringify(result.body)}`);
      return result.body.transactions;
    };

    const assertLedger = async (step) => {
      const transactions = await readTransactions();
      for (const [name, id, start] of [
        ["Checking", checkingId, opening.checking],
        ["Savings", savingsId, opening.savings],
      ]) {
        const account = await readAccount(id);
        const expected = ledgerBalance(start, transactions, id);
        if (Number(account.balance) !== expected) {
          recordFinding({
            id: `${step}:${name}`,
            story: [
              `After ${step}, ${name} balance is ${account.balance}.`,
              `The stored transactions imply ${expected} from an opening balance of ${start}.`,
              `Stored transactions: ${
                transactions.map((tx) => `${tx.type} ${tx.amount} ${tx.description}`).join("; ") ||
                "none"
              }.`,
            ].join(" "),
          });
          throw new FindingStop();
        }
      }
      return true;
    };

    const createTx = async (payload) => {
      const result = await api(sessionId, "/api/transactions", {
        method: "POST",
        body: JSON.stringify({
          subscriptionId: null,
          toAccountId: null,
          notes: null,
          currency: "USD",
          convertedAmount: payload.amount,
          date: "2026-12-22",
          categoryId,
          ...payload,
        }),
      });
      if (result.status !== 201)
        throw new Error(`create failed: ${result.status} ${JSON.stringify(result.body)}`);
      return result.body.transaction;
    };

    // Fixed sequence that the current update path is expected to face.
    const lunch = await createTx({
      accountId: checkingId,
      type: "expense",
      amount: 10,
      description: "Lunch",
    });
    await assertLedger("creating expense Lunch for 10");

    const updated = await api(sessionId, `/api/transactions/${lunch.id}`, {
      method: "PUT",
      body: JSON.stringify({ type: "income" }),
    });
    if (updated.status !== 200)
      throw new Error(`type update failed: ${JSON.stringify(updated.body)}`);
    await assertLedger("changing Lunch from expense to income without changing the amount");

    const deleted = await api(sessionId, `/api/transactions/${lunch.id}`, { method: "DELETE" });
    if (deleted.status !== 200) throw new Error(`delete failed: ${JSON.stringify(deleted.body)}`);
    await assertLedger("deleting Lunch after the type change");

    // Amount-only update, which the current code does adjust.
    const coffee = await createTx({
      accountId: checkingId,
      type: "expense",
      amount: 4,
      description: "Coffee",
    });
    await assertLedger("creating expense Coffee for 4");
    const amountUpdate = await api(sessionId, `/api/transactions/${coffee.id}`, {
      method: "PUT",
      body: JSON.stringify({ amount: 6, convertedAmount: 6 }),
    });
    if (amountUpdate.status !== 200)
      throw new Error(`amount update failed: ${JSON.stringify(amountUpdate.body)}`);
    await assertLedger("changing Coffee amount from 4 to 6");

    // Same-currency transfer.
    const transfer = await createTx({
      accountId: checkingId,
      toAccountId: savingsId,
      type: "transfer",
      amount: 5,
      description: "Move to savings",
    });
    await assertLedger("creating transfer Move to savings for 5");
    await api(sessionId, `/api/transactions/${transfer.id}`, { method: "DELETE" });
    await assertLedger("deleting transfer Move to savings");

    // Bounded generated sequence. Seed is fixed so the run is reproducible.
    let seed = 1;
    const rand = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    const live = [];
    for (let step = 1; step <= 8; step++) {
      const roll = rand();
      if (roll < 0.5 || live.length === 0) {
        const amount = 1 + Math.floor(rand() * 9);
        const kind = rand() < 0.34 ? "income" : rand() < 0.5 ? "transfer" : "expense";
        const tx = await createTx({
          accountId: checkingId,
          toAccountId: kind === "transfer" ? savingsId : null,
          type: kind,
          amount,
          description: `Generated ${step}`,
        });
        live.push(tx);
        await assertLedger(`generated create ${kind} ${amount}`);
      } else if (roll < 0.75) {
        const tx = live[Math.floor(rand() * live.length)];
        const amount = 1 + Math.floor(rand() * 9);
        const updated = await api(sessionId, `/api/transactions/${tx.id}`, {
          method: "PUT",
          body: JSON.stringify({ amount, convertedAmount: amount }),
        });
        if (updated.status !== 200) {
          throw new Error(
            `generated update failed: ${updated.status} ${JSON.stringify(updated.body)}`,
          );
        }
        await assertLedger(`generated amount update to ${amount}`);
      } else {
        const index = Math.floor(rand() * live.length);
        const tx = live.splice(index, 1)[0];
        const deleted = await api(sessionId, `/api/transactions/${tx.id}`, { method: "DELETE" });
        if (deleted.status !== 200) {
          throw new Error(
            `generated delete failed: ${deleted.status} ${JSON.stringify(deleted.body)}`,
          );
        }
        await assertLedger(`generated delete ${tx.description}`);
      }
    }

    if (findings.length) {
      console.log(`check=fail findings=${findings.length}`);
      process.exitCode = 2;
    } else {
      console.log("check=pass");
    }
  } catch (error) {
    if (error instanceof FindingStop) {
      console.log(`check=fail findings=${findings.length}`);
      process.exitCode = 2;
    } else {
      console.error(`check=error ${error instanceof Error ? error.message : String(error)}`);
      process.exitCode = 1;
    }
  } finally {
    cleanup();
  }
};

await main();
process.exit(process.exitCode ?? 0);
