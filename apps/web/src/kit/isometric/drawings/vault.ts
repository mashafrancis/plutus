import type { Html } from "effect/ui/html";
import {
  Act,
  Box,
  Disc,
  IsoFigure,
  On,
  Shadow,
  isoKids,
  nextId,
  svgAttrs,
  type IsoProps,
} from "../iso-figure";
import {
  around,
  circle,
  EASE_IN_OUT,
  EASE_OUT,
  iso,
  open,
  pathOf,
  plan,
  ringOf,
  rodOf,
  type Point3,
} from "../iso-kit";
import type { Material } from "../iso-looks";

/** A safe in the floor: its round lid stands open, the bars come up. */
const [X, Y] = [50, 60];
const RING = circle(X, Y, 33);
const HOLE = circle(X, Y, 27.4);
const HIGH = 4;
/** All that is above the near edge of the hole: the rest is still below. */
const EDGE = open(around(HOLE, HIGH, -45, 135));
const ABOVE = `${EDGE}V-60H${EDGE.slice(1, EDGE.indexOf(" "))}Z`;

const LID = { r: 27, thick: 8, y: 27, z: 34 };

/** A bar of gold: its top is a bit smaller than its foot. */
const BAR = { w: 32, d: 12.4, h: 10, in: 2.6 };
const FLOOR = -2;
const BARS: { x: number; y: number; z: number; m?: Material }[] = [
  { x: X - 16, y: Y - 19, z: FLOOR },
  { x: X - 16, y: Y - 5.2, z: FLOOR, m: "accent" },
  { x: X - 16, y: Y + 8.6, z: FLOOR },
];
const flat = (...points: Point3[]) => pathOf(points.map(iso), true);

function Bar<M>(
  html: Html.H<M>,
  {
    x,
    y,
    z,
    m = "body",
  }: {
    x: number;
    y: number;
    z: number;
    m?: Material;
  },
) {
  const [right, near, top] = [x + BAR.w, y + BAR.d, z + BAR.h];
  const [x1, x2, y1, y2] = [x + BAR.in, right - BAR.in, y + BAR.in, near - BAR.in];
  return [
    html.path.attrs(
      svgAttrs({
        d: flat([x, near, z], [right, near, z], [x2, y2, top], [x1, y2, top]),
        fill: `var(--iso-${m}-lit)`,
        stroke: `var(--iso-${m}-line)`,
      }),
    ),
    html.path.attrs(
      svgAttrs({
        d: flat([right, near, z], [right, y, z], [x2, y1, top], [x2, y2, top]),
        fill: `var(--iso-${m}-dim)`,
        stroke: `var(--iso-${m}-line)`,
      }),
    ),
    html.path.attrs(
      svgAttrs({
        d: flat([x1, y1, top], [x2, y1, top], [x2, y2, top], [x1, y2, top]),
        fill: `var(--iso-${m}-top)`,
        stroke: `var(--iso-${m}-edge)`,
      }),
    ),
    On(
      html,
      { face: "top", x: x1, y: y1, z: top },
      isoKids(
        html.rect.attrs(
          svgAttrs({
            x: 7,
            y: 1.8,
            width: BAR.w - BAR.in * 2 - 14,
            height: BAR.d - BAR.in * 2 - 3.6,
            rx: 1.4,
            fill: "none",
            stroke: m === "accent" ? "var(--iso-accent-ink)" : "var(--iso-ink)",
          }),
        ),
      ),
    ),
  ];
}

/** The dial turns, the bars go down, and come up again. */
const STORY = 3.2;
const sinks = {
  path: [0, 0, -37, -37, 1.6, 0].map((z): Point3 => [0, 0, z]),
  times: [0, 0.05, 0.36, 0.37, 0.76, 0.86],
  duration: STORY,
  ease: ["linear" as const, EASE_IN_OUT, "linear" as const, EASE_IN_OUT, EASE_OUT],
};

export function Vault<M>(html: Html.H<M>, props: IsoProps) {
  const id = nextId("vault");
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: RING, h: HIGH }),
      Shadow(html, { of: plan(26, 20, 48, 8, 3), h: 22 }),
      Disc(html, { x: X, y: Y, r: 33, h: HIGH, m: "deep" }),
      On(
        html,
        { face: "left", x: X, y: LID.y, z: LID.z },
        isoKids(
          html.path.attrs(
            svgAttrs({
              d: rodOf(LID.r, LID.thick),
              fill: "var(--iso-body-dim)",
              stroke: "var(--iso-line)",
            }),
          ),
          html.circle.attrs(
            svgAttrs({ r: LID.r, fill: "var(--iso-body-lit)", stroke: "var(--iso-line)" }),
          ),
          [0, 45, 90, 135, 180, 225, 270, 315].map((turn) =>
            html.circle
              .key(String(turn))
              .attrs(
                svgAttrs({
                  cx: 22.4,
                  r: 1.7,
                  transform: `rotate(${turn + 22.5})`,
                  fill: "var(--iso-line-strong)",
                }),
              ),
          ),
          html.circle.attrs(
            svgAttrs({ r: 18, fill: "var(--iso-body-top)", stroke: "var(--iso-line)" }),
          ),
          html.circle.attrs(svgAttrs({ r: 14.6, fill: "none", stroke: "var(--iso-inset)" })),
          Act(
            html,
            {
              rotate: [0, -200, -200, 0],
              times: [0, 0.36, 0.37, 0.86],
              duration: STORY,
              ease: EASE_IN_OUT,
            },
            isoKids(
              html.circle.attrs(svgAttrs({ r: 14, fill: "none" })),
              html.circle.attrs(
                svgAttrs({ r: 8.6, fill: "none", stroke: "var(--iso-accent)", "stroke-width": 3 }),
              ),
              html.circle.attrs(svgAttrs({ cy: -8.6, r: 3.4, fill: "var(--iso-accent)" })),
            ),
          ),
        ),
      ),
      Box(html, { x: 38, y: 24, z: HIGH, w: 24, d: 9, h: 6, r: 2, m: "deep" }),
      html.linearGradient
        .attrs(svgAttrs({ id: `${id}pit`, x2: "0", y2: "1" }))
        .children(
          ...isoKids(
            html.stop.attrs(svgAttrs({ offset: "10%", "stop-color": "var(--iso-deep-lit)" })),
            html.stop.attrs(svgAttrs({ offset: "90%", "stop-color": "var(--iso-hole)" })),
          ),
        ),
      html.path.attrs(
        svgAttrs({
          d: ringOf(HOLE, HIGH),
          fill: `url(#${id}pit)`,
          stroke: "var(--iso-line-strong)",
        }),
      ),
      html.clipPath
        .attrs(svgAttrs({ id: id }))
        .children(...isoKids(html.path.attrs(svgAttrs({ d: ABOVE })))),
      html.g.attrs(svgAttrs({ "clip-path": `url(#${id})` })).children(
        ...isoKids(
          Act(
            html,
            { ...sinks },
            isoKids(
              html.path.attrs(
                svgAttrs({
                  d: ringOf(HOLE, FLOOR),
                  fill: "var(--iso-deep-lit)",
                  stroke: "var(--iso-line)",
                }),
              ),
              BARS.map((bar) => /* `${bar.y}` */ Bar(html, { ...bar })),
            ),
          ),
        ),
      ),
    ),
  );
}
