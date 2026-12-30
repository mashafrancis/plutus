import type { Html } from "effect/ui/html";
import {
  Act,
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
  curveOf,
  DEG,
  EASE_IN_OUT,
  iso,
  plan,
  RISE,
  rodOf,
  round,
  shift,
  type Point2,
  type Point3,
} from "../iso-kit";

/** The body is an egg that lies along y: the snout looks to the lower left. */
const BODY = { x: 50, y: 46, z: 31, across: 21, long: 28, high: 20 };
/** How high its back is above a point of the ground. */
const backOf = (x: number, y: number) =>
  BODY.z +
  BODY.high * Math.sqrt(1 - ((x - BODY.x) / BODY.across) ** 2 - ((y - BODY.y) / BODY.long) ** 2);

/** The exact outline of an egg is an ellipse: its axes, seen by the camera. */
const AXES = [shift([BODY.across, 0, 0]), shift([0, BODY.long, 0]), shift([0, 0, BODY.high])];
const sum = (of: (axis: Point2) => number) => AXES.reduce((total, axis) => total + of(axis), 0);
const [XX, XY, YY] = [sum(([x]) => x * x), sum(([x, y]) => x * y), sum(([, y]) => y * y)];
const SPREAD = Math.hypot((XX - YY) / 2, XY);
const [LONG, SHORT] = [SPREAD, -SPREAD].map((off) => round(Math.sqrt((XX + YY) / 2 + off)));
const LEAN = round(Math.atan2(2 * XY, XX - YY) / 2 / DEG);
const [CX, CY] = iso([BODY.x, BODY.y, BODY.z]);

/** The spine, where the slot is cut. */
const spine = (from: number, to: number) =>
  Array.from({ length: 7 }, (_, step): Point2 => {
    const y = from + ((to - from) * step) / 6;
    return iso([BODY.x, y, backOf(BODY.x, y)]);
  });
const SLOT = curveOf(spine(34, 58));
/** All that is above the slot: a coin is seen only there. */
const EDGE = spine(66, 26);
const ABOVE = `${curveOf(EDGE)}V-60H${EDGE[0][0]}Z`;

const SNOUT = { r: 8.4, long: 9, y: 80, z: 29 };

const COIN = { r: 10.5, y: 46, z: backOf(BODY.x, 46) + 5 };
/** The coin drops in, the pig hops, and the next coin comes. */
const STORY = 3;
const FALL = [0, -26, -26, 32, 23, 0];
const FALL_TIMES = [0, 0.13, 0.14, 0.24, 0.4, 0.66];

export function PiggyBank<M>(html: Html.H<M>, props: IsoProps) {
  const id = nextId("piggy-bank");
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: plan(30, 20, 40, 54, 20), h: 12 }),
      Act(
        html,
        {
          path: [0, 0, 5, 0, 2, 0, 0].map((z): Point3 => [0, 0, z]),
          times: [0, 0.12, 0.2, 0.29, 0.34, 0.39, 1],
          duration: STORY,
          ease: "easeInOut",
        },
        isoKids(
          [
            [41, 34],
            [59, 34],
            [41, 60],
            [59, 60],
          ].map(([x, y]) =>
            html.g
              .key(String(`${x}-${y}`))
              .children(
                ...isoKids(
                  Disc(html, { x: x, y: y, r: 5.4, h: 4, m: "deep" }),
                  Disc(html, { x: x, y: y, r: 5.4, z: 4, h: 18 }),
                ),
              ),
          ),
          html.path.attrs(
            svgAttrs({
              d: `M${CX + 27} ${CY - 13}c5-1 9-4 7.5-7.5s-7-1.5-5.5 2s7.5 3 11-1`,
              fill: "none",
              stroke: "var(--iso-line-strong)",
              "stroke-width": 2.8,
            }),
          ),
          html.radialGradient
            .attrs(svgAttrs({ id: `${id}body`, cx: "0.36", cy: "0.26", r: "0.86" }))
            .children(
              ...isoKids(
                html.stop.attrs(svgAttrs({ offset: "0%", "stop-color": "var(--iso-body-top)" })),
                html.stop.attrs(svgAttrs({ offset: "55%", "stop-color": "var(--iso-body-lit)" })),
                html.stop.attrs(svgAttrs({ offset: "100%", "stop-color": "var(--iso-body-dim)" })),
              ),
            ),
          html.ellipse.attrs(
            svgAttrs({
              rx: LONG,
              ry: SHORT,
              transform: `translate(${CX} ${CY}) rotate(${LEAN})`,
              fill: `url(#${id}body)`,
              stroke: "var(--iso-line)",
            }),
          ),
          html.path.attrs(
            svgAttrs({
              d: SLOT,
              fill: "none",
              stroke: "var(--iso-hole)",
              "stroke-width": 4,
              "vector-effect": "none",
            }),
          ),
          html.clipPath
            .attrs(svgAttrs({ id: `${id}slot` }))
            .children(...isoKids(html.path.attrs(svgAttrs({ d: ABOVE })))),
          html.g
            .attrs(svgAttrs({ "clip-path": `url(#${id}slot)` }))
            .children(
              ...isoKids(
                Act(
                  html,
                  {
                    path: FALL.map((z): Point3 => [0, 0, z]),
                    opacity: [1, 1, 0, 0, 1, 1],
                    times: FALL_TIMES,
                    duration: STORY,
                    ease: EASE_IN_OUT,
                  },
                  isoKids(
                    On(
                      html,
                      { face: "right", x: BODY.x + 1.5, y: COIN.y, z: COIN.z },
                      isoKids(
                        html.path.attrs(
                          svgAttrs({
                            d: rodOf(COIN.r, 3, "right"),
                            fill: "var(--iso-accent-dim)",
                            stroke: "var(--iso-accent-line)",
                          }),
                        ),
                        html.circle.attrs(
                          svgAttrs({
                            r: COIN.r,
                            fill: "var(--iso-accent-lit)",
                            stroke: "var(--iso-accent-edge)",
                          }),
                        ),
                        html.circle.attrs(
                          svgAttrs({
                            r: COIN.r - 3,
                            fill: "none",
                            stroke: "var(--iso-accent-inset)",
                          }),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          [40.5, 59.5].map((x) =>
            /* x */ On(
              html,
              { face: "left", x: x, y: 59, z: backOf(x, 59) + 7.4 },
              isoKids(
                html.path.attrs(
                  svgAttrs({
                    d: `M${2.4 - 5.5} ${-2.4 * RISE + 11}C-4 3-2 0 ${2.4} ${-2.4 * RISE}C7 1 8 5 ${2.4 + 5.5} ${-2.4 * RISE + 11}L5.5 10`,
                    fill: "var(--iso-body-top)",
                    stroke: "var(--iso-line)",
                  }),
                ),
                html.path.attrs(
                  svgAttrs({
                    d: "M-5.5 10C-6 5-4 1 0 0C4 1 6 5 5.5 10C3 12.4-3 12.4-5.5 10Z",
                    fill: "var(--iso-body-lit)",
                    stroke: "var(--iso-line)",
                  }),
                ),
              ),
            ),
          ),
          [43.5, 56.5].map((x) =>
            /* x */ On(
              html,
              { face: "left", x: x, y: 69, z: 41 },
              isoKids(html.circle.attrs(svgAttrs({ r: 1.8, fill: "var(--iso-line-strong)" }))),
            ),
          ),
          On(
            html,
            { face: "left", x: BODY.x, y: SNOUT.y, z: SNOUT.z },
            isoKids(
              html.path.attrs(
                svgAttrs({
                  d: rodOf(SNOUT.r, SNOUT.long),
                  fill: "var(--iso-body-top)",
                  stroke: "var(--iso-line)",
                }),
              ),
              html.circle.attrs(
                svgAttrs({ r: SNOUT.r, fill: "var(--iso-deep-top)", stroke: "var(--iso-line)" }),
              ),
              [-2.8, 2.8].map((x) =>
                html.ellipse
                  .key(String(x))
                  .attrs(svgAttrs({ cx: x, rx: 1.3, ry: 2.2, fill: "var(--iso-line-strong)" })),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
