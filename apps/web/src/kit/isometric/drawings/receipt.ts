import type { Html } from "effect/ui/html";
import { Act, IsoFigure, On, Shadow, isoKids, svgAttrs, type IsoProps } from "../iso-figure";
import { DEG, iso, pathOf, plan, type Point2, type Point3 } from "../iso-kit";

/** One long strip of paper: it stands at the back, and runs out to the viewer. */
const PAPER = { x: 28, w: 46, back: 31, high: 66 };
const CURL = 15;
const LONG = { up: PAPER.high - CURL, bend: (CURL * Math.PI) / 2, flat: 42 };
const END = LONG.up + LONG.bend + LONG.flat;

/** Where the paper is, this far below its upper end. */
const along = (s: number): Point2 => {
  if (s < LONG.up) return [PAPER.back, PAPER.high - s];
  const turned = Math.min((s - LONG.up) / CURL, 90 * DEG);
  const rest = Math.max(s - LONG.up - LONG.bend, 0);
  return [PAPER.back + CURL * (1 - Math.cos(turned)) + rest, CURL * (1 - Math.sin(turned)) + 0.5];
};
const spot = (across: number, s: number): Point3 => {
  const [y, z] = along(s);
  return [PAPER.x + across, y, z];
};
const line = (...points: Point2[]) => pathOf(points.map(([across, s]) => iso(spot(across, s))));

/** Both ends are torn off a roll. The teeth lean, so that all look alike. */
const TEETH = 9;
const torn = (s: number, [lean, deep]: Point2) =>
  Array.from({ length: TEETH * 2 + 1 }, (_, at): Point2 => {
    const across = (at * PAPER.w) / TEETH / 2;
    return at % 2 ? [across + lean, s + deep] : [across, s];
  });
const TORN = {
  up: torn(0, [-1.3, 2.6]),
  low: torn(END, [2.2, 3.7]).reverse(),
};
/** The bend in short steps, each a bit lighter than the one above it. */
const STEPS = [0, 0.17, 0.34, 0.5, 0.67, 0.84, 1].map((part) => LONG.up + part * LONG.bend);
const side = (across: number) => STEPS.map((s): Point2 => [across, s]);
const OUTLINE = `${line(...TORN.up, ...side(PAPER.w), ...TORN.low, ...side(0).reverse())}Z`;
const STRIPS = STEPS.slice(1).map((to, at) => ({
  d: `${line([0, STEPS[at]], [PAPER.w, STEPS[at]], [PAPER.w, to], [0, to])}Z`,
  light: Math.round(((at + 1) * 100) / STEPS.length),
}));
const FLAT = `${line([0, STEPS[6]], [PAPER.w, STEPS[6]], ...TORN.low)}Z`;

/** What was bought, and what it cost: how long each row is, and its price. */
const ROWS = [
  [15, 7],
  [10, 9],
  [18, 6],
  [12, 8],
  [16, 7],
  [9, 9],
];
const row = (at: number) => 21 + at * 8;
const TOTAL = 78;
const CODE = { from: 88, to: 99 };
/** The bars of a code that means nothing: where each begins, and how wide. */
const BARS = [
  [7, 2],
  [10.4, 1],
  [12.8, 2.6],
  [17, 1],
  [19.4, 1.6],
  [22.6, 2.6],
  [26.8, 1],
  [29, 2],
  [32.6, 1],
  [35, 2.8],
];

/** What was bought is printed again, line after line, and then the total. */
const STORY = 3;
const prints = (order: number) => ({
  opacity: [1, 1, 0, 0, 1, 1],
  times: [0, 0.02, 0.08, 0.14 + order * 0.08, 0.17 + order * 0.08, 1],
  duration: STORY,
  ease: "linear" as const,
});

export function Receipt<M>(html: Html.H<M>, props: IsoProps) {
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: plan(PAPER.x, PAPER.back - 2, PAPER.w, 4, 1), h: 46 }),
      Shadow(html, { of: plan(PAPER.x, 50, PAPER.w, 36, 1), h: 5 }),
      html.path.attrs(
        svgAttrs({ d: OUTLINE, fill: "var(--iso-body-lit)", stroke: "var(--iso-line)" }),
      ),
      STRIPS.map(({ d, light }) =>
        html.path
          .key(String(d))
          .attrs(
            svgAttrs({
              d: d,
              fill: `color-mix(in oklab, var(--iso-body-top) ${light}%, var(--iso-body-lit))`,
            }),
          ),
      ),
      html.path.attrs(svgAttrs({ d: FLAT, fill: "var(--iso-body-top)" })),
      html.path.attrs(svgAttrs({ d: OUTLINE, fill: "none", stroke: "var(--iso-line)" })),
      On(
        html,
        { face: "left", x: PAPER.x + PAPER.w / 2, y: PAPER.back, z: PAPER.high - 11.6 },
        isoKids(
          html.circle.attrs(
            svgAttrs({ r: 4, fill: "none", stroke: "var(--iso-line-strong)", "stroke-width": 2.2 }),
          ),
        ),
      ),
      ROWS.map(([long, price], at) =>
        /* at */ Act(
          html,
          { ...prints(at) },
          isoKids(
            html.path.attrs(
              svgAttrs({
                d: line([7, row(at)], [7 + long, row(at)]),
                stroke: "var(--iso-ink-strong)",
                "stroke-width": 2,
              }),
            ),
            html.path.attrs(
              svgAttrs({
                d: line([PAPER.w - 7 - price, row(at)], [PAPER.w - 7, row(at)]),
                stroke: "var(--iso-line-strong)",
                "stroke-width": 2,
              }),
            ),
          ),
        ),
      ),
      html.path.attrs(
        svgAttrs({
          d: line([7, 70], [PAPER.w - 7, 70]),
          stroke: "var(--iso-line-strong)",
          "stroke-dasharray": "3 3.4",
        }),
      ),
      Act(
        html,
        { ...prints(6) },
        isoKids(
          html.path.attrs(
            svgAttrs({
              d: line([7, TOTAL], [17, TOTAL]),
              stroke: "var(--iso-line-strong)",
              "stroke-width": 2.6,
            }),
          ),
          html.path.attrs(
            svgAttrs({
              d: line([PAPER.w - 20, TOTAL], [PAPER.w - 8, TOTAL]),
              stroke: "var(--iso-accent)",
              "stroke-width": 5,
              "vector-effect": "none",
            }),
          ),
        ),
      ),
      html.path.attrs(
        svgAttrs({
          d: BARS.map(
            ([from, wide]) =>
              `${line([from, CODE.from], [from + wide, CODE.from], [from + wide, CODE.to], [from, CODE.to])}Z`,
          ).join(""),
          fill: "var(--iso-accent)",
        }),
      ),
    ),
  );
}
