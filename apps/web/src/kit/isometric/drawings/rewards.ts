import type { Html } from "effect/ui/html";
import { Act, IsoFigure, On, Solid, isoKids, svgAttrs, type IsoProps } from "../iso-figure";
import { bend, DEG, pathOf, prismOf, round, type Point2, type Point3 } from "../iso-kit";

/** A star in five parts on a tray, and the last one is just being earned. */
const STAR = { x: 52.4, y: 52.4, far: 40, near: 19.2, h: 10, soft: 0.3 };
/** So much larger is the tray: its rim is the same on all sides. */
const TRAY = { grow: 1.17, h: 4 };

const spot = (r: number, heading: number): Point2 => [
  STAR.x + r * Math.cos(heading * DEG),
  STAR.y + r * Math.sin(heading * DEG),
];
const toward = (from: Point2, to: Point2): Point2 => [
  from[0] + (to[0] - from[0]) * STAR.soft,
  from[1] + (to[1] - from[1]) * STAR.soft,
];
/** From the far point on, so the picture is even on both sides. */
const arm = (at: number, grow = 1) => {
  const heading = at * 72 - 135;
  const tip = spot(STAR.far * grow, heading);
  const [first, second] = [-36, 36].map((off) => spot(STAR.near * grow, heading + off));
  return [spot(0, 0), first, ...bend(toward(tip, first), tip, toward(tip, second)), second];
};
/** From the far arm to the near ones. */
const ARMS = [0, 1, 4, 2, 3];
/** The far arm is the last: it still stands above the others. */
const LAST = 0;
const ABOVE = 9;
const flat = (points: Point2[]) =>
  pathOf(
    points.map(([x, y]): Point2 => [round(x), round(y)]),
    true,
  );
/** A line cut into each part. */
const cut = (part: Point2[]) => {
  const [x, y] = [0, 1].map(
    (axis) => part.reduce((sum, point) => sum + point[axis], 0) / part.length,
  );
  return flat(part.map(([px, py]): Point2 => [x + (px - x) * 0.7, y + (py - y) * 0.7]));
};

/** It rises and drops in, the star is whole and jumps for joy, part by part. */
const STORY = 3.4;
const EARNS = {
  path: [0, 20, -ABOVE, -ABOVE, 0].map((z): Point3 => [0, 0, z]),
  times: [0, 0.16, 0.27, 0.8, 1],
  duration: STORY,
  ease: "easeInOut" as const,
};
const jumps = (part: number) => ({
  path: [0, 0, 8, 0, 0].map((z): Point3 => [0, 0, z]),
  times: [0, 0.3, 0.38, 0.46, 1].map((t, at) => (at % 4 ? round(t + part * 0.055) : t)),
  duration: STORY,
  ease: "easeInOut" as const,
});

export function Rewards<M>(html: Html.H<M>, props: IsoProps) {
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      On(
        html,
        { face: "top", x: 3, y: -1.3, z: 0 },
        isoKids(
          html.path.attrs(
            svgAttrs({
              d: ARMS.map((at) => flat(arm(at, TRAY.grow))).join(""),
              fill: "var(--iso-shadow)",
            }),
          ),
        ),
      ),
      ARMS.map((at) =>
        /* at */ Solid(html, { of: prismOf(arm(at, TRAY.grow), 0, TRAY.h), m: "deep" }),
      ),
      On(
        html,
        { face: "top", x: 0, y: 0, z: TRAY.h },
        isoKids(html.path.attrs(svgAttrs({ d: flat(arm(LAST)), fill: "var(--iso-deep-lit)" }))),
      ),
      ARMS.map((at) => {
        const last = at === LAST;
        const z = TRAY.h + (last ? ABOVE : 0);
        const part = arm(at);
        const top = [
          Solid(html, { of: prismOf(part, z, STAR.h), m: last ? "accent" : "body" }),
          On(
            html,
            { face: "top", x: 0, y: 0, z: z + STAR.h },
            isoKids(
              html.path.attrs(
                svgAttrs({
                  d: cut(part),
                  fill: "none",
                  stroke: last ? "var(--iso-accent-inset)" : "var(--iso-inset)",
                }),
              ),
            ),
          ),
        ];
        return /* at */ Act(
          html,
          { ...jumps(at) },
          isoKids(last ? Act(html, { ...EARNS }, isoKids(top)) : top),
        );
      }),
    ),
  );
}
