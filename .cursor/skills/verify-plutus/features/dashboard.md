# Dashboard

Dashboard is the signed-in overview of income, expenses, investments, goals, recent transactions, and upcoming subscriptions.

## Sub-features

- `dashboard-shell` shows the signed-in navigation and the `Dashboard` heading.
- `dashboard-kpis` shows `Income`, `Expenses`, `Investments`, and `Active Goals`.
- `dashboard-recent` shows `Recent Transactions`.
- `dashboard-upcoming` shows `Upcoming`.

## How to get to it (user POV)

- After Google sign-in, the callback redirects to `/dashboard`.
- Choose `Dashboard` in the signed-in sidebar.
- Open `http://127.0.0.1:3000/dashboard` while signed in.

## Driving it with control-plutus

Preconditions:

- `control-plutus doctor` reports `doctor=ok`.
- `control-plutus seed-session` has written a session cookie.

- **Open dashboard.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser goto /dashboard`. The URL stays `/dashboard`, the sidebar shows `Verify User`, and the heading is `Dashboard`.
- **KPIs.** The same page text contains `Income`, `Expenses`, `Investments`, and `Active Goals` after data loads.
- **Failures.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser failures --url /dashboard`. A CORS error for `http://localhost:8787/api/dashboard/` means the KPI step failed.
- **Proof.** Run `.cursor/skills/verify-plutus/scripts/control-plutus browser screenshot --url /dashboard --path /tmp/plutus-verify/evidence/<run_id>/dashboard.png` and save the failures output beside it.

## Gotchas

- A signed-out visit redirects to `/login`. That proves the guard, not the dashboard.
- The shell can render `Dashboard`, `Recent Transactions`, and `Upcoming` while the summary request is blocked. Missing KPI labels are a failed data load, not an empty account.
- `seed-session` skips Google OAuth. Name that in the proof note.
