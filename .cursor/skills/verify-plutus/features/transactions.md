# Transactions

Transactions lets a signed-in user review money movement and add an expense, income, or transfer.

## Sub-features

- `transactions-open` shows the `Transactions` page from the sidebar.
- `transactions-create` saves a transaction from the `Add Transaction` dialog.
- `transactions-list` shows the saved description after reload.
- `transactions-balance` changes the related account balance after a successful save.

## How to get to it (user POV)

- Choose `Transactions` in the signed-in sidebar.
- Open `http://127.0.0.1:3000/transactions` while signed in.

## Driving it with control-plutus

Preconditions:

- `control-plutus doctor` reports `doctor=ok`.
- `control-plutus seed-session` has written a session cookie.
- The user has at least one account and one category. The transactions page does not create those prerequisites.

- **Open transactions.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser goto /transactions`. The heading is `Transactions`.
- **Open dialog.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser click --url /transactions --role button --name "+ Transaction"`. The dialog title is `Add Transaction`.
- **Save.** Fill the dialog and choose `Add Transaction`.
- **Confirm persistence.** Reload `/transactions` and require the saved description. Read the transaction row and the account balance from the disposable database.
- **Proof.** Capture a screenshot and ARIA snapshot of `/transactions`, plus `browser failures --url /transactions`.

## Gotchas

- The list and the account and category pickers load from `http://localhost:8787`. On this commit Chrome blocks those credentialed requests, so the page may never leave the loading skeleton.
- Creating a transaction requires an existing account and category. If those rows are missing, the journey fails for that unmet precondition.
- Each browser command reloads the page, so a dialog cannot be filled by a later command. Report that harness limit instead of marking create as verified.
- Account balance after a transaction is a stored side effect. Checking only the visible description is incomplete.
- The formal balance check in `.cursor/skills/verify-transaction-balances/` covers ledger consistency through the API. It does not replace this browser journey.
