import { Context, Effect, Exit, Layer, Option, Tracer } from "effect";
import { afterEach, describe, expect, it } from "vitest";

import {
  createWorkerTelemetry,
  fanOutTracer,
  otlpExportEnabled,
  otlpSignalEnabled,
  stringBindings,
} from "./worker-otlp.js";

describe("worker OTLP env", () => {
  it("keeps only string bindings", () => {
    expect(
      stringBindings({
        ENVIRONMENT: "development",
        HYPERDRIVE: { connectionString: "postgres://example" },
        COUNT: 1,
      }),
    ).toEqual({ ENVIRONMENT: "development" });
  });

  it("enables a signal only when the endpoint and otlp exporter are set", () => {
    expect(otlpExportEnabled({ ENVIRONMENT: "development" })).toBe(false);
    expect(
      otlpSignalEnabled(
        {
          OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.loglane.dev",
          OTEL_TRACES_EXPORTER: "otlp",
        },
        "TRACES",
      ),
    ).toBe(true);
    expect(
      otlpExportEnabled({
        OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.loglane.dev",
        OTEL_TRACES_EXPORTER: "otlp",
        OTEL_SDK_DISABLED: "true",
      }),
    ).toBe(false);
  });
});

class WritableSpan implements Tracer.Span {
  readonly _tag = "Span" as const;
  readonly name: string;
  readonly parent: Option.Option<Tracer.AnySpan>;
  readonly annotations: Context.Context<never>;
  readonly links: Array<Tracer.SpanLink>;
  readonly sampled: boolean;
  readonly kind: Tracer.SpanKind;
  readonly attributes = new Map<string, unknown>();
  status: Tracer.SpanStatus;
  traceId: string;
  spanId: string;

  constructor(options: Parameters<Tracer.Tracer["span"]>[0]) {
    this.name = options.name;
    this.parent = options.parent;
    this.annotations = options.annotations;
    this.links = [...options.links];
    this.sampled = options.sampled;
    this.kind = options.kind;
    this.status = { _tag: "Started", startTime: options.startTime };
    this.traceId = Option.isSome(options.parent) ? options.parent.value.traceId : "secondary-trace";
    this.spanId = "secondary-span";
  }

  end(endTime: bigint, exit: Exit.Exit<unknown, unknown>): void {
    if (this.status._tag === "Ended") return;
    this.status = { _tag: "Ended", startTime: this.status.startTime, endTime, exit };
  }

  attribute(key: string, value: unknown): void {
    this.attributes.set(key, value);
  }

  event(): void {}

  addLinks(links: ReadonlyArray<Tracer.SpanLink>): void {
    this.links.push(...links);
  }
}

describe("fanOutTracer", () => {
  it("shares ids and ends both destination spans", async () => {
    const primarySpans: Array<Tracer.NativeSpan> = [];
    const secondarySpans: Array<WritableSpan> = [];
    const primary = Tracer.make({
      span(options) {
        const span = new Tracer.NativeSpan(options);
        primarySpans.push(span);
        return span;
      },
    });
    const secondary = Tracer.make({
      span(options) {
        const span = new WritableSpan(options);
        secondarySpans.push(span);
        return span;
      },
    });

    await Effect.runPromise(
      Effect.void.pipe(
        Effect.withSpan("child"),
        Effect.withSpan("parent"),
        Effect.provideService(Tracer.Tracer, fanOutTracer(primary, secondary)),
      ),
    );

    expect(primarySpans).toHaveLength(2);
    expect(secondarySpans).toHaveLength(2);
    expect(secondarySpans.map((span) => span.spanId)).toEqual(
      primarySpans.map((span) => span.spanId),
    );
    expect(secondarySpans.map((span) => span.traceId)).toEqual(
      primarySpans.map((span) => span.traceId),
    );
    expect(primarySpans.every((span) => span.status._tag === "Ended")).toBe(true);
    expect(secondarySpans.every((span) => span.status._tag === "Ended")).toBe(true);
    expect(Option.isSome(primarySpans[1]?.parent ?? Option.none())).toBe(true);
  });

  it("forwards span failure to both tracers", async () => {
    const ended: Array<Exit.Exit<unknown, unknown>> = [];
    const recording = (): Tracer.Tracer =>
      Tracer.make({
        span(options) {
          const span = new Tracer.NativeSpan(options);
          const end = span.end.bind(span);
          span.end = (endTime, exit) => {
            ended.push(exit);
            end(endTime, exit);
          };
          return span;
        },
      });

    const exit = await Effect.runPromiseExit(
      Effect.fail("boom").pipe(
        Effect.withSpan("failed"),
        Effect.provideService(Tracer.Tracer, fanOutTracer(recording(), recording())),
      ),
    );

    expect(Exit.isFailure(exit)).toBe(true);
    expect(ended).toHaveLength(2);
    expect(ended.every((spanExit) => Exit.isFailure(spanExit))).toBe(true);
  });
});

describe("createWorkerTelemetry", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("exports OTLP protobuf and still records Maple spans", async () => {
    const posts: Array<{ url: string; contentType: string | null }> = [];
    globalThis.fetch = async (input, init) => {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      const headers = new Headers(init?.headers);
      posts.push({ url, contentType: headers.get("content-type") });
      return new Response(null, { status: 200 });
    };

    const mapleSpans: Array<WritableSpan> = [];
    const maple = {
      layer: Layer.succeed(
        Tracer.Tracer,
        Tracer.make({
          span(options) {
            const span = new WritableSpan(options);
            mapleSpans.push(span);
            return span;
          },
        }),
      ),
      flush: async () => {},
    };

    const telemetry = createWorkerTelemetry({
      maple,
      serviceName: "plutus-api",
    });
    const env = {
      ENVIRONMENT: "development",
      OTEL_EXPORTER_OTLP_ENDPOINT: "https://otel.loglane.dev",
      OTEL_EXPORTER_OTLP_PROTOCOL: "http/protobuf",
      OTEL_EXPORTER_OTLP_HEADERS: "x-loglane-dataset=my-app",
      OTEL_TRACES_EXPORTER: "otlp",
      OTEL_LOGS_EXPORTER: "otlp",
      OTEL_METRICS_EXPORTER: "otlp",
      OTEL_SERVICE_NAME: "plutus-api",
    };

    await telemetry.runPromise(env, Effect.void.pipe(Effect.withSpan("http.request")));
    await telemetry.flush(env);

    expect(
      mapleSpans.some((span) => span.name === "http.request" && span.status._tag === "Ended"),
    ).toBe(true);
    expect(posts.some((post) => post.url === "https://otel.loglane.dev/v1/traces")).toBe(true);
    expect(
      posts
        .filter((post) => post.url.startsWith("https://otel.loglane.dev/"))
        .every((post) => post.contentType === "application/x-protobuf"),
    ).toBe(true);
  });
});
