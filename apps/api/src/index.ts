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
import { Effect, Option, Redacted, Exit, Cause, pipe, Metric } from "effect";
import * as PgClient from "@effect/sql-pg/PgClient";
import * as HttpHeaders from "effect/http/Headers";
import * as HttpTraceContext from "effect/http/HttpTraceContext";
import * as MapleCloudflareSDK from "@maple-dev/effect-sdk/cloudflare";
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
import * as DataRoutes from "./routes/data.js";
import * as InsightsRoutes from "./routes/insights.js";
import * as BudgetsRoutes from "./routes/budgets.js";
import * as QuickAddRoutes from "./routes/quick-add.js";
import * as AiRoutes from "./routes/ai.js";
import { dispatchCronJob } from "./cron/index.js";
import {
  UnauthorizedError,
  NotFoundError,
  ValidationError,
  ForbiddenError,
  DatabaseError,
} from "./lib/errors.js";
import { withCorsHeaders } from "./lib/http.js";
import { isOtlpProxyPath, proxyOtlpRequest } from "./lib/otlp-proxy.js";
import { createWorkerTelemetry } from "./lib/worker-otlp.js";

const telemetry = MapleCloudflareSDK.make({
  serviceName: "plutus-api",
  serviceVersion: "0.0.0",
  endpoint: "https://ingest.maple.dev",
  ingestKey: "maple_pk_Fm-4vxgt-mPWv39JOBA4jg2oX9_9qiUV",
  repositoryUrl: "https://github.com/mashafrancis/plutus",
});

const authLogins = Metric.counter("plutus.auth.logins", { incremental: true });
const transactionMutations = Metric.counter("plutus.transactions.mutations", {
  incremental: true,
});

const workerTelemetry = createWorkerTelemetry({
  maple: telemetry,
  serviceName: "plutus-api",
  serviceVersion: "0.0.0",
});

const telemetryEnv = (env: Env): Record<string, unknown> => ({
  ...env,
  MAPLE_ENVIRONMENT:
    typeof (env as Env & { MAPLE_ENVIRONMENT?: unknown }).MAPLE_ENVIRONMENT === "string"
      ? (env as Env & { MAPLE_ENVIRONMENT?: string }).MAPLE_ENVIRONMENT
      : env.ENVIRONMENT,
});

const parentFrom = (request: Request) =>
  Option.getOrUndefined(HttpTraceContext.fromHeaders(HttpHeaders.fromInput(request.headers)));

const withTraceparent = (response: Response): Effect.Effect<Response> =>
  Effect.currentSpan.pipe(
    Effect.option,
    Effect.map((span) => {
      if (Option.isNone(span)) return response;
      const headers = new Headers(response.headers);
      headers.set("traceparent", `00-${span.value.traceId}-${span.value.spanId}-01`);
      headers.append("Access-Control-Expose-Headers", "traceparent");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    }),
  );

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
  AI?: AiRoutes.AiBinding;
  OTEL_EXPORTER_OTLP_ENDPOINT?: string;
  OTEL_EXPORTER_OTLP_TRACES_ENDPOINT?: string;
  OTEL_EXPORTER_OTLP_LOGS_ENDPOINT?: string;
  OTEL_EXPORTER_OTLP_METRICS_ENDPOINT?: string;
  OTEL_EXPORTER_OTLP_HEADERS?: string;
  LOGLANE_INGEST_TOKEN?: string;
  LOGLANE_DATASET?: string;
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

function errorResponse(cause: Cause.Cause<unknown>): Effect.Effect<Response> {
  return Effect.gen(function* () {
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
      yield* Effect.logError(`Database error in ${error.operation}:`, error.message);
      yield* Effect.annotateCurrentSpan({
        "error.type": "DatabaseError",
        "db.operation": error.operation,
      });
      return new Response(JSON.stringify({ error: "Database error" }), {
        status: 500,
        headers: { "Content-Type": "application/json" },
      });
    }
    yield* Effect.logError("Unhandled error:", error);
    return new Response(JSON.stringify({ error: "Internal server error" }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  });
}

const recordTransactionMutation = <A, E, R>(
  operation: "create" | "update" | "delete",
  effect: Effect.Effect<A, E, R>,
) =>
  effect.pipe(
    Effect.tap(() =>
      Metric.update(
        Metric.withAttributes(transactionMutations, { operation, outcome: "success" }),
        1,
      ),
    ),
    Effect.tapError(() =>
      Metric.update(
        Metric.withAttributes(transactionMutations, { operation, outcome: "failure" }),
        1,
      ),
    ),
  );

async function handleRequest(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const parent = parentFrom(request);
  const requestSpan = {
    kind: "server" as const,
    parent,
    attributes: {
      "http.request.method": method,
      "url.path": path,
    },
  };

  if (method === "GET" && (path === "/api/health" || path === "/health")) {
    return workerTelemetry.runPromise(
      env,
      handleHealth.pipe(
        Effect.map(
          (result) =>
            new Response(JSON.stringify(result), {
              headers: { "Content-Type": "application/json" },
            }),
        ),
        Effect.tap((response) =>
          Effect.annotateCurrentSpan("http.response.status_code", response.status),
        ),
        Effect.flatMap(withTraceparent),
        Effect.withSpan("http.request", requestSpan),
      ),
    );
  }

  const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;

  if (!connectionString) {
    return workerTelemetry.runPromise(
      env,
      Effect.logError("Database not configured").pipe(
        Effect.as(
          new Response(JSON.stringify({ error: "Database not configured" }), {
            status: 500,
            headers: { "Content-Type": "application/json" },
          }),
        ),
        Effect.flatMap(withTraceparent),
        Effect.withSpan("http.request", requestSpan),
      ),
    );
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
    if (Option.isSome(currentUser)) {
      yield* Effect.annotateCurrentSpan("user.id", currentUser.value.user.id);
    }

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
      const response = yield* handleGoogleCallback(
        googleConfig,
        code,
        state,
        storedState,
        origin,
      ).pipe(Effect.withSpan("auth.login"));
      const location = response.headers.get("Location") ?? "";
      const outcome = location.includes("/dashboard") ? "success" : "failure";
      yield* Effect.annotateCurrentSpan("auth.outcome", outcome);
      yield* Metric.update(Metric.withAttributes(authLogins, { outcome }), 1);
      return response;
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
      if (method === "PUT" && id === "order")
        return yield* CategoriesRoutes.handleReorderCategories(userId, request);
      if (method === "GET" && id) return yield* CategoriesRoutes.handleGetCategory(userId, id);
      if (method === "POST" && !id)
        return yield* CategoriesRoutes.handleCreateCategory(userId, request);
      if (method === "PUT" && id)
        return yield* CategoriesRoutes.handleUpdateCategory(userId, id, request);
      if (method === "DELETE" && id)
        return yield* CategoriesRoutes.handleDeleteCategory(userId, id, url);
      if (method === "POST" && id && action === "restore")
        return yield* CategoriesRoutes.handleRestoreCategory(userId, id);
    }

    if (resource === "accounts") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id) return yield* AccountsRoutes.handleListAccounts(userId, url);
      if (method === "GET" && id === "summary")
        return yield* AccountsRoutes.handleGetAccountsSummary(userId);
      if (method === "GET" && id) return yield* AccountsRoutes.handleGetAccount(userId, id);
      if (method === "POST" && !id)
        return yield* AccountsRoutes.handleCreateAccount(userId, request).pipe(
          Effect.withSpan("account.create", { attributes: { "user.id": userId } }),
        );
      if (method === "PUT" && id)
        return yield* AccountsRoutes.handleUpdateAccount(userId, id, request).pipe(
          Effect.withSpan("account.update", {
            attributes: { "user.id": userId, "account.id": id },
          }),
        );
      if (method === "DELETE" && id)
        return yield* AccountsRoutes.handleDeleteAccount(userId, id).pipe(
          Effect.withSpan("account.delete", {
            attributes: { "user.id": userId, "account.id": id },
          }),
        );
      if (method === "POST" && id && action === "restore")
        return yield* AccountsRoutes.handleRestoreAccount(userId, id);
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
        return yield* recordTransactionMutation(
          "create",
          TransactionsRoutes.handleCreateTransaction(userId, request),
        ).pipe(Effect.withSpan("transaction.create", { attributes: { "user.id": userId } }));
      if (method === "PUT" && id)
        return yield* recordTransactionMutation(
          "update",
          TransactionsRoutes.handleUpdateTransaction(userId, id, request),
        ).pipe(
          Effect.withSpan("transaction.update", {
            attributes: { "user.id": userId, "transaction.id": id },
          }),
        );
      if (method === "DELETE" && id)
        return yield* recordTransactionMutation(
          "delete",
          TransactionsRoutes.handleDeleteTransaction(userId, id),
        ).pipe(
          Effect.withSpan("transaction.delete", {
            attributes: { "user.id": userId, "transaction.id": id },
          }),
        );
      if (method === "POST" && id && action === "restore")
        return yield* TransactionsRoutes.handleRestoreTransaction(userId, id);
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
        return yield* SubscriptionsRoutes.handleCreateSubscription(userId, request).pipe(
          Effect.withSpan("subscription.create", { attributes: { "user.id": userId } }),
        );
      if (method === "PUT" && id)
        return yield* SubscriptionsRoutes.handleUpdateSubscription(userId, id, request).pipe(
          Effect.withSpan("subscription.update", {
            attributes: { "user.id": userId, "subscription.id": id },
          }),
        );
      if (method === "DELETE" && id)
        return yield* SubscriptionsRoutes.handleDeleteSubscription(userId, id).pipe(
          Effect.withSpan("subscription.delete", {
            attributes: { "user.id": userId, "subscription.id": id },
          }),
        );
      if (method === "POST" && id && action === "restore")
        return yield* SubscriptionsRoutes.handleRestoreSubscription(userId, id);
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
        return yield* InvestmentsRoutes.handleCreateInvestment(userId, request).pipe(
          Effect.withSpan("investment.create", { attributes: { "user.id": userId } }),
        );
      if (method === "PUT" && id)
        return yield* InvestmentsRoutes.handleUpdateInvestment(userId, id, request).pipe(
          Effect.withSpan("investment.update", {
            attributes: { "user.id": userId, "investment.id": id },
          }),
        );
      if (method === "DELETE" && id)
        return yield* InvestmentsRoutes.handleDeleteInvestment(userId, id).pipe(
          Effect.withSpan("investment.delete", {
            attributes: { "user.id": userId, "investment.id": id },
          }),
        );
      if (method === "POST" && id && action === "restore")
        return yield* InvestmentsRoutes.handleRestoreInvestment(userId, id);
    }

    if (resource === "goals") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id) return yield* GoalsRoutes.handleListGoals(userId, url);
      if (method === "GET" && id === "summary")
        return yield* GoalsRoutes.handleGetGoalsSummary(userId);
      if (method === "GET" && id) return yield* GoalsRoutes.handleGetGoal(userId, id);
      if (method === "POST" && !id)
        return yield* GoalsRoutes.handleCreateGoal(userId, request).pipe(
          Effect.withSpan("goal.create", { attributes: { "user.id": userId } }),
        );
      if (method === "POST" && id && action === "contribute")
        return yield* GoalsRoutes.handleContributeToGoal(userId, id, request).pipe(
          Effect.withSpan("goal.contribute", {
            attributes: { "user.id": userId, "goal.id": id },
          }),
        );
      if (method === "PUT" && id)
        return yield* GoalsRoutes.handleUpdateGoal(userId, id, request).pipe(
          Effect.withSpan("goal.update", {
            attributes: { "user.id": userId, "goal.id": id },
          }),
        );
      if (method === "DELETE" && id)
        return yield* GoalsRoutes.handleDeleteGoal(userId, id).pipe(
          Effect.withSpan("goal.delete", {
            attributes: { "user.id": userId, "goal.id": id },
          }),
        );
      if (method === "POST" && id && action === "restore")
        return yield* GoalsRoutes.handleRestoreGoal(userId, id);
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

    if (resource === "data") {
      const userId = yield* requireAuth();
      if (method === "POST" && id === "import")
        return yield* DataRoutes.handleImportData(userId, request).pipe(
          Effect.withSpan("data.import", { attributes: { "user.id": userId } }),
        );
      if (method === "GET" && id === "export") return yield* DataRoutes.handleExportData(userId);
      if (method === "DELETE" && !id) return yield* DataRoutes.handleEraseData(userId);
    }

    if (resource === "insights") {
      const userId = yield* requireAuth();
      if (method === "GET" && id === "cashflow")
        return yield* InsightsRoutes.handleGetInsightsCashflow(userId, url);
      if (method === "GET" && !id) return yield* InsightsRoutes.handleGetInsights(userId, url);
    }

    if (resource === "budgets") {
      const userId = yield* requireAuth();
      if (method === "GET" && id === "status")
        return yield* BudgetsRoutes.handleGetBudgetStatus(userId, url);
      if (method === "PUT" && id === "order")
        return yield* BudgetsRoutes.handleReorderBudgets(userId, request);
      if (method === "GET" && !id) return yield* BudgetsRoutes.handleListBudgets(userId);
      if (method === "POST" && !id) return yield* BudgetsRoutes.handleCreateBudget(userId, request);
      if (method === "PUT" && id) return yield* BudgetsRoutes.handleUpdateBudget(userId, id, request);
      if (method === "DELETE" && id) return yield* BudgetsRoutes.handleDeleteBudget(userId, id);
      if (method === "POST" && id && action === "restore")
        return yield* BudgetsRoutes.handleRestoreBudget(userId, id);
    }

    if (resource === "quick-add") {
      const userId = yield* requireAuth();
      if (method === "GET" && !id) return yield* QuickAddRoutes.handleListTemplates(userId);
      if (method === "POST" && !id) return yield* QuickAddRoutes.handleCreateTemplate(userId, request);
      if (method === "POST" && id && action === "log")
        return yield* QuickAddRoutes.handleLogTemplate(userId, id);
      if (method === "PUT" && id) return yield* QuickAddRoutes.handleUpdateTemplate(userId, id, request);
      if (method === "DELETE" && id) return yield* QuickAddRoutes.handleDeleteTemplate(userId, id);
      if (method === "POST" && id && action === "restore")
        return yield* QuickAddRoutes.handleRestoreTemplate(userId, id);
    }

    if (resource === "ai") {
      const userId = yield* requireAuth();
      if (method === "POST" && id === "receipt") return yield* AiRoutes.handleScanReceipt(userId, request, env.AI);
      if (method === "POST" && id === "categorize")
        return yield* AiRoutes.handleCategorize(userId, request, env.AI);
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

  return workerTelemetry.runPromise(
    env,
    runnable.pipe(
      Effect.exit,
      Effect.flatMap((exit) =>
        Exit.isFailure(exit) ? errorResponse(exit.cause) : Effect.succeed(exit.value),
      ),
      Effect.tap((response) =>
        Effect.annotateCurrentSpan("http.response.status_code", response.status),
      ),
      Effect.flatMap(withTraceparent),
      Effect.withSpan("http.request", requestSpan),
    ),
  );
}

const isShapeRoute = (pathname: string): boolean =>
  pathname === "/v1/shape" || pathname.startsWith("/v1/shape/");

function isApiRoute(pathname: string): boolean {
  return (
    pathname.startsWith("/api/") ||
    pathname === "/api" ||
    pathname === "/health" ||
    isShapeRoute(pathname) ||
    isOtlpProxyPath(pathname)
  );
}

async function forwardShapeRequest(request: Request, env: Env): Promise<Response> {
  return workerTelemetry.runPromise(
    env,
    Effect.tryPromise(() => forwardShape(request, env)).pipe(
      Effect.tap((response) =>
        Effect.annotateCurrentSpan("http.response.status_code", response.status),
      ),
      Effect.flatMap(withTraceparent),
      Effect.withSpan("shape.forward", {
        kind: "server",
        parent: parentFrom(request),
        attributes: {
          "http.request.method": request.method,
          "url.path": new URL(request.url).pathname,
          "shape.table": new URL(request.url).searchParams.get("table") ?? "",
        },
      }),
    ),
  );
}

async function forwardShape(request: Request, env: Env): Promise<Response> {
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
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      const url = new URL(request.url);

      if (request.method === "OPTIONS") {
        return new Response(null, {
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Content-Encoding, Authorization, traceparent",
            "Access-Control-Max-Age": "86400",
          },
        });
      }

      if (isShapeRoute(url.pathname)) {
        return await forwardShapeRequest(request, env);
      }

      if (isOtlpProxyPath(url.pathname)) {
        return withCorsHeaders(await proxyOtlpRequest(request, env));
      }

      if (!isApiRoute(url.pathname) && env.ASSETS) {
        return await env.ASSETS.fetch(request);
      }

      const response = await handleRequest(request, env);

      return withCorsHeaders(response);
    } catch (error) {
      await workerTelemetry.recordUnhandled(env, error);
      throw error;
    } finally {
      ctx.waitUntil(workerTelemetry.flush(env, telemetryEnv(env)));
    }
  },

  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    const connectionString = env.HYPERDRIVE?.connectionString ?? env.DATABASE_URL;

    try {
      await workerTelemetry.runPromise(
        env,
        Effect.gen(function* () {
          if (!connectionString) {
            yield* Effect.logError("[Cron] Database not configured");
            return;
          }

          const result = yield* dispatchCronJob(event.scheduledTime, event.cron, connectionString);

          yield* Effect.log("[Cron] Job result:", JSON.stringify(result));
        }).pipe(
          Effect.withSpan("cron.run", {
            attributes: { "cron.schedule": event.cron },
          }),
        ),
      );
    } catch (error) {
      await workerTelemetry.recordUnhandled(env, error);
      throw error;
    } finally {
      ctx.waitUntil(workerTelemetry.flush(env, telemetryEnv(env)));
    }
  },
};
