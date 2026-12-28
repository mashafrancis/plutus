import { Option, Tracer } from "effect";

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
