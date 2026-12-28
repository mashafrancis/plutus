/**
 * Browser OTLP proxy.
 *
 * The SPA posts traces, logs, and metrics to same-origin `/otlp` with no ingest
 * token. This Worker reads the token from its own env and injects Loglane
 * headers on the upstream request. Client-supplied ingest headers are dropped.
 */
import { readEnvValue, type WorkerEnvRecord } from "./worker-otlp.js";

export type OtlpSignal = "traces" | "logs" | "metrics";

const MAX_BODY_BYTES = 10 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 10_000;
const DEFAULT_OTLP_ENDPOINT = "https://otel.loglane.dev";
const DEFAULT_DATASET = "plutus";

const jsonError = (status: number, error: string): Response =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export const isOtlpProxyPath = (pathname: string): boolean =>
  pathname === "/otlp" || pathname.startsWith("/otlp/");

const isOtlpSignal = (value: string): value is OtlpSignal =>
  value === "traces" || value === "logs" || value === "metrics";

export const otlpSignalFromPath = (pathname: string): OtlpSignal | undefined => {
  const prefix = "/otlp/v1/";
  if (!pathname.startsWith(prefix)) {
    return undefined;
  }
  const signal = pathname.slice(prefix.length);
  return isOtlpSignal(signal) ? signal : undefined;
};

const mediaType = (contentType: string): string =>
  contentType.split(";")[0]?.trim().toLowerCase() ?? "";

const isSupportedContentType = (contentType: string | null): contentType is string => {
  if (contentType === null) {
    return false;
  }
  const type = mediaType(contentType);
  return type === "application/json" || type === "application/x-protobuf";
};

export const parseOtlpHeaders = (value: string | undefined): Record<string, string> => {
  const headers: Record<string, string> = {};
  if (value === undefined) {
    return headers;
  }
  for (const part of value.split(",")) {
    const trimmed = part.trim();
    if (trimmed.length === 0) {
      continue;
    }
    const separator = trimmed.indexOf("=");
    if (separator <= 0) {
      continue;
    }
    const name = trimmed.slice(0, separator).trim().toLowerCase();
    const headerValue = trimmed.slice(separator + 1).trim();
    if (name.length > 0 && headerValue.length > 0) {
      headers[name] = headerValue;
    }
  }
  return headers;
};

export const ingestHeadersFromEnv = (env: WorkerEnvRecord): Record<string, string> | undefined => {
  const headers = parseOtlpHeaders(readEnvValue(env, "OTEL_EXPORTER_OTLP_HEADERS"));
  const token = readEnvValue(env, "LOGLANE_INGEST_TOKEN") ?? headers["x-loglane-token"];
  if (token === undefined) {
    return undefined;
  }
  headers["x-loglane-token"] = token;
  headers["x-loglane-dataset"] =
    readEnvValue(env, "LOGLANE_DATASET") ?? headers["x-loglane-dataset"] ?? DEFAULT_DATASET;
  return headers;
};

const trimTrailingSlash = (value: string): string =>
  value.endsWith("/") ? value.slice(0, -1) : value;

export const upstreamOtlpUrl = (env: WorkerEnvRecord, signal: OtlpSignal): string => {
  const specific = readEnvValue(env, `OTEL_EXPORTER_OTLP_${signal.toUpperCase()}_ENDPOINT`);
  if (specific !== undefined) {
    return specific;
  }
  const base = trimTrailingSlash(
    readEnvValue(env, "OTEL_EXPORTER_OTLP_ENDPOINT") ?? DEFAULT_OTLP_ENDPOINT,
  );
  return `${base}/v1/${signal}`;
};

const declaredBodyTooLarge = (request: Request): boolean => {
  const contentLength = request.headers.get("content-length");
  if (contentLength === null || !/^\d+$/.test(contentLength)) {
    return false;
  }
  return Number(contentLength) > MAX_BODY_BYTES;
};

const proxyResponse = (upstream: Response, body: ArrayBuffer): Response => {
  const headers = new Headers();
  const contentType = upstream.headers.get("content-type");
  if (contentType !== null) {
    headers.set("content-type", contentType);
  }
  const retryAfter = upstream.headers.get("retry-after");
  if (retryAfter !== null) {
    headers.set("retry-after", retryAfter);
  }
  return new Response(body.byteLength === 0 ? null : body, {
    status: upstream.status,
    headers,
  });
};

export const proxyOtlpRequest = async (
  request: Request,
  env: WorkerEnvRecord,
): Promise<Response> => {
  const signal = otlpSignalFromPath(new URL(request.url).pathname);
  if (signal === undefined) {
    return jsonError(404, "Not found");
  }
  if (request.method !== "POST") {
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  }

  const contentType = request.headers.get("content-type");
  if (!isSupportedContentType(contentType)) {
    return new Response(null, { status: 415 });
  }
  if (declaredBodyTooLarge(request)) {
    return new Response(null, { status: 413 });
  }

  const ingestHeaders = ingestHeadersFromEnv(env);
  if (ingestHeaders === undefined) {
    return jsonError(503, "OTLP ingest is not configured");
  }

  const body = await request.arrayBuffer();
  if (body.byteLength > MAX_BODY_BYTES) {
    return new Response(null, { status: 413 });
  }

  const outboundHeaders = new Headers();
  outboundHeaders.set("content-type", contentType);
  const contentEncoding = request.headers.get("content-encoding");
  if (contentEncoding !== null && contentEncoding.length > 0) {
    outboundHeaders.set("content-encoding", contentEncoding);
  }
  outboundHeaders.set("accept-encoding", "identity");
  for (const [name, value] of Object.entries(ingestHeaders)) {
    outboundHeaders.set(name, value);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    const upstream = await fetch(upstreamOtlpUrl(env, signal), {
      method: "POST",
      headers: outboundHeaders,
      body,
      signal: controller.signal,
    });
    return proxyResponse(upstream, await upstream.arrayBuffer());
  } catch {
    return new Response(null, { status: controller.signal.aborted ? 504 : 502 });
  } finally {
    clearTimeout(timer);
  }
};
