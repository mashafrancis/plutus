import { afterEach, describe, expect, it } from "vitest";

import { ingestHeadersFromEnv, proxyOtlpRequest, upstreamOtlpUrl } from "./otlp-proxy.js";

const TOKEN = "test-ingest-token";

const protobufRequest = (path: string, headers?: HeadersInit): Request =>
  new Request(`https://plutus.test${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/x-protobuf",
      ...headers,
    },
    body: new Uint8Array([1, 2, 3]),
  });

describe("OTLP proxy env", () => {
  it("reads the ingest token from Worker env and defaults the dataset", () => {
    expect(ingestHeadersFromEnv({ LOGLANE_INGEST_TOKEN: TOKEN })).toEqual({
      "x-loglane-token": TOKEN,
      "x-loglane-dataset": "my-app",
    });
    expect(
      ingestHeadersFromEnv({
        OTEL_EXPORTER_OTLP_HEADERS: `x-loglane-token=${TOKEN},x-loglane-dataset=my-app`,
      }),
    ).toEqual({
      "x-loglane-token": TOKEN,
      "x-loglane-dataset": "my-app",
    });
    expect(ingestHeadersFromEnv({ ENVIRONMENT: "development" })).toBeUndefined();
  });

  it("builds the Loglane signal URL from the OTLP endpoint", () => {
    expect(
      upstreamOtlpUrl({ OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.loglane.dev/" }, "traces"),
    ).toBe("https://otel.loglane.dev/v1/traces");
  });
});

describe("proxyOtlpRequest", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("forwards protobuf and injects ingest headers on the Worker", async () => {
    const posts: Array<{
      url: string;
      token: string | null;
      dataset: string | null;
      contentType: string | null;
    }> = [];
    globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const headers = new Headers(init?.headers);
      posts.push({
        url,
        token: headers.get("x-loglane-token"),
        dataset: headers.get("x-loglane-dataset"),
        contentType: headers.get("content-type"),
      });
      return new Response(null, { status: 200, headers: { "retry-after": "1" } });
    };

    const response = await proxyOtlpRequest(
      protobufRequest("/otlp/v1/traces", { "x-loglane-token": "spoofed-browser-token" }),
      { LOGLANE_INGEST_TOKEN: TOKEN, LOGLANE_DATASET: "my-app" },
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("retry-after")).toBe("1");
    expect(response.headers.get("x-loglane-token")).toBeNull();
    expect(posts).toEqual([
      {
        url: "https://otel.loglane.dev/v1/traces",
        token: TOKEN,
        dataset: "my-app",
        contentType: "application/x-protobuf",
      },
    ]);
  });

  it("does not forward when the ingest token is missing", async () => {
    let called = false;
    globalThis.fetch = async () => {
      called = true;
      return new Response(null, { status: 200 });
    };

    const response = await proxyOtlpRequest(protobufRequest("/otlp/v1/logs"), {
      ENVIRONMENT: "development",
    });

    expect(response.status).toBe(503);
    expect(called).toBe(false);
    expect(await response.text()).not.toContain(TOKEN);
  });

  it("rejects non-POST methods and unsupported content types", async () => {
    const env = { LOGLANE_INGEST_TOKEN: TOKEN };
    const getResponse = await proxyOtlpRequest(
      new Request("https://plutus.test/otlp/v1/metrics"),
      env,
    );
    const typeResponse = await proxyOtlpRequest(
      new Request("https://plutus.test/otlp/v1/metrics", {
        method: "POST",
        headers: { "content-type": "text/plain" },
        body: "nope",
      }),
      env,
    );

    expect(getResponse.status).toBe(405);
    expect(typeResponse.status).toBe(415);
  });
});
