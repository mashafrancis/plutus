import { getNodeAutoInstrumentations } from "@opentelemetry/auto-instrumentations-node";
import { OTLPLogExporter } from "@opentelemetry/exporter-logs-otlp-http";
import { OTLPMetricExporter } from "@opentelemetry/exporter-metrics-otlp-http";
import { OTLPTraceExporter } from "@opentelemetry/exporter-trace-otlp-http";
import { resourceFromAttributes } from "@opentelemetry/resources";
import { BatchLogRecordProcessor, LoggerProvider } from "@opentelemetry/sdk-logs";
import { PeriodicExportingMetricReader } from "@opentelemetry/sdk-metrics";
import { NodeSDK } from "@opentelemetry/sdk-node";
import { logs } from "@opentelemetry/api-logs";

const MAPLE_ENDPOINT_DEFAULT = "https://ingest.maple.dev";
const VCS_REPOSITORY_URL = "https://github.com/mashafrancis/plutus";

function mapleHeaders(token) {
  return { Authorization: `Bearer ${token}` };
}

function getDeploymentEnvironment() {
  if (process.env.VERCEL_ENV) {
    return process.env.VERCEL_ENV;
  }
  if (process.env.CLOUDFLARE_ENV) {
    return process.env.CLOUDFLARE_ENV;
  }
  if (process.env.NODE_ENV === "production") {
    return "production";
  }
  if (process.env.NODE_ENV === "development") {
    return "development";
  }
  return "local";
}

function getVcsRevision() {
  return (
    process.env.VERCEL_GIT_COMMIT_SHA ??
    process.env.GITHUB_SHA ??
    process.env.CF_PAGES_COMMIT_SHA ??
    process.env.RAILWAY_GIT_COMMIT_SHA ??
    process.env.SOURCE_COMMIT ??
    process.env.GIT_COMMIT
  );
}

function buildResourceAttributes(serviceName) {
  const attributes = {
    "service.name": serviceName,
    "deployment.environment.name": getDeploymentEnvironment(),
    "vcs.repository.url.full": VCS_REPOSITORY_URL,
  };

  const revision = getVcsRevision();
  if (revision) {
    attributes["service.version"] = revision;
    attributes["vcs.ref.head.revision"] = revision;
  }

  return attributes;
}

let sdk;

export function initNodeObservability() {
  if (sdk) {
    return sdk;
  }

  const ingestKey = process.env.MAPLE_INGEST_KEY;
  if (!ingestKey) {
    console.info("[Maple] No MAPLE_INGEST_KEY set, skipping Node telemetry");
    return null;
  }

  const endpoint = process.env.MAPLE_ENDPOINT || MAPLE_ENDPOINT_DEFAULT;
  const headers = mapleHeaders(ingestKey);
  const resource = resourceFromAttributes(
    buildResourceAttributes("plutus-web-server"),
  );

  const traceExporter = new OTLPTraceExporter({
    url: `${endpoint}/v1/traces`,
    headers,
  });

  const logExporter = new OTLPLogExporter({
    url: `${endpoint}/v1/logs`,
    headers,
  });

  const metricExporter = new OTLPMetricExporter({
    url: `${endpoint}/v1/metrics`,
    headers,
  });

  const loggerProvider = new LoggerProvider({ resource });
  loggerProvider.addLogRecordProcessor(new BatchLogRecordProcessor(logExporter));
  logs.setGlobalLoggerProvider(loggerProvider);

  sdk = new NodeSDK({
    resource,
    traceExporter,
    metricReader: new PeriodicExportingMetricReader({
      exporter: metricExporter,
      exportIntervalMillis: 10_000,
    }),
    instrumentations: [getNodeAutoInstrumentations()],
  });

  sdk.start();

  const shutdown = async () => {
    await loggerProvider.shutdown();
    await sdk.shutdown();
  };

  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);

  return sdk;
}
