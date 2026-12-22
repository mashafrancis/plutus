# Plutus verification map

This directory is the maintained source for verifying the user-facing behavior of Plutus. Read this index before driving the app, then use the matching feature file as the recipe.

## Baseline preconditions

- Launch Plutus with `.cursor/skills/verify-plutus/scripts/control-plutus launch`.
- Web is `http://127.0.0.1:3000`. API is `http://127.0.0.1:8787`.
- The database is the disposable database printed by launch.
- Run `control-plutus doctor` and require `doctor=ok`.
- Never drive an instance that was not started by this verification run.
- Signed-in journeys run `control-plutus seed-session` first. That cookie is scaffolding for Google OAuth, which placeholder credentials cannot complete.

## Driving conventions

- Start every recipe from the baseline state unless its preconditions say otherwise.
- Prefer visible text, roles, and the `name` attributes listed in the feature file.
- Pass `--url` on every browser command except `goto`.
- Restore nothing by hand. Cleanup drops the disposable database.
- Do not remove proof artifacts during cleanup.

## Proof and skip reporting

- Capture the user action and the resulting state, not only the final screen.
- UI proof includes an ARIA snapshot and a screenshot with `Plutus` visible.
- Record the feature ID and entry point used with every artifact.
- Report an unreachable path with the attempted command and the unmet precondition.
- Do not report a skipped entry point as verified through a different path.
- On this commit, credentialed browser fetches from `http://127.0.0.1:3000` to `http://localhost:8787` fail CORS. A signed-in shell is not proof that feature data loaded.

## Feature entry contract

Each feature file starts with an H1 title and one paragraph describing the user-visible behavior. It then uses exactly four H2 sections in this order.

1. `Sub-features` lists short IDs with one line for each behavior.
2. `How to get to it (user POV)` lists every user entry point.
3. `Driving it with control-plutus` starts with `Preconditions:` and uses labeled bullets that pair each user action with an exact command and observable result.
4. `Gotchas` lists traps that can waste or invalidate a verification run.

## Features

- [Landing](./landing.md) covers the public home page and its two calls to action.
- [Sign in](./sign-in.md) covers the login page, the signed-out redirect, and the Google entry point.
- [Dashboard](./dashboard.md) covers the signed-in overview.
- [Accounts](./accounts.md) covers the account list and account creation.
- [Transactions](./transactions.md) covers the transaction list and transaction creation.
