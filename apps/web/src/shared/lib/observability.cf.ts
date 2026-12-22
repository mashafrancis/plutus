import { instrument, type ResolveConfigFn } from "@microlabs/otel-cf-workers";

import { MAPLE_ENDPOINT_DEFAULT, buildResourceAttributes, mapleHeaders } from "./observability";

export const createCloudflareTelemetryConfig = (
  ingestKey: string | undefined,
  endpoint?: string,
): ResolveConfigFn => {
  return () => {
    const resourceAttrs = buildResourceAttributes("plutus-web-cf");

    if (!ingestKey) {
      return {
        exporter: {
          url: `${MAPLE_ENDPOINT_DEFAULT}/v1/traces`,
          headers: {},
        },
        service: {
          name: resourceAttrs["service.name"],
          version: resourceAttrs["service.version"],
        },
      };
    }

    return {
      exporter: {
        url: `${endpoint || MAPLE_ENDPOINT_DEFAULT}/v1/traces`,
        headers: mapleHeaders(ingestKey),
      },
      service: {
        name: resourceAttrs["service.name"],
        version: resourceAttrs["service.version"],
      },
    };
  };
};

type CloudflareHandler = {
  fetch: (
    request: Request,
    env?: Record<string, unknown>,
    ctx?: { waitUntil(promise: Promise<unknown>): void; passThroughOnException(): void },
  ) => Response | Promise<Response>;
};

export function instrumentCloudflareHandler(handler: CloudflareHandler): CloudflareHandler {
  const ingestKey =
    typeof process !== "undefined" ? process.env.MAPLE_INGEST_KEY : undefined;
  const endpoint =
    typeof process !== "undefined" ? process.env.MAPLE_ENDPOINT : undefined;

  return instrument(handler, createCloudflareTelemetryConfig(ingestKey, endpoint));
}
