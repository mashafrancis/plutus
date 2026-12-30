/**
 * The stage every finance drawing stands on, and the clock of its story.
 * Ported from the owner's licensed ReUI block @reui/isometric-2 without React
 * or Motion: SVG via effect/ui, and the story played with requestAnimationFrame.
 */
import { Effect, Schema } from "effect";
import { Component, Mount } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { View } from "effect/ui";
import {
  circle,
  iso,
  onFace,
  plan,
  prism,
  ringOf,
  round,
  shadow,
  shift,
  WIDE,
  type Ease,
  type Face,
  type Plan,
  type Point3,
  type Prism,
} from "./iso-kit";
import { LOOKS, type Material } from "./iso-looks";

export type Animated = false | true | "hover" | "loop";

export interface IsoProps {
  readonly animated?: Animated;
  readonly delay?: number;
  readonly title?: string;
  readonly className?: string;
}

export interface ActSpec {
  readonly path?: ReadonlyArray<Point3>;
  readonly opacity?: ReadonlyArray<number>;
  readonly scale?: ReadonlyArray<number>;
  readonly scaleY?: ReadonlyArray<number>;
  readonly skewX?: ReadonlyArray<number>;
  readonly rotate?: ReadonlyArray<number>;
  readonly times?: ReadonlyArray<number>;
  readonly duration: number;
  readonly delay?: number;
  readonly ease?: Ease | ReadonlyArray<Ease>;
}

/** effect/ui children are flat, and drawings return fragments and maps. */
export const isoKids = (...items: ReadonlyArray<unknown>): Array<never> =>
  items.flatMap((item) =>
    Array.isArray(item) ? isoKids(...item) : item == null || item === false ? [] : [item],
  ) as Array<never>;

/** SVG attributes are strings; drawings pass numbers and spreads. */
export const svgAttrs = (attrs: Record<string, unknown>): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const [name, value] of Object.entries(attrs)) {
    if (value != null && value !== false) out[name] = String(value);
  }
  return out;
};

let ids = 0;

/** Stable enough for one paint: clips and gradients only need to match inside the svg. */
export const nextId = (prefix: string): string => {
  ids += 1;
  return `${prefix}-${ids}`;
};

const STAGE = plan(0, 0, 100, 100, 12);
const PLINTH = prism(STAGE, -7, 7);
const GROUND = prism(STAGE, -13, 7).outline;
const INSET = ringOf(plan(3, 3, 94, 94, 9), 0);
const PAUSE_MS = 1400;

const LOOK_STYLE = Object.entries(LOOKS.soft)
  .map(([name, value]) => `${name}:${value}`)
  .join(";");

export const Solid = <M>(
  h: Html.H<M>,
  options: { readonly of: Prism; readonly m?: Material; readonly side?: string },
) => {
  const m = options.m ?? "body";
  const of = options.of;
  return h.g.children(
    ...isoKids(
      h.path.attrs({ d: of.outline, fill: options.side ?? `var(--iso-${m}-lit)` }),
      options.side
        ? null
        : of.sides.map((d, at) =>
            d
              ? h.path.key(String(at)).attrs({
                  d,
                  fill: at
                    ? `color-mix(in oklab, var(--iso-${m}-lit) ${(at * 100) / of.sides.length}%, var(--iso-${m}-dim))`
                    : `var(--iso-${m}-dim)`,
                })
              : null,
          ),
      h.path.attrs({ d: of.top, fill: `var(--iso-${m}-top)` }),
      h.path.attrs({ d: of.rim, fill: "none", stroke: `var(--iso-${m}-edge)` }),
      h.path.attrs({ d: of.outline, fill: "none", stroke: `var(--iso-${m}-line)` }),
    ),
  );
};

export const Box = <M>(
  h: Html.H<M>,
  options: {
    readonly x: number;
    readonly y: number;
    readonly z?: number;
    readonly w: number;
    readonly d: number;
    readonly h: number;
    readonly r?: number;
    readonly m?: Material;
  },
) =>
  Solid(h, {
    of: prism(
      plan(options.x, options.y, options.w, options.d, options.r ?? 2),
      options.z ?? 0,
      options.h,
    ),
    m: options.m,
  });

export const Round = <M>(h: Html.H<M>, options: { readonly id: string; readonly m?: Material }) => {
  const m = options.m ?? "body";
  return h.linearGradient
    .attrs({ id: options.id })
    .children(
      h.stop.attrs({ offset: "8%", "stop-color": `var(--iso-${m}-lit)` }),
      h.stop.attrs({ offset: "100%", "stop-color": `var(--iso-${m}-dim)` }),
    );
};

export const Disc = <M>(
  h: Html.H<M>,
  options: {
    readonly x: number;
    readonly y: number;
    readonly r: number;
    readonly z?: number;
    readonly h: number;
    readonly m?: Material;
  },
) => {
  const id = nextId("disc");
  return [
    Round(h, { id, m: options.m }),
    Solid(h, {
      of: prism(circle(options.x, options.y, options.r), options.z ?? 0, options.h),
      m: options.m,
      side: `url(#${id})`,
    }),
  ];
};

export const Person = <M>(
  h: Html.H<M>,
  options: { readonly x: number; readonly y: number; readonly z?: number; readonly r: number },
) => {
  const id = nextId("person");
  const wide = round(options.r * WIDE);
  const low = round(wide / 2);
  const high = round(wide * 0.92);
  const stem = round(wide * 0.34);
  const head = round(wide * 0.64);
  return h.g
    .attrs({ transform: `translate(${iso([options.x, options.y, options.z ?? 0]).join(" ")})` })
    .children(
      h.radialGradient
        .attrs({ id, cx: "0.34", cy: "0.26", r: "0.86" })
        .children(
          h.stop.attrs({ offset: "0%", "stop-color": "var(--iso-body-top)" }),
          h.stop.attrs({ offset: "55%", "stop-color": "var(--iso-body-lit)" }),
          h.stop.attrs({ offset: "100%", "stop-color": "var(--iso-body-dim)" }),
        ),
      h.g.attrs({ fill: `url(#${id})`, stroke: "var(--iso-line)" }).children(
        h.path.attrs({
          d: `M${-wide} 0A${wide} ${low} 0 0 0 ${wide} 0V${-stem}A${wide} ${high} 0 0 0 ${-wide} ${-stem}Z`,
        }),
        h.circle.attrs({ cy: String(round(-stem - high - head * 0.52)), r: String(head) }),
      ),
      h.path.attrs({
        d: `M${-wide} ${-stem}A${wide} ${low} 0 0 0 ${wide} ${-stem}`,
        fill: "none",
        stroke: "var(--iso-inset)",
      }),
    );
};

export const On = <M>(
  h: Html.H<M>,
  options: { readonly face: Face; readonly x: number; readonly y: number; readonly z: number },
  children: View.Children<M>,
) =>
  h.g
    .attrs({ transform: onFace(options.face, [options.x, options.y, options.z]) })
    .children(...isoKids(children));

export const Shadow = <M>(
  h: Html.H<M>,
  options: { readonly of: Plan; readonly h: number; readonly z?: number },
) => h.path.attrs({ d: shadow(options.of, options.h, options.z), fill: "var(--iso-shadow)" });

interface Story {
  readonly x?: ReadonlyArray<number>;
  readonly y?: ReadonlyArray<number>;
  readonly opacity?: ReadonlyArray<number>;
  readonly scale?: ReadonlyArray<number>;
  readonly scaleY?: ReadonlyArray<number>;
  readonly skewX?: ReadonlyArray<number>;
  readonly rotate?: ReadonlyArray<number>;
  readonly times?: ReadonlyArray<number>;
  readonly duration: number;
  readonly delay: number;
  readonly ease: Ease | ReadonlyArray<Ease>;
}

const storyOf = (spec: ActSpec): Story => {
  const at = spec.path?.map(shift);
  return {
    ...(at ? { x: at.map(([x]) => x), y: at.map(([, y]) => y) } : {}),
    ...(spec.opacity ? { opacity: spec.opacity } : {}),
    ...(spec.scale ? { scale: spec.scale } : {}),
    ...(spec.scaleY ? { scaleY: spec.scaleY } : {}),
    ...(spec.skewX ? { skewX: spec.skewX } : {}),
    ...(spec.rotate ? { rotate: spec.rotate } : {}),
    ...(spec.times ? { times: spec.times } : {}),
    duration: spec.duration,
    delay: spec.delay ?? 0,
    ease: spec.ease ?? [0.23, 1, 0.32, 1],
  };
};

const first = (values: ReadonlyArray<number> | undefined, fallback: number): number =>
  values?.[0] ?? fallback;

/** One moving part, at rest on its first keyframe. The player reads data-iso-act. */
export const Act = <M>(h: Html.H<M>, spec: ActSpec, children: View.Children<M>) => {
  const story = storyOf(spec);
  const x = first(story.x, 0);
  const y = first(story.y, 0);
  return h.g
    .attrs({
      "data-iso-act": JSON.stringify(story),
      transform: x || y ? `translate(${x} ${y})` : undefined,
      opacity: story.opacity ? String(first(story.opacity, 1)) : undefined,
    })
    .children(...isoKids(children));
};

const cubic = (x1: number, y1: number, x2: number, y2: number, t: number): number => {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  let guess = t;
  for (let i = 0; i < 6; i += 1) {
    const u = 1 - guess;
    const x = 3 * u * u * guess * x1 + 3 * u * guess * guess * x2 + guess * guess * guess;
    const dx = 3 * u * u * x1 + 6 * u * guess * (x2 - x1) + 3 * guess * guess * (1 - x2);
    if (Math.abs(dx) < 1e-6) break;
    guess -= (x - t) / dx;
    guess = Math.min(1, Math.max(0, guess));
  }
  const u = 1 - guess;
  return 3 * u * u * guess * y1 + 3 * u * guess * guess * y2 + guess * guess * guess;
};

const easeAt = (ease: Ease, t: number): number => {
  if (ease === "linear") return t;
  if (ease === "easeIn") return cubic(0.42, 0, 1, 1, t);
  if (ease === "easeOut") return cubic(0, 0, 0.58, 1, t);
  if (ease === "easeInOut") return cubic(0.42, 0, 0.58, 1, t);
  return cubic(ease[0], ease[1], ease[2], ease[3], t);
};

const easeFor = (ease: Story["ease"], index: number): Ease => {
  if (typeof ease === "string") return ease;
  if (ease.length === 4 && ease.every((item) => typeof item === "number")) {
    return ease as unknown as readonly [number, number, number, number];
  }
  const list = ease as ReadonlyArray<Ease>;
  return list[index] ?? list[list.length - 1] ?? "linear";
};

export const sample = (
  values: ReadonlyArray<number>,
  times: ReadonlyArray<number> | undefined,
  ease: Story["ease"],
  t: number,
): number => {
  if (values.length === 1 || t <= 0) return values[0] ?? 0;
  if (t >= 1) return values[values.length - 1] ?? 0;
  const stops =
    times && times.length === values.length
      ? times
      : values.map((_, index) => index / (values.length - 1));
  let index = 0;
  while (index < stops.length - 2 && t > (stops[index + 1] ?? 1)) index += 1;
  const start = stops[index] ?? 0;
  const end = stops[index + 1] ?? 1;
  const local = end === start ? 1 : (t - start) / (end - start);
  const eased = easeAt(easeFor(ease, index), local);
  const from = values[index] ?? 0;
  const to = values[index + 1] ?? from;
  return from + (to - from) * eased;
};

const applyStory = (node: SVGGElement, story: Story, t: number, cx: number, cy: number) => {
  const x = story.x ? sample(story.x, story.times, story.ease, t) : 0;
  const y = story.y ? sample(story.y, story.times, story.ease, t) : 0;
  const rotate = story.rotate ? sample(story.rotate, story.times, story.ease, t) : 0;
  const scale = story.scale ? sample(story.scale, story.times, story.ease, t) : 1;
  const scaleY = story.scaleY ? sample(story.scaleY, story.times, story.ease, t) : 1;
  const skew = story.skewX ? sample(story.skewX, story.times, story.ease, t) : 0;
  const parts = [`translate(${cx + x} ${cy + y})`];
  if (rotate) parts.push(`rotate(${rotate})`);
  if (scale !== 1 || scaleY !== 1) parts.push(`scale(${scale} ${scale * scaleY})`);
  if (skew) parts.push(`skewX(${skew})`);
  parts.push(`translate(${-cx} ${-cy})`);
  node.setAttribute("transform", parts.join(" "));
  if (story.opacity)
    node.setAttribute("opacity", String(sample(story.opacity, story.times, story.ease, t)));
};

const readStory = (node: Element): Story | null => {
  const raw = node.getAttribute("data-iso-act");
  if (!raw) return null;
  return JSON.parse(raw) as Story;
};

const PlayFigure = Mount.make(
  "PlayIsoFigure",
  { args: { animated: Schema.String, delay: Schema.Number } },
  (node: SVGSVGElement, args) =>
    Effect.callback<Component.Noop>((_resume, signal) => {
      const parts = [...node.querySelectorAll("[data-iso-act]")].flatMap((element) => {
        const story = readStory(element);
        return story ? [{ node: element as SVGGElement, story, cx: 0, cy: 0 }] : [];
      });
      const measure = () => {
        for (const part of parts) {
          const box = part.node.getBBox();
          part.cx = box.x + box.width / 2;
          part.cy = box.y + box.height / 2;
        }
      };
      const rest = () => {
        measure();
        for (const part of parts) applyStory(part.node, part.story, 0, part.cx, part.cy);
      };
      rest();
      const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      let reduced = motion.matches;
      const frozen =
        document.documentElement.dataset.demo === "frozen" ||
        new URLSearchParams(window.location.search).get("demo") === "frozen";
      if (!args.animated || frozen || parts.length === 0) {
        return Effect.void;
      }
      let frame = 0;
      let timer = 0;
      let playing = false;
      let played = false;
      let visible = false;
      let disposed = false;
      const longest = parts.reduce(
        (max, part) => Math.max(max, (part.story.delay + part.story.duration) * 1000),
        0,
      );
      const stopClock = () => {
        if (frame) cancelAnimationFrame(frame);
        if (timer) window.clearTimeout(timer);
        frame = 0;
        timer = 0;
      };
      const play = () => {
        if (disposed || reduced || playing) return;
        playing = true;
        measure();
        const started = performance.now();
        const tick = (now: number) => {
          const elapsed = now - started;
          for (const part of parts) {
            const local = (elapsed - part.story.delay * 1000) / (part.story.duration * 1000);
            applyStory(part.node, part.story, Math.min(1, Math.max(0, local)), part.cx, part.cy);
          }
          if (elapsed < longest) {
            frame = requestAnimationFrame(tick);
            return;
          }
          playing = false;
          played = true;
          frame = 0;
          if (args.animated === "loop" && visible) {
            timer = window.setTimeout(() => {
              played = false;
              play();
            }, PAUSE_MS);
          }
        };
        frame = requestAnimationFrame(tick);
      };
      const schedule = (wait: number) => {
        if (disposed || reduced) return;
        stopClock();
        timer = window.setTimeout(() => play(), wait);
      };
      const resume = () => {
        if (!visible || reduced || args.animated === "hover" || playing) return;
        if (played && args.animated !== "loop") return;
        schedule(played ? PAUSE_MS : args.delay * 1000);
      };
      const onMotion = () => {
        reduced = motion.matches;
        if (reduced) {
          stopClock();
          playing = false;
          rest();
          return;
        }
        resume();
      };
      motion.addEventListener("change", onMotion);
      const observer = new IntersectionObserver(
        (entries) => {
          visible = entries.some((entry) => entry.isIntersecting && entry.intersectionRatio >= 0.5);
          if (!visible) {
            stopClock();
            playing = false;
            return;
          }
          resume();
        },
        { threshold: 0.5 },
      );
      observer.observe(node);
      const onHover = () => {
        if (args.animated === "hover" && !playing) play();
      };
      node.addEventListener("pointerenter", onHover);
      const dispose = () => {
        disposed = true;
        visible = false;
        stopClock();
        observer.disconnect();
        motion.removeEventListener("change", onMotion);
        node.removeEventListener("pointerenter", onHover);
      };
      signal.addEventListener("abort", dispose);
      return Effect.sync(dispose);
    }),
);

export const IsoFigure = <M>(h: Html.H<M>, props: IsoProps, children: View.Children<M>) =>
  h.svg
    .attrs({
      viewBox: "4 20 192 184",
      role: props.title ? "img" : undefined,
      "aria-label": props.title,
      "aria-hidden": props.title ? undefined : "true",
      "stroke-linejoin": "round",
      "stroke-linecap": "round",
      style: LOOK_STYLE,
      class: ["iso-figure block h-auto overflow-visible", props.className ?? "w-full"].join(" "),
    })
    .onMount(
      PlayFigure({
        animated:
          props.animated === true
            ? "true"
            : props.animated === false || props.animated === undefined
              ? ""
              : props.animated,
        delay: props.delay ?? 0,
      }),
    )
    .children(
      h.path.attrs({ d: GROUND, fill: "var(--iso-ground)" }),
      Solid(h, { of: PLINTH, m: "plinth" }),
      h.path.attrs({ d: INSET, fill: "none", stroke: "var(--iso-inset)" }),
      h.g.children(...isoKids(children)),
    );
