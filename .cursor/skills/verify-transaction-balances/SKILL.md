---
name: verify-transaction-balances
description: Check that Plutus account balances stay equal to the stored transaction ledger after create, update, and delete. Use when a change touches transaction writes, account balances, or transfer handling.
---

# Verify transaction balances

Property: after every successful transaction create, update, or delete, each account balance equals its opening balance plus the signed amounts of the transactions still stored for that account.

Harm: a wrong balance makes the account, dashboard, and transfer history disagree with the ledger the user can see.

Tool: a bounded sequence checker that runs the real API and Postgres. The invariant is the effect of `createTransaction`, `updateTransaction`, and `deleteTransaction` on `accounts.balance`. No SMT verifier is installed for this Effect and Postgres code, so the check executes the real handlers with generated inputs instead of a hand model of the functions.

## What the check covers

- `apps/api/src/repositories/transactions.ts`: `createTransaction`, `updateTransaction`, `deleteTransaction`
- `apps/api/src/repositories/accounts.ts`: `updateAccountBalance`
- Routes that call those functions: `POST /api/transactions`, `PUT /api/transactions/:id`, `DELETE /api/transactions/:id`

Sync commit: `a3f2c87e9f4a9b64eb7a89949c47826200a09945`

If any of those files changed after that commit, rerun the check and move the sync commit forward only after you confirm this skill still describes the code at the new commit.

## Bounds and assumptions

- One user, two USD accounts, opening balances 100 and 40.
- Amounts are whole units from 1 to 10 in the fixed sequence and 1 to 9 in the generated sequence.
- The generated sequence is 8 steps, seed `1`, and runs only if the fixed sequence still matches the ledger.
- Same currency only. The check does not cover conversion through `convertedAmount` or `exchange_rates`.
- One request at a time. It does not cover a crash between the transaction insert and the balance update, and it does not cover two requests overlapping.
- A pass covers these bounds, not every client or currency.

Signed amount used by the check:

- Income adds `amount` to the source account.
- Expense subtracts `amount` from the source account.
- Transfer subtracts `amount` from the source account and adds `amount` to `toAccountId`.

## Run

Prerequisites: `bun`, `psql`, and the local Postgres role described by `verify-plutus`. The role needs `CREATEDB`. Port `8797` must be free. This check does not use ports `3000` or `8787`.

From the repo root:

```bash
node .cursor/skills/verify-transaction-balances/scripts/check-balances.mjs
```

The script builds `apps/api`, creates database `plutus_formal_<pid>`, starts the API on `127.0.0.1:8797`, seeds a user and session, runs the sequences, then stops that API and drops that database.

Exit codes:

- `0` and `check=pass`: every observed balance matched the ledger inside the bounds.
- `2` and `check=fail`: the code broke the property. Read the `FINDING` lines.
- `1` and `check=error`: the harness could not run. Fix the harness or the local prerequisites, then rerun. Do not treat this as a product pass.

## Current finding

On the sync commit the check fails. The shortest counterexample is:

1. Checking opens at 100.
2. Create an expense of 10 named Lunch. Checking becomes 90.
3. Update that transaction to income and leave the amount at 10. The stored row is now income 10, so the ledger implies 110. Checking stays 90.

`updateTransaction` adjusts the balance only when `input.amount` is present and different from the existing amount. A type change with the same amount skips `updateAccountBalance`.

This is a bug in the code. Do not weaken the property to make the check pass. Do not change product code unless the user asks. If a later run passes, remove this finding and update the sync commit only after confirming the covered functions still match this skill.

A modeling error looks different: the API returns a non-2xx status, the harness exits `1`, or the finding names a balance rule this skill does not state. In that case fix the check, not the product code.

## When a change touches this code

1. Read the covered functions.
2. Run the command above.
3. If the output is the current finding and the code still skips the balance update on a same-amount type change, report that finding.
4. If a new finding appears, report the new counterexample in the same plain sequence.
5. If the check passes, update the sync commit after confirming the coverage list still names the code that ran.
