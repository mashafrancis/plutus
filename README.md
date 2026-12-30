# Plutus

Personal finance management platform built with Effect, TypeScript, and Cloudflare Workers.

## Stack

- **TypeScript 7.1** with Effect v4
- **effect/ui** for DOM-based rendering (zero React)
- **bklit** charts (d3-based, zero Recharts)
- **Cloudflare Workers** for API and sync proxy
- **Neon Postgres** via Cloudflare Hyperdrive
- **ElectricSQL** for real-time data sync
- **ElectricSQL shapes** with an HTTP API fallback for client data
- **Tailwind CSS v4** with OKLCH tokens

## Project Structure

```text
plutus/
├── apps/
│   ├── api/           # Effect HttpApi Worker (Postgres via Hyperdrive)
│   ├── electric-sync/ # Auth-gated ElectricSQL shape proxy
│   └── web/           # Pure effect/ui Vite SPA
└── packages/
    └── db/            # Effect Schema definitions and SQL client
```

## Infrastructure

- **Neon Project**: `late-night-33604430`
- **Hyperdrive ID**: `7d1c346be9d0495a97e48b226806f77b`
- **Tables**: 12 domain tables + 2 auth tables (all ElectricSQL-compatible)

## Local Development

### 1. Install dependencies

```bash
bun install
```

### 2. Configure environment

Copy `.env.example` to `.env` and configure:

- Neon database credentials
- Google OAuth credentials
- Cloudflare account/API tokens
- Maple observability keys (optional)

### 3. Start development

```bash
# All apps
bun run dev

# Individual apps
bun run dev:api   # API worker on :8787
bun run dev:web   # Web app on :3000
```

## Scripts

- `bun run build` - Build all workspaces
- `bun run dev` - Start all dev servers
- `bun run typecheck` - Type check all workspaces
- `bun run lint` - Lint with oxlint and the design audit
- `bun run audit:design` - Design-system and deslop static checks
- `bun run audit:responsive` - Screenshot every route at mobile and desktop widths and flag overflow, touch, wrap, nested borders, and overlapping chrome
- `bun run test` - Run tests with Vitest

## UI work

Read `.agents/skills/deslop-ui/SKILL.md` before building, restyling, reviewing, or cleaning up any screen.

Project rules win when they conflict with that skill:

- Geist Sans for UI text. Geist Mono plus `tabular-nums` for money and chart figures.
- Type ramp is caption 12, body 14, title 14/500, page 18, KPI 20 mono. Weights 400 and 500 only.
- Phosphor icons at 12/16/20/32 through `kit/icon-paths` with Iconify names.
- Charts in `kit/charts` keep their Bklit curves.
- Empty, error, loading, 404, and 500 states use ReUI isometric drawings in `kit/isometric`.

`bun run audit:design` and `bun run audit:responsive` gate CI. Extend those checks. Do not loosen them.
- `bun run db:migrate` - Run database migrations
- `bun run db:generate` - Generate migration files

## Deployment

### Cloudflare Workers

```bash
# Deploy API
cd apps/api && bun run deploy

# Deploy Electric Sync proxy
cd apps/electric-sync && bun run deploy

# Deploy Web (Workers Builds)
cd apps/web && bun run build
```

### Alchemy (Infrastructure as Code)

```bash
# Deploy infrastructure
bun run alchemy:deploy

# Local preview
bun run alchemy:dev
```

## API Endpoints

| Route                   | Description                  |
| ----------------------- | ---------------------------- |
| `GET /api/health`       | Health check                 |
| `/api/auth/*`           | Google OAuth (`/api/auth/google`, callback `/api/auth/callback/google`) |
| `/api/categories/*`     | Category CRUD                |
| `/api/accounts/*`       | Account CRUD + summary       |
| `/api/transactions/*`   | Transaction CRUD + analytics |
| `/api/subscriptions/*`  | Subscription CRUD + renewals |
| `/api/investments/*`    | Investment CRUD + snapshots  |
| `/api/goals/*`          | Goals CRUD + contributions   |
| `/api/user/*`           | Profile + settings           |
| `/api/notifications/*`  | Notifications management     |
| `/api/exchange-rates/*` | Currency conversion          |
| `/api/activities/*`     | Activity log                 |
| `/api/dashboard/*`      | Dashboard aggregations       |

## Cron Jobs

| Schedule      | Job                    |
| ------------- | ---------------------- |
| `0 6 * * *`   | Subscription renewals  |
| `0 */6 * * *` | Exchange rates refresh |
| `0 0 * * *`   | Investment snapshots   |
| `0 3 * * SUN` | Notification cleanup   |

## Observability

- **Maple** - Traces, logs, and metrics via OpenTelemetry
- **Sentry** - Error tracking (`@sentry/browser`)
- **OpenPanel** - Product analytics
- **Databuddy** - Additional analytics

## License

Private - All rights reserved
