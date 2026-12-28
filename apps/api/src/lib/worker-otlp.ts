/**
 * Shared Cloudflare Worker OTLP export.
 *
 * Effect Config reads process.env. Worker bindings are copied into a Config
 * provider, and into process.env when that OTEL key is still empty, so
 * wrangler dev and isolate env both feed Otlp.layerFromConfig.
 *
 * Maple stays. Its Cloudflare layer always replaces Tracer.Tracer, so when
 * OTLP traces are enabled the two tracers are fanned out. Maple logger and
 * metric registry stay in the runtime so Maple flush still exports.
 */
import { ConfigProvider, Context, Effect, Layer, ManagedRuntime, Option, Tracer } from "effect";
import { FetchHttpClient } from "effect/http";
import { Otlp, OtlpExporter, OtlpSerialization } from "effect/observability";

export type WorkerEnvRecord = object;

export interface MapleTelemetry {
  readonly layer: Layer.Layer<never>;
  readonly flush: (env: Record<string, unknown>) => Promise<void>;
}

export interface WorkerTelemetryOptions {
  readonly maple: MapleTelemetry;
  readonly serviceName: string;
  readonly serviceVersion?: string;
}

export interface WorkerTelemetry {
  readonly runPromise: <A, E>(env: WorkerEnvRecord, effect: Effect.Effect<A, E>) => Promise<A>;
  readonly flush: (env: WorkerEnvRecord, mapleEnv?: WorkerEnvRecord) => Promise<void>;
  readonly recordUnhandled: (env: WorkerEnvRecord, error: unknown) => Promise<void>;
}

const SERVICE_VERSION = "0.0.0";

const envRecord = (env: WorkerEnvRecord): Record<string, unknown> => {
  const record: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(env)) {
    record[key] = value;
  }
  return record;
};

export const stringBindings = (env: WorkerEnvRecord): Record<string, string> => {
  const record: Record<string, string> = {};
  for (const [key, value] of Object.entries(envRecord(env))) {
    if (typeof value === "string") {
      record[key] = value;
    }
  }
  return record;
};

export const readEnvValue = (env: WorkerEnvRecord, key: string): string | undefined => {
  const fromBinding = envRecord(env)[key];
  if (typeof fromBinding === "string" && fromBinding.length > 0) {
    return fromBinding;
  }
  if (typeof process !== "undefined") {
    const fromProcess = process.env[key];
    if (typeof fromProcess === "string" && fromProcess.length > 0) {
      return fromProcess;
    }
  }
  return undefined;
};

export const copyBindingsIntoEmptyProcessEnv = (env: WorkerEnvRecord): void => {
  if (typeof process === "undefined" || process.env === undefined) {
    return;
  }
  if (readEnvValue({}, "OTEL_EXPORTER_OTLP_ENDPOINT") !== undefined) {
    return;
  }
  for (const [key, value] of Object.entries(stringBindings(env))) {
    if (process.env[key] === undefined || process.env[key] === "") {
      process.env[key] = value;
    }
  }
};

const exporterListIncludesOtlp = (value: string | undefined): boolean => {
  if (value === undefined) {
    return false;
  }
  return value
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .includes("otlp");
};

export const otlpSignalEnabled = (
  env: WorkerEnvRecord,
  signal: "TRACES" | "LOGS" | "METRICS",
): boolean => {
  if (readEnvValue(env, "OTEL_SDK_DISABLED") === "true") {
    return false;
  }
  const endpoint =
    readEnvValue(env, `OTEL_EXPORTER_OTLP_${signal}_ENDPOINT`) ??
    readEnvValue(env, "OTEL_EXPORTER_OTLP_ENDPOINT");
  return (
    endpoint !== undefined && exporterListIncludesOtlp(readEnvValue(env, `OTEL_${signal}_EXPORTER`))
  );
};

export const otlpExportEnabled = (env: WorkerEnvRecord): boolean =>
  otlpSignalEnabled(env, "TRACES") ||
  otlpSignalEnabled(env, "LOGS") ||
  otlpSignalEnabled(env, "METRICS");

const configProviderFromEnv = (env: WorkerEnvRecord): ConfigProvider.ConfigProvider => {
  const worker = ConfigProvider.fromEnvRecord(stringBindings(env));
  if (typeof process === "undefined" || process.env === undefined) {
    return worker;
  }
  const processRecord: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === "string") {
      processRecord[key] = value;
    }
  }
  return ConfigProvider.orElse(worker, ConfigProvider.fromEnvRecord(processRecord));
};

const serializationLayer = (env: WorkerEnvRecord) => {
  const protocol = (
    readEnvValue(env, "OTEL_EXPORTER_OTLP_TRACES_PROTOCOL") ??
    readEnvValue(env, "OTEL_EXPORTER_OTLP_PROTOCOL") ??
    "http/protobuf"
  ).toLowerCase();
  return protocol === "http/json" ? OtlpSerialization.layerJson : OtlpSerialization.layerProtobuf;
};

const environmentOf = (env: WorkerEnvRecord): string =>
  readEnvValue(env, "ENVIRONMENT") ?? readEnvValue(env, "NODE_ENV") ?? "development";

class FanOutSpan implements Tracer.Span {
  readonly _tag = "Span" as const;
  readonly primary: Tracer.Span;
  readonly secondary: Tracer.Span;
  private readonly linkedAttributes: Map<string, unknown>;
  private readonly writeAttribute: (key: string, value: unknown) => Map<string, unknown>;

  constructor(primary: Tracer.Span, secondary: Tracer.Span) {
    this.primary = primary;
    this.secondary = secondary;
    this.linkedAttributes = new Map(primary.attributes);
    const originalSet = this.linkedAttributes.set.bind(this.linkedAttributes);
    this.linkedAttributes.set = (key, value) => {
      primary.attribute(key, value);
      secondary.attribute(key, value);
      return originalSet(key, value);
    };
    this.writeAttribute = originalSet;
  }

  get name(): string {
    return this.primary.name;
  }
  get spanId(): string {
    return this.primary.spanId;
  }
  get traceId(): string {
    return this.primary.traceId;
  }
  get parent(): Option.Option<Tracer.AnySpan> {
    return this.primary.parent;
  }
  get annotations(): Tracer.Span["annotations"] {
    return this.primary.annotations;
  }
  get status(): Tracer.SpanStatus {
    return this.primary.status;
  }
  get attributes(): Map<string, unknown> {
    return this.linkedAttributes;
  }
  get links(): ReadonlyArray<Tracer.SpanLink> {
    return this.primary.links;
  }
  get sampled(): boolean {
    return this.primary.sampled;
  }
  get kind(): Tracer.SpanKind {
    return this.primary.kind;
  }

  end(endTime: bigint, exit: Parameters<Tracer.Span["end"]>[1]): void {
    this.primary.end(endTime, exit);
    this.secondary.end(endTime, exit);
  }

  attribute(key: string, value: unknown): void {
    this.primary.attribute(key, value);
    this.secondary.attribute(key, value);
    this.writeAttribute(key, value);
  }

  event(name: string, startTime: bigint, attributes?: Record<string, unknown>): void {
    this.primary.event(name, startTime, attributes);
    this.secondary.event(name, startTime, attributes);
  }

  addLinks(links: ReadonlyArray<Tracer.SpanLink>): void {
    this.primary.addLinks(links);
    this.secondary.addLinks(links);
  }
}

const canAssignId = (span: Tracer.Span, key: "traceId" | "spanId"): boolean => {
  const own = Object.getOwnPropertyDescriptor(span, key);
  if (own !== undefined) {
    return own.writable === true || own.set !== undefined;
  }
  const proto = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(span), key);
  return proto === undefined || proto.writable === true || proto.set !== undefined;
};

const alignSpanIds = (secondary: Tracer.Span, primary: Tracer.Span): void => {
  if (canAssignId(secondary, "traceId")) {
    Object.assign(secondary, { traceId: primary.traceId });
  }
  if (canAssignId(secondary, "spanId")) {
    Object.assign(secondary, { spanId: primary.spanId });
  }
};

export const fanOutTracer = (primary: Tracer.Tracer, secondary: Tracer.Tracer): Tracer.Tracer =>
  Tracer.make({
    span(options) {
      const primarySpan = primary.span(options);
      const secondarySpan = secondary.span(options);
      alignSpanIds(secondarySpan, primarySpan);
      return new FanOutSpan(primarySpan, secondarySpan);
    },
    context: primary.context ?? secondary.context,
  });

const otlpLayerFromEnv = (
  env: WorkerEnvRecord,
  serviceName: string,
  serviceVersion: string,
): Layer.Layer<OtlpExporter.Flusher> =>
  Otlp.layerFromConfig({
    resource: {
      serviceName: readEnvValue(env, "OTEL_SERVICE_NAME") ?? serviceName,
      serviceVersion: readEnvValue(env, "OTEL_SERVICE_VERSION") ?? serviceVersion,
      attributes: {
        "deployment.environment": environmentOf(env),
        "service.version": serviceVersion,
      },
    },
  }).pipe(
    Layer.provide(serializationLayer(env)),
    Layer.provide(FetchHttpClient.layer),
    Layer.provide(ConfigProvider.layer(configProviderFromEnv(env))),
  );

export const workerTelemetryLayer = (env: WorkerEnvRecord, options: WorkerTelemetryOptions) => {
  copyBindingsIntoEmptyProcessEnv(env);
  if (!otlpExportEnabled(env)) {
    return options.maple.layer;
  }

  const serviceVersion = options.serviceVersion ?? SERVICE_VERSION;
  const tracesEnabled = otlpSignalEnabled(env, "TRACES");
  const otlpLayer = otlpLayerFromEnv(env, options.serviceName, serviceVersion);

  return Layer.fromBuildMemo((memoMap, scope) =>
    Effect.gen(function* () {
      const mapleContext = yield* Layer.buildWithMemoMap(options.maple.layer, memoMap, scope);
      const otlpContext = yield* Layer.buildWithMemoMap(otlpLayer, memoMap, scope).pipe(
        Effect.provideContext(mapleContext),
      );
      const merged = Context.merge(mapleContext, otlpContext);
      if (!tracesEnabled) {
        return merged;
      }
      const mapleTracer = Context.get(mapleContext, Tracer.Tracer);
      const otlpTracer = Context.get(otlpContext, Tracer.Tracer);
      return Context.add(merged, Tracer.Tracer, fanOutTracer(otlpTracer, mapleTracer));
    }),
  );
};

export const createWorkerTelemetry = (options: WorkerTelemetryOptions): WorkerTelemetry => {
  let runtimePromise:
    | Promise<
        ManagedRuntime.ManagedRuntime<Layer.Success<ReturnType<typeof workerTelemetryLayer>>, never>
      >
    | undefined;

  const runtimeFor = (env: WorkerEnvRecord) => {
    runtimePromise ??= Promise.resolve(ManagedRuntime.make(workerTelemetryLayer(env, options)));
    return runtimePromise;
  };

  return {
    runPromise: async (env, effect) => {
      const runtime = await runtimeFor(env);
      return runtime.runPromise(effect);
    },
    flush: async (env, mapleEnv) => {
      const runtime = await runtimeFor(env);
      await Promise.all([
        options.maple.flush(envRecord(mapleEnv ?? env)),
        runtime.runPromise(
          Effect.serviceOption(OtlpExporter.Flusher).pipe(
            Effect.flatMap((flusher) =>
              Option.isSome(flusher) ? flusher.value.flush : Effect.void,
            ),
          ),
        ),
      ]);
    },
    recordUnhandled: async (env, error) => {
      const runtime = await runtimeFor(env);
      await runtime.runPromise(
        Effect.gen(function* () {
          yield* Effect.logError("Unhandled exception", error);
          yield* Effect.annotateCurrentSpan({
            "exception.type": error instanceof Error ? error.name : "unknown",
            "exception.message": error instanceof Error ? error.message : String(error),
          });
        }).pipe(Effect.catchCause(() => Effect.void)),
      );
    },
  };
};
