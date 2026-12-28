import { Maple } from "@maple-dev/effect-sdk/client";
/**
 * Browser telemetry: Maple stays, and OTLP goes to same-origin `/otlp`.
 *
 * The ingest token is never read here. The API Worker injects it when it
 * forwards the payload to Loglane. Maple's client layer owns Tracer.Tracer, so
 * Maple and OTLP tracers are fanned out.
 */
import { Context, Effect, Layer, Tracer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Otlp, OtlpSerialization } from "effect/observability";

import { fanOutTracer } from "./tracer-fanout";

const SERVICE_NAME = "plutus-web";
const SERVICE_VERSION = "0.0.0";

const mapleLayer = Maple.layer({
  serviceName: SERVICE_NAME,
  serviceVersion: SERVICE_VERSION,
  endpoint: "https://ingest.maple.dev",
  ingestKey: "maple_pk_Fm-4vxgt-mPWv39JOBA4jg2oX9_9qiUV",
  environment: import.meta.env.MODE,
});

const otlpLayer = Otlp.layer({
  baseUrl: "/otlp",
  resource: {
    serviceName: SERVICE_NAME,
    serviceVersion: SERVICE_VERSION,
    attributes: {
      "deployment.environment": import.meta.env.MODE,
      "service.version": SERVICE_VERSION,
    },
  },
}).pipe(Layer.provide(OtlpSerialization.layerProtobuf), Layer.provide(FetchHttpClient.layer));

export const browserTelemetryLayer = Layer.fromBuildMemo((memoMap, scope) =>
  Effect.gen(function* () {
    const mapleContext = yield* Layer.buildWithMemoMap(mapleLayer, memoMap, scope);
    const otlpContext = yield* Layer.buildWithMemoMap(otlpLayer, memoMap, scope);
    const merged = Context.merge(mapleContext, otlpContext);
    const mapleTracer = Context.get(mapleContext, Tracer.Tracer);
    const otlpTracer = Context.get(otlpContext, Tracer.Tracer);
    return Context.add(merged, Tracer.Tracer, fanOutTracer(otlpTracer, mapleTracer));
  }),
);
