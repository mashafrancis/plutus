import {
  MAPLE_ENDPOINT_DEFAULT,
  VCS_REPOSITORY_URL,
  getDeploymentEnvironment,
  getVcsRevision,
  mapleHeaders,
} from "./observability";

const SERVICE_NAME = "plutus-web-cf";

type AttributeValue = string | number | boolean;

interface PendingSpan {
  traceId: string;
  spanId: string;
  parentSpanId?: string;
  name: string;
  startTimeUnixNano: string;
  endTimeUnixNano?: string;
  attributes: Record<string, AttributeValue>;
  statusCode: number;
  statusMessage?: string;
  events: Array<{
    name: string;
    timeUnixNano: string;
    attributes: Record<string, AttributeValue>;
  }>;
}

interface PendingLog {
  body: string;
  severityText: string;
  timeUnixNano: string;
  traceId?: string;
  spanId?: string;
  attributes: Record<string, AttributeValue>;
}

const spanBuffer: PendingSpan[] = [];
const logBuffer: PendingLog[] = [];
let activeSpan: PendingSpan | null = null;

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function nowUnixNano(): string {
  return String(Date.now() * 1_000_000);
}

function resourceAttributes(): Array<{ key: string; value: { stringValue: string } }> {
  const attributes = [
    { key: "service.name", value: { stringValue: SERVICE_NAME } },
    {
      key: "deployment.environment.name",
      value: { stringValue: getDeploymentEnvironment() },
    },
    { key: "vcs.repository.url.full", value: { stringValue: VCS_REPOSITORY_URL } },
  ];

  const revision = getVcsRevision();
  if (revision) {
    attributes.push({
      key: "service.version",
      value: { stringValue: revision },
    });
    attributes.push({
      key: "vcs.ref.head.revision",
      value: { stringValue: revision },
    });
  }

  return attributes;
}

function toOtelAttributes(
  attributes: Record<string, AttributeValue>,
): Array<{ key: string; value: { stringValue?: string; intValue?: string; boolValue?: boolean } }> {
  return Object.entries(attributes).map(([key, value]) => {
    if (typeof value === "boolean") {
      return { key, value: { boolValue: value } };
    }
    if (typeof value === "number") {
      return { key, value: { intValue: String(value) } };
    }
    return { key, value: { stringValue: value } };
  });
}

async function postMapleOtlp(
  path: string,
  body: unknown,
  env: { MAPLE_INGEST_KEY?: string; MAPLE_ENDPOINT?: string },
): Promise<number> {
  const ingestKey = env.MAPLE_INGEST_KEY;
  if (!ingestKey) {
    return 0;
  }

  const endpoint = env.MAPLE_ENDPOINT || MAPLE_ENDPOINT_DEFAULT;

  try {
    const response = await fetch(`${endpoint}${path}`, {
      method: "POST",
      headers: {
        ...mapleHeaders(ingestKey),
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return response.status;
  } catch {
    return 0;
  }
}

function enqueueSpan(span: PendingSpan): void {
  spanBuffer.push(span);
}

function enqueueLog(log: PendingLog): void {
  logBuffer.push(log);
}

export function recordMapleLog(
  body: string,
  severityText: "INFO" | "ERROR" | "DEBUG" | "WARN" = "INFO",
  attributes: Record<string, AttributeValue> = {},
): void {
  enqueueLog({
    body,
    severityText,
    timeUnixNano: nowUnixNano(),
    traceId: activeSpan?.traceId,
    spanId: activeSpan?.spanId,
    attributes,
  });
}

export async function withMapleSpan<T>(
  name: string,
  attributes: Record<string, AttributeValue>,
  fn: () => Promise<T>,
): Promise<T> {
  const span: PendingSpan = {
    traceId: activeSpan?.traceId ?? randomHex(16),
    spanId: randomHex(8),
    parentSpanId: activeSpan?.spanId,
    name,
    startTimeUnixNano: nowUnixNano(),
    attributes: { ...attributes, outcome: "success" },
    statusCode: 1,
    events: [],
  };

  const previousSpan = activeSpan;
  activeSpan = span;

  try {
    const result = await fn();
    span.attributes.outcome = "success";
    return result;
  } catch (error) {
    span.statusCode = 2;
    span.statusMessage = error instanceof Error ? error.message : "error";
    span.attributes.outcome = "error";
    span.attributes["error.type"] =
      error instanceof Error ? error.name.toLowerCase() : "unknown_error";
    span.events.push({
      name: "exception",
      timeUnixNano: nowUnixNano(),
      attributes: {
        "exception.message": error instanceof Error ? error.message : "Unknown error",
      },
    });
    throw error;
  } finally {
    span.endTimeUnixNano = nowUnixNano();
    enqueueSpan(span);
    activeSpan = previousSpan;
  }
}

export async function flushMapleOtlp(env: {
  MAPLE_INGEST_KEY?: string;
  MAPLE_ENDPOINT?: string;
}): Promise<{ traces: number; logs: number }> {
  const results = { traces: 0, logs: 0 };

  if (!env.MAPLE_INGEST_KEY) {
    spanBuffer.length = 0;
    logBuffer.length = 0;
    return results;
  }

  if (spanBuffer.length > 0) {
    const spans = spanBuffer.splice(0, spanBuffer.length);
    results.traces = await postMapleOtlp(
      "/v1/traces",
      {
        resourceSpans: [
          {
            resource: { attributes: resourceAttributes() },
            scopeSpans: [
              {
                scope: { name: SERVICE_NAME },
                spans: spans.map((span) => ({
                  traceId: span.traceId,
                  spanId: span.spanId,
                  parentSpanId: span.parentSpanId,
                  name: span.name,
                  kind: 1,
                  startTimeUnixNano: span.startTimeUnixNano,
                  endTimeUnixNano: span.endTimeUnixNano ?? nowUnixNano(),
                  attributes: toOtelAttributes(span.attributes),
                  status: {
                    code: span.statusCode,
                    message: span.statusMessage,
                  },
                  events: span.events.map((event) => ({
                    name: event.name,
                    timeUnixNano: event.timeUnixNano,
                    attributes: toOtelAttributes(event.attributes),
                  })),
                })),
              },
            ],
          },
        ],
      },
      env,
    );
  }

  if (logBuffer.length > 0) {
    const logs = logBuffer.splice(0, logBuffer.length);
    results.logs = await postMapleOtlp(
      "/v1/logs",
      {
        resourceLogs: [
          {
            resource: { attributes: resourceAttributes() },
            scopeLogs: [
              {
                scope: { name: SERVICE_NAME },
                logRecords: logs.map((log) => ({
                  timeUnixNano: log.timeUnixNano,
                  severityText: log.severityText,
                  body: { stringValue: log.body },
                  attributes: toOtelAttributes(log.attributes),
                  traceId: log.traceId,
                  spanId: log.spanId,
                })),
              },
            ],
          },
        ],
      },
      env,
    );
  }

  return results;
}

export function createMapleMiddleware() {
  return {
    wrapFetch<
      Env extends { MAPLE_INGEST_KEY?: string; MAPLE_ENDPOINT?: string },
      Ctx extends { waitUntil(promise: Promise<unknown>): void },
    >(
      handler: (request: Request, env: Env, ctx: Ctx) => Response | Promise<Response>,
    ): (request: Request, env: Env, ctx: Ctx) => Promise<Response> {
      return async (request: Request, env: Env, ctx: Ctx): Promise<Response> => {
        const url = new URL(request.url);

        return withMapleSpan(
          "http.server.request",
          {
            "http.request.method": request.method,
            "url.path": url.pathname,
            "url.query": url.search,
            "http.route": url.pathname,
          },
          async () => {
            try {
              const response = await handler(request, env, ctx);

              recordMapleLog(`${request.method} ${url.pathname}`, "INFO", {
                "http.request.method": request.method,
                "url.path": url.pathname,
                "http.response.status_code": response.status,
              });

              ctx.waitUntil(flushMapleOtlp(env));

              return response;
            } catch (error) {
              recordMapleLog(
                `Request failed: ${error instanceof Error ? error.message : "Unknown error"}`,
                "ERROR",
                {
                  "http.request.method": request.method,
                  "url.path": url.pathname,
                },
              );

              ctx.waitUntil(flushMapleOtlp(env));

              throw error;
            }
          },
        );
      };
    },
  };
}
