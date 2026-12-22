---
name: verify-plutus
description: Drive the Plutus personal-finance web app the way a user does, from launch through a mapped feature, and capture proof. Use when a change needs browser or API evidence for landing, sign-in, dashboard, accounts, or transactions.
---

# Verify Plutus

Plutus is a personal finance app. The primary surface is the Effect UI web app. The API worker and Postgres are supporting surfaces. Electric sync on port 8788 is optional for these journeys because the web client falls back to the REST API.

Use `control-plutus` for every launch, doctor check, browser action, and cleanup. The helper lives at `.cursor/skills/verify-plutus/scripts/control-plutus`.

```bash
.cursor/skills/verify-plutus/scripts/control-plutus launch
.cursor/skills/verify-plutus/scripts/control-plutus doctor
.cursor/skills/verify-plutus/scripts/control-plutus browser goto /
.cursor/skills/verify-plutus/scripts/control-plutus cleanup
```

Read `features/README.md` before driving a feature, then follow that feature file.

## Launch

Prerequisites on this machine: `bun`, `psql`, `curl`, `node`, Chrome, and a local Postgres role that can create databases. The default role is `plutus` / `plutus` on `127.0.0.1:5432`. Override with `PLUTUS_VERIFY_PGUSER`, `PLUTUS_VERIFY_PGPASSWORD`, `PLUTUS_VERIFY_PGHOST`, and `PLUTUS_VERIFY_PGPORT`.

One-time role setup, if the role does not exist:

```bash
sudo -u postgres psql -c "CREATE ROLE plutus LOGIN PASSWORD 'plutus' CREATEDB;"
```

`CREATEDB` is required because launch creates a disposable database.

Launch from the repo root:

```bash
.cursor/skills/verify-plutus/scripts/control-plutus launch
```

Launch does all of the following:

- Refuses to start when port `8787` or `3000` is already taken. Two instances cannot share those ports, and driving a shared instance is forbidden.
- Creates database `plutus_verify_<run>`.
- Applies `packages/db/migrations/0001_initial_schema.sql`. `bun run db:migrate` is not usable on this commit because `packages/db/src/migrate.ts` is missing.
- Builds the API with `bun run build` in `apps/api`, because `wrangler.toml` serves `dist/worker.js`.
- Starts the API with `bunx wrangler dev --config wrangler.toml --port 8787 --ip 127.0.0.1` from `apps/api`. The repo-root `wrangler.jsonc` is the deploy shape and exits until `apps/web/dist` exists, so `bun run dev:api` is not the verification launch.
- Points Hyperdrive at the disposable database with `CLOUDFLARE_HYPERDRIVE_LOCAL_CONNECTION_STRING_HYPERDRIVE`.
- Writes `apps/api/.dev.vars` with placeholder Google credentials only when that file is absent. Those placeholders let the worker boot. They do not complete Google OAuth.
- Starts the web app with `bun run dev` from `apps/web` on `http://127.0.0.1:3000`.

Ready means all of these are true:

- API log contains `Ready on http://127.0.0.1:8787`.
- `GET http://127.0.0.1:8787/api/health` returns `"status":"ok"`.
- Web log contains the Vite `Local:` URL.
- `GET http://127.0.0.1:3000/` returns the Plutus HTML shell.

The HTML shell can load while the client bundle is still starting. A drive is ready only after the bootshell text `Loading...` is gone and the page heading is visible.

Launch prints `run_id`, `web`, `api`, `db`, and `evidence`. Evidence for that run goes in `/tmp/plutus-verify/evidence/<run_id>/`.

## Doctor

```bash
.cursor/skills/verify-plutus/scripts/control-plutus doctor
```

Doctor is read-only. It requires the recorded API and web processes to be alive, `/api/health` to report `ok`, `/api/auth/me` to return a `user` field, the homepage title to be `Plutus`, and the disposable database to answer `SELECT COUNT(*) FROM users`. `/api/health` does not query Postgres. A passing health check alone is not enough.

If doctor fails, read `/tmp/plutus-verify/runs/<run_id>/logs/api.log` and `web.log`. Do not drive the instance.

## Drive

Public pages need no session. Open them with:

```bash
.cursor/skills/verify-plutus/scripts/control-plutus browser goto /
.cursor/skills/verify-plutus/scripts/control-plutus browser goto /login
```

Signed-out visits to `/dashboard`, `/accounts`, `/transactions`, `/subscriptions`, `/investments`, `/goals`, and `/settings` redirect to `/login`.

Google sign-in is the real user path: `Continue with Google` goes to `/api/auth/google`. Placeholder credentials cannot finish that OAuth flow. For a signed-in browser journey, seed the same `users` and `sessions` rows the callback writes, then let the helper send the `plutus_session` cookie:

```bash
.cursor/skills/verify-plutus/scripts/control-plutus seed-session
.cursor/skills/verify-plutus/scripts/control-plutus browser goto --url /dashboard
```

`seed-session` is verification scaffolding. It does not prove Google OAuth.

Stable handles:

- Landing heading text: `Take control of your` and `financial future`.
- Landing actions: link text `Get Started Free`, link text `View Demo`.
- Login heading: `Welcome to Plutus`. Login action: `Continue with Google`.
- Signed-in nav links: `Dashboard`, `Accounts`, `Transactions`, `Subscriptions`, `Investments`, `Goals`, `Settings`.
- Sign out button: `Sign out`.
- Accounts empty action: `Add Account`. Accounts list action: `+ Account`. Save action: `Create Account`.
- Account fields: `input[name="name"]`, `select[name="type"]`, `select[name="currency"]`, `input[name="balance"]`.
- Transactions action: `+ Transaction`. Save action: `Add Transaction`.

Pass `--url` on every `click`, `fill`, `screenshot`, `snapshot`, and `failures` call. Each browser command starts a fresh Chrome and restores the cookie, not the previous page.

Current data-loading limit, observed on this commit: the web data client calls `http://localhost:8787` with credentials, and the API answers `Access-Control-Allow-Origin: *`. Chrome blocks those fetches. Session check uses same-origin `/api/auth/me` and succeeds, so the signed-in shell appears while dashboard, accounts, and transactions data fail. Record the console CORS error. Do not treat the shell as proof that the feature data loaded.

## Evidence

Proof standards:

- Drive the page a user opens. Do not call internal setters.
- Capture the action and the resulting state.
- For a mutation, also read the stored row or the API response for that user.
- A signed-in shell without the feature data is not a pass.
- Placeholder Google credentials and `seed-session` must be named in the proof note.

Capture files under the run evidence directory printed by launch:

```bash
.cursor/skills/verify-plutus/scripts/control-plutus browser screenshot --url / --path /tmp/plutus-verify/evidence/<run_id>/landing.png
.cursor/skills/verify-plutus/scripts/control-plutus browser snapshot --url / --path /tmp/plutus-verify/evidence/<run_id>/landing.aria.txt
.cursor/skills/verify-plutus/scripts/control-plutus browser failures --url /dashboard
```

Also save the doctor output and, when a journey needs stored state, a `psql` read of the disposable database.

## Cleanup

```bash
.cursor/skills/verify-plutus/scripts/control-plutus cleanup
```

Cleanup kills only the API and web process groups recorded at launch, drops only the disposable database, and removes `apps/api/.dev.vars` only when launch created it. It does not delete `/tmp/plutus-verify/evidence/`. After cleanup, confirm the evidence files are still present.

Run cleanup after every failed attempt so ports `8787` and `3000` are free.

## Helpers

`control-plutus` is executable. `browser.mjs` is invoked by `control-plutus browser`. Do not call Chrome by hand for these recipes.
