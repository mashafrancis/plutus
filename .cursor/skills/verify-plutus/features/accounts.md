# Accounts

Accounts lets a signed-in user see cash accounts and add a new account with a name, type, currency, and opening balance.

## Sub-features

- `accounts-open` shows the `Accounts` page from the sidebar.
- `accounts-empty` shows `No accounts yet` and `Add Account` when the user has no accounts.
- `accounts-create` saves a new account from the `Add Account` dialog.
- `accounts-list` shows the saved account name after reload.

## How to get to it (user POV)

- Choose `Accounts` in the signed-in sidebar.
- Open `http://127.0.0.1:3000/accounts` while signed in.

## Driving it with control-plutus

Preconditions:

- `control-plutus doctor` reports `doctor=ok`.
- `control-plutus seed-session` has written a session cookie.
- The disposable database has no account named `Verify Checking` for that user.

- **Open accounts.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser goto /accounts`. The heading is `Accounts`.
- **Open dialog.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser click --url /accounts --role button --name "Add Account"`. The dialog title is `Add Account`. If the list already has accounts, use the button `+ Account` instead.
- **Enter account.** Fill `input[name="name"]` with `Verify Checking`, leave type `checking`, currency `USD`, and fill `input[name="balance"]` with `100`. Run separate `browser fill` commands with `--url /accounts` only after the dialog is open in that same command sequence. Because each browser command reloads the page, prefer one proof that records the current blocker if the dialog cannot be completed across reloads.
- **Save.** Choose `Create Account`.
- **Confirm persistence.** Reload `/accounts` and require the text `Verify Checking`. Also read the row with `psql` from the disposable database.
- **Proof.** Capture a screenshot and ARIA snapshot of `/accounts`, plus `browser failures --url /accounts`.

## Gotchas

- `loadAccounts` calls `http://localhost:8787/api/accounts` with credentials. On this commit Chrome blocks that request, so the page can stay on the loading skeleton or never show `No accounts yet`.
- Each `control-plutus browser` command starts a new page. A dialog opened by `click` is gone before the next `fill` unless the helper grows a multi-step session. Until then, report the create journey as blocked by that harness limit and by the CORS failure, and do not mark it verified.
- Account create sends `icon` and `color` only if the client adds them. The API schema requires `icon` and `color` to be present as string or null. If a future UI save reaches the API and returns 400, record the response body.
- A screenshot of the signed-in shell is not proof that the account was stored.
