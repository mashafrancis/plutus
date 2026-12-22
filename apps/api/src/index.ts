/**
 * Plutus API Worker
 *
 * Effect-based Cloudflare Worker with:
 * - Google OAuth authentication
 * - Postgres-backed sessions via Hyperdrive
 * - Full CRUD API for all 12 domain tables
 * - 4 scheduled cron jobs
 *
 * Routes:
 * - GET /api/health
 * - Auth: /api/auth/google, /api/auth/callback/google
 * - Categories: /api/categories/*
 * - Accounts: /api/accounts/*
 * - Transactions: /api/transactions/*
 * - Subscriptions: /api/subscriptions/*
 * - Investments: /api/investments/*
 * - Goals: /api/goals/*
 * - User: /api/user/*
 * - Notifications: /api/notifications/*
 * - Exchange Rates: /api/exchange-rates/*
 * - Activities: /api/activities/*
 * - Dashboard: /api/dashboard/*
 */
import { Effect, Option, Redacted, Exit, Cause, pipe } from "effect";
import * as PgClient from "@effect/sql-pg/PgClient";
import { googleRedirectUri, isGoogleCallbackPath, type GoogleAuthConfig } from "./auth/google.js";
import { getSessionFromCookie, validateSession } from "./auth/session.js";
import type { UserId, SessionId } from "@plutus/db/schema";

import { handleHealth } from "./routes/health.js";
import {
  handleGoogleLogin,
  handleGoogleCallback,
  handleGetMe,
  handleLogout,
} from "./routes/auth.js";
import * as CategoriesRoutes from "./routes/categories.js";
import * as AccountsRoutes from "./routes/accounts.js";
import * as TransactionsRoutes from "./routes/transactions.js";
import * as SubscriptionsRoutes from "./routes/subscriptions.js";
import * as InvestmentsRoutes from "./routes/investments.js";
import * as GoalsRoutes from "./routes/goals.js";
import * as UserRoutes from "./routes/user.js";
import * as NotificationsRoutes from "./routes/notifications.js";
import * as ExchangeRatesRoutes from "./routes/exchange-rates.js";
import * as ActivitiesRoutes from "./routes/activities.js";
import * as DashboardRoutes from "./routes/dashboard.js";
import { dispatchCronJob } from "./cron/index.js";
import {
  UnauthorizedError,
  NotFoundError,
  ValidationError,
  ForbiddenError,
  DatabaseError,
} from "./lib/errors.js";
import { withCorsHeaders } from "./lib/http.js";

interface Env {
  HYPERDRIVE: Hyperdrive;
  DATABASE_URL?: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  ENVIRONMENT: string;
  APP_ORIGIN?: string;
  ASSETS?: Fetcher;
  ELECTRIC_SYNC?: Fetcher;
  ELECTRIC_SYNC_URL?: string;
}

function getOrigin(request: Request, env: Env): string {
  if (env.APP_ORIGIN) {
    return env.APP_ORIGIN;
  }
  const url = new URL(request.url);
  // The API and web app can run on separate hosts such as api.<domain> and
  // app.<domain>. Browser redirects must land on the web app.
  if (
    url.hostname === "api" ||
    url.hostname.startsWith("api.") ||
    url.hostname.startsWith("api-")
  ) {
    url.hostname = url.hostname.replace(/^api/, "app");
  }
  return url.origin;
}

function getCookie(request: Request, name: string): string | null {
  const cookieHeader = request.headers.get("Cookie");
  if (!cookieHeader) return null;

  const cookies = cookieHeader.split(";").map((c) => c.trim());
  const cookie = cookies.find((c) => c.startsWith(`${name}=`));
  if (!cookie) return null;

  return cookie.split("=")[1] || null;
}

function extractPathParts(path: string): { resource: string; id?: string; action?: string } {
  const parts = path.replace("/api/", "").split("/").filter(Boolean);
  return {
    resource: parts[0] ?? "",
    id: parts[1],
    action: parts[2],
  };
}

function causeToError(cause: Cause.Cause<unknown>): unknown {
  return Cause.squash(cause);
}

function errorResponse(cause: Cause.Cause<unknown>): Response {
  const error = causeToError(cause);

  if (error instanceof UnauthorizedError) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (error instanceof NotFoundError) {
    return new Response(JSON.stringify({ error: `${error.resource} not found`, id: error.id }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (error instanceof ValidationError) {
    return new Response(JSON.stringify({ error: error.message, field: error.field }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (error instanceof ForbiddenError) {
    return new Response(JSON.stringify({ error: error.message }), {
      status: 403,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (error instanceof DatabaseError) {
    console.error(`Database error in ${error.operation}:`, error.message);
    return new Response(JSON.stringify({ error: "Database error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
  console.error("Unhandled error:", error);
  return new Response(JSON.stringify({ error: "Internal server error" }), {
    status: 500,
    headers: { "Content-Type": "application/json" },
  });
}

async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === "GET" && (path === "/api/health" || path === "/health")) {
    const result = await Effect.runPromise(handleHealth);
    return new Response(JSON.stringify(result), {
      headers: { "Content-Type": "application/json" },
    });
  }

  const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;

  if (!connectionString) {
    return new Response(JSON.stringify({ error: "Database not configured" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const origin = getOrigin(request, env);
  const redirectUri = googleRedirectUri(origin);

  const googleConfig: GoogleAuthConfig = {
    clientId: env.GOOGLE_CLIENT_ID,
    clientSecret: env.GOOGLE_CLIENT_SECRET,
    redirectUri,
  };

  const PgLive = PgClient.layer({
    url: Redacted.make(connectionString),
  });

  const handleRoute = Effect.gen(function* () {
    const sessionId = getSessionFromCookie(request.headers.get("Cookie"));
    const currentUser = yield* Option.match(sessionId, {
      onNone: () => Effect.succeed(Option.none()),
      onSome: (id) => validateSession(id),
    });

    if (method === "GET" && path === "/api/health") {
      const result = yield* handleHealth;
      return new Response(JSON.stringify(result), {
        headers: { "Content-Type": "application/json" },
      });
    }

    if (method === "GET" && path === "/api/auth/google") {
      return yield* handleGoogleLogin(googleConfig);
    }

    if (method === "GET" && isGoogleCallbackPath(path)) {
      const code = url.searchParams.get("code");
      const state = url.searchParams.get("state");
      const storedState = getCookie(request, "oauth_state");
      return yield* handleGoogleCallback(googleConfig, code, state, storedState, origin);
    }

    if (method === "GET" && path === "/api/auth/me") {
      return yield* handleGetMe(currentUser);
    }

    if (method === "POST" && path === "/api/auth/logout") {
      return yield* handleLogout(sessionId as Option.Option<SessionId>, origin);
    }

    const { resource, id, action } = extractPathParts(path);

    const requireAuth = (): Effect.Effect<UserId, UnauthorizedError> =>
      Option.match(currentUser, {
        onNone: () => Effect.fail(new UnauthorizedError({ message: "Authentication required" })),
        onSome: ({ user }) => Effect.succeed(user.id as UserId),
      });

    if (resource === "categories") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id) return yield* CategoriesRoutes.handleListCategories(userId, url);
      if (method === "GET" && id) return yield* CategoriesRoutes.handleGetCategory(userId, id);
      if (method === "POST" && !id)
        return yield* CategoriesRoutes.handleCreateCategory(userId, request);
      if (method === "PUT" && id)
        return yield* CategoriesRoutes.handleUpdateCategory(userId, id, request);
      if (method === "DELETE" && id)
        return yield* CategoriesRoutes.handleDeleteCategory(userId, id);
    }

    if (resource === "accounts") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id) return yield* AccountsRoutes.handleListAccounts(userId, url);
      if (method === "GET" && id === "summary")
        return yield* AccountsRoutes.handleGetAccountsSummary(userId);
      if (method === "GET" && id) return yield* AccountsRoutes.handleGetAccount(userId, id);
      if (method === "POST" && !id)
        return yield* AccountsRoutes.handleCreateAccount(userId, request);
      if (method === "PUT" && id)
        return yield* AccountsRoutes.handleUpdateAccount(userId, id, request);
      if (method === "DELETE" && id) return yield* AccountsRoutes.handleDeleteAccount(userId, id);
    }

    if (resource === "transactions") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id)
        return yield* TransactionsRoutes.handleListTransactions(userId, url);
      if (method === "GET" && id === "summary")
        return yield* TransactionsRoutes.handleGetTransactionsSummary(userId, url);
      if (method === "GET" && id === "spending")
        return yield* TransactionsRoutes.handleGetSpendingByCategory(userId, url);
      if (method === "GET" && id === "cashflow")
        return yield* TransactionsRoutes.handleGetCashflow(userId, url);
      if (method === "GET" && id) return yield* TransactionsRoutes.handleGetTransaction(userId, id);
      if (method === "POST" && !id)
        return yield* TransactionsRoutes.handleCreateTransaction(userId, request);
      if (method === "PUT" && id)
        return yield* TransactionsRoutes.handleUpdateTransaction(userId, id, request);
      if (method === "DELETE" && id)
        return yield* TransactionsRoutes.handleDeleteTransaction(userId, id);
    }

    if (resource === "subscriptions") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id)
        return yield* SubscriptionsRoutes.handleListSubscriptions(userId, url);
      if (method === "GET" && id === "upcoming")
        return yield* SubscriptionsRoutes.handleGetUpcomingRenewals(userId, url);
      if (method === "GET" && id === "summary")
        return yield* SubscriptionsRoutes.handleGetSubscriptionsSummary(userId);
      if (method === "GET" && id)
        return yield* SubscriptionsRoutes.handleGetSubscription(userId, id);
      if (method === "POST" && !id)
        return yield* SubscriptionsRoutes.handleCreateSubscription(userId, request);
      if (method === "PUT" && id)
        return yield* SubscriptionsRoutes.handleUpdateSubscription(userId, id, request);
      if (method === "DELETE" && id)
        return yield* SubscriptionsRoutes.handleDeleteSubscription(userId, id);
    }

    if (resource === "investments") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id) return yield* InvestmentsRoutes.handleListInvestments(userId);
      if (method === "GET" && id === "summary")
        return yield* InvestmentsRoutes.handleGetInvestmentsSummary(userId);
      if (method === "GET" && id === "history")
        return yield* InvestmentsRoutes.handleGetPortfolioHistory(userId, url);
      if (method === "GET" && id && action === "snapshots")
        return yield* InvestmentsRoutes.handleGetInvestmentSnapshots(userId, id, url);
      if (method === "GET" && id) return yield* InvestmentsRoutes.handleGetInvestment(userId, id);
      if (method === "POST" && !id)
        return yield* InvestmentsRoutes.handleCreateInvestment(userId, request);
      if (method === "PUT" && id)
        return yield* InvestmentsRoutes.handleUpdateInvestment(userId, id, request);
      if (method === "DELETE" && id)
        return yield* InvestmentsRoutes.handleDeleteInvestment(userId, id);
    }

    if (resource === "goals") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id) return yield* GoalsRoutes.handleListGoals(userId, url);
      if (method === "GET" && id === "summary")
        return yield* GoalsRoutes.handleGetGoalsSummary(userId);
      if (method === "GET" && id) return yield* GoalsRoutes.handleGetGoal(userId, id);
      if (method === "POST" && !id) return yield* GoalsRoutes.handleCreateGoal(userId, request);
      if (method === "POST" && id && action === "contribute")
        return yield* GoalsRoutes.handleContributeToGoal(userId, id, request);
      if (method === "PUT" && id) return yield* GoalsRoutes.handleUpdateGoal(userId, id, request);
      if (method === "DELETE" && id) return yield* GoalsRoutes.handleDeleteGoal(userId, id);
    }

    if (resource === "user") {
      const userId = yield* requireAuth();
      if (method === "GET" && id === "profile") return yield* UserRoutes.handleGetProfile(userId);
      if (method === "PUT" && id === "profile")
        return yield* UserRoutes.handleUpdateProfile(userId, request);
      if (method === "GET" && id === "settings") return yield* UserRoutes.handleGetSettings(userId);
      if (method === "PUT" && id === "settings")
        return yield* UserRoutes.handleUpdateSettings(userId, request);
    }

    if (resource === "notifications") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id)
        return yield* NotificationsRoutes.handleListNotifications(userId, url);
      if (method === "GET" && id === "unread-count")
        return yield* NotificationsRoutes.handleGetUnreadCount(userId);
      if (method === "POST" && id === "mark-read")
        return yield* NotificationsRoutes.handleMarkNotificationsRead(userId, request);
      if (method === "POST" && id === "mark-all-read")
        return yield* NotificationsRoutes.handleMarkAllNotificationsRead(userId);
      if (method === "DELETE" && id)
        return yield* NotificationsRoutes.handleDeleteNotification(userId, id);
    }

    if (resource === "exchange-rates") {
      yield* requireAuth();
      if (method === "GET" && !id) return yield* ExchangeRatesRoutes.handleListExchangeRates(url);
      if (method === "GET" && id === "convert")
        return yield* ExchangeRatesRoutes.handleConvertAmount(url);
      if (method === "GET" && id === "history")
        return yield* ExchangeRatesRoutes.handleGetHistoricalRates(url);
      if (method === "GET" && id === "rate")
        return yield* ExchangeRatesRoutes.handleGetExchangeRate(url);
    }

    if (resource === "activities") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id) return yield* ActivitiesRoutes.handleListActivities(userId, url);
      if (method === "GET" && id === "recent")
        return yield* ActivitiesRoutes.handleListRecentActivities(userId, url);
      if (method === "GET" && id === "summary")
        return yield* ActivitiesRoutes.handleGetActivitySummary(userId, url);
    }

    if (resource === "dashboard") {
      const userId = yield* requireAuth();
      if (method === "GET" && id === "summary")
        return yield* DashboardRoutes.handleGetDashboardSummary(userId, url);
      if (method === "GET" && id === "charts")
        return yield* DashboardRoutes.handleGetDashboardCharts(userId, url);
      if (method === "GET" && id === "transactions")
        return yield* DashboardRoutes.handleGetRecentTransactions(userId, url);
    }

    return new Response(JSON.stringify({ error: "Not found" }), {
      status: 404,
      headers: { "Content-Type": "application/json" },
    });
  });

  const runnable = pipe(handleRoute, Effect.provide(PgLive), Effect.scoped) as Effect.Effect<
    Response,
    Error
  >;
  const exit = await Effect.runPromiseExit(runnable);

  if (Exit.isFailure(exit)) {
    return errorResponse(exit.cause);
  }

  return exit.value;
}

const isShapeRoute = (pathname: string): boolean =>
  pathname === "/v1/shape" || pathname.startsWith("/v1/shape/");

function isApiRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/api/") ||
    pathname === "/api" ||
    pathname === "/health" ||
    isShapeRoute(pathname)
  );
}

async function forwardShapeRequest(request: Request, env: Env): Promise<Response> {
  if (request.method !== "GET" && request.method !== "OPTIONS") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: { "Content-Type": "application/json" },
    });
  }
  if (env.ELECTRIC_SYNC) {
    return env.ELECTRIC_SYNC.fetch(request);
  }
  const target = env.ELECTRIC_SYNC_URL?.trim();
  if (target) {
    const incoming = new URL(request.url);
    const upstream = new URL(incoming.pathname + incoming.search, target);
    return fetch(new Request(upstream.toString(), request));
  }
  return new Response(
    JSON.stringify({ error: "Electric sync is not configured", sync: "disabled" }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json",
        "X-Plutus-Sync": "disabled",
        "Cache-Control": "no-store",
      },
    },
  );
}

export default {
  async fetch(request: Request, env: Env, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "Access-Control-Allow-Origin": "*",
          "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Max-Age": "86400",
        },
      });
    }

    if (isShapeRoute(url.pathname)) {
      return forwardShapeRequest(request, env);
    }

    if (!isApiRoute(url.pathname) && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    const response = await handleRequest(request, env);

    return withCorsHeaders(response);
  },

  async scheduled(event: ScheduledEvent, env: Env, _ctx: ExecutionContext): Promise<void> {
    const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;

    if (!connectionString) {
      console.error("[Cron] Database not configured");
      return;
    }

    const result = await Effect.runPromise(
      dispatchCronJob(event.scheduledTime, event.cron, connectionString),
    );

    console.log("[Cron] Job result:", JSON.stringify(result));
  },
};
