const SUPERLOG_ENDPOINT = "https://intake.superlog.sh";
const SUPERLOG_PUBLIC_TOKEN =
  "sl_public_uNk-VyQWrcw5A__1Ea3Yo0N5rk_8eU3Whm8Sh-jK02s";
const MAPLE_ENDPOINT_DEFAULT = "https://ingest.maple.dev";
const VCS_REPOSITORY_URL = "https://github.com/mashafrancis/plutus";
const SERVICE_NAME = "plutus-convex";

type AttributeValue = string | number | boolean;

interface ActiveSpan {
  traceId: string;
  spanId: string;
  name: string;
  startTimeUnixNano: string;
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

interface PendingMetric {
  name: string;
  kind: "counter" | "histogram";
  value: number;
  timeUnixNano: string;
  attributes: Record<string, AttributeValue>;
}

const spanBuffer: ActiveSpan[] = [];
const logBuffer: PendingLog[] = [];
const metricBuffer: PendingMetric[] = [];

const counterTotals = new Map<string, number>();

let activeSpan: ActiveSpan | null = null;

function superlogHeaders(): Record<string, string> {
  return { "x-api-key": SUPERLOG_PUBLIC_TOKEN };
}

function mapleHeaders(token: string): Record<string, string> {
  return { Authorization: `Bearer ${token}` };
}

function getMapleConfig(): { endpoint: string; ingestKey: string } | null {
  const ingestKey = process.env.MAPLE_INGEST_KEY;
  if (!ingestKey) {
    return null;
  }
  const endpoint = process.env.MAPLE_ENDPOINT || MAPLE_ENDPOINT_DEFAULT;
  return { endpoint, ingestKey };
}

function randomHex(bytes: number): string {
  const buffer = new Uint8Array(bytes);
  crypto.getRandomValues(buffer);
  return Array.from(buffer, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function nowUnixNano(): string {
  return String(Date.now() * 1_000_000);
}

function getDeploymentEnvironment(): string {
  if (process.env.CONVEX_CLOUD_URL) {
    return "production";
  }
  if (process.env.LOG_LEVEL === "DEBUG") {
    return "development";
  }
  return "local";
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

  const revision =
    process.env.VERCEL_GIT_COMMIT_SHA ??
    process.env.GITHUB_SHA ??
    process.env.RAILWAY_GIT_COMMIT_SHA;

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

async function postOtlp(
  endpoint: string,
  path: string,
  body: unknown,
  headers: Record<string, string>,
): Promise<number> {
  try {
    const response = await fetch(`${endpoint}${path}`, {
      method: "POST",
      headers: {
        ...headers,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });
    return response.status;
  } catch {
    return 0;
  }
}

function enqueueSpan(span: ActiveSpan): void {
  spanBuffer.push(span);
}

function enqueueLog(log: PendingLog): void {
  logBuffer.push(log);
}

function enqueueMetric(metric: PendingMetric): void {
  metricBuffer.push(metric);
}

export function recordLog(
  body: string,
  severityText: "INFO" | "ERROR" | "DEBUG" = "INFO",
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

export function incrementCounter(
  name: string,
  value = 1,
  attributes: Record<string, AttributeValue> = {},
): void {
  const key = `${name}:${JSON.stringify(attributes)}`;
  counterTotals.set(key, (counterTotals.get(key) ?? 0) + value);

  enqueueMetric({
    name,
    kind: "counter",
    value,
    timeUnixNano: nowUnixNano(),
    attributes,
  });
}

export function recordHistogram(
  name: string,
  value: number,
  attributes: Record<string, AttributeValue> = {},
): void {
  enqueueMetric({
    name,
    kind: "histogram",
    value,
    timeUnixNano: nowUnixNano(),
    attributes,
  });
}

export async function withSpan<T>(
  name: string,
  attributes: Record<string, AttributeValue>,
  fn: () => Promise<T>,
): Promise<T> {
  const span: ActiveSpan = {
    traceId: randomHex(16),
    spanId: randomHex(8),
    name,
    startTimeUnixNano: nowUnixNano(),
    attributes: { ...attributes, outcome: "success" },
    statusCode: 1,
    events: [],
  };

  const previousSpan = activeSpan;
  activeSpan = span;
  const startedAt = Date.now();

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
        "exception.message":
          error instanceof Error ? error.message : "Unknown error",
      },
    });
    recordLog(`Operation failed: ${name}`, "ERROR", {
      "operation.name": name,
      outcome: "error",
    });
    throw error;
  } finally {
    recordHistogram(`${name}.duration`, Date.now() - startedAt, {
      outcome: String(span.attributes.outcome),
    });
    span.attributes["operation.duration_ms"] = Date.now() - startedAt;
    enqueueSpan(span);
    activeSpan = previousSpan;
    await flush();
  }
}

export async function flush(): Promise<{
  traces: number;
  logs: number;
  metrics: number;
}> {
  const results = { traces: 0, logs: 0, metrics: 0 };
  const mapleConfig = getMapleConfig();

  const resourceAttrs = resourceAttributes();

  if (spanBuffer.length > 0) {
    const spans = spanBuffer.splice(0, spanBuffer.length);
    const tracesPayload = {
      resourceSpans: [
        {
          resource: { attributes: resourceAttrs },
          scopeSpans: [
            {
              scope: { name: SERVICE_NAME },
              spans: spans.map((span) => ({
                traceId: span.traceId,
                spanId: span.spanId,
                name: span.name,
                kind: 1,
                startTimeUnixNano: span.startTimeUnixNano,
                endTimeUnixNano: nowUnixNano(),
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
    };

    const superlogPromise = postOtlp(
      SUPERLOG_ENDPOINT,
      "/v1/traces",
      tracesPayload,
      superlogHeaders(),
    );

    const maplePromise = mapleConfig
      ? postOtlp(
          mapleConfig.endpoint,
          "/v1/traces",
          tracesPayload,
          mapleHeaders(mapleConfig.ingestKey),
        )
      : Promise.resolve(0);

    const [superlogStatus] = await Promise.all([superlogPromise, maplePromise]);
    results.traces = superlogStatus;
  }

  if (logBuffer.length > 0) {
    const logs = logBuffer.splice(0, logBuffer.length);
    const logsPayload = {
      resourceLogs: [
        {
          resource: { attributes: resourceAttrs },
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
    };

    const superlogPromise = postOtlp(
      SUPERLOG_ENDPOINT,
      "/v1/logs",
      logsPayload,
      superlogHeaders(),
    );

    const maplePromise = mapleConfig
      ? postOtlp(
          mapleConfig.endpoint,
          "/v1/logs",
          logsPayload,
          mapleHeaders(mapleConfig.ingestKey),
        )
      : Promise.resolve(0);

    const [superlogStatus] = await Promise.all([superlogPromise, maplePromise]);
    results.logs = superlogStatus;
  }

  if (metricBuffer.length > 0) {
    const metrics = metricBuffer.splice(0, metricBuffer.length);
    const metricsPayload = {
      resourceMetrics: [
        {
          resource: { attributes: resourceAttrs },
          scopeMetrics: [
            {
              scope: { name: SERVICE_NAME },
              metrics: metrics.map((metric) => ({
                name: metric.name,
                unit: metric.kind === "histogram" ? "ms" : "1",
                sum:
                  metric.kind === "counter"
                    ? {
                        dataPoints: [
                          {
                            asInt: String(metric.value),
                            timeUnixNano: metric.timeUnixNano,
                            attributes: toOtelAttributes(metric.attributes),
                          },
                        ],
                        aggregationTemporality: 2,
                        isMonotonic: true,
                      }
                    : undefined,
                histogram:
                  metric.kind === "histogram"
                    ? {
                        dataPoints: [
                          {
                            count: "1",
                            sum: metric.value,
                            min: metric.value,
                            max: metric.value,
                            timeUnixNano: metric.timeUnixNano,
                            attributes: toOtelAttributes(metric.attributes),
                          },
                        ],
                        aggregationTemporality: 2,
                      }
                    : undefined,
              })),
            },
          ],
        },
      ],
    };

    const superlogPromise = postOtlp(
      SUPERLOG_ENDPOINT,
      "/v1/metrics",
      metricsPayload,
      superlogHeaders(),
    );

    const maplePromise = mapleConfig
      ? postOtlp(
          mapleConfig.endpoint,
          "/v1/metrics",
          metricsPayload,
          mapleHeaders(mapleConfig.ingestKey),
        )
      : Promise.resolve(0);

    const [superlogStatus] = await Promise.all([superlogPromise, maplePromise]);
    results.metrics = superlogStatus;
  }

  return results;
}
