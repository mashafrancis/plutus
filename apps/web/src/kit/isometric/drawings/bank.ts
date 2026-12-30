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
import { EASE_IN_OUT, iso, pathOf, plan, rodOf, type Point3 } from "../iso-kit";

/** Two steps, the hall, a row of columns, a beam and the roof on it. */
const STEPS = [
  { x: 8, y: 8, z: 0, w: 84, d: 84, h: 4, r: 3 },
  { x: 13, y: 13, z: 4, w: 74, d: 74, h: 4, r: 2.4 },
];
const FLOOR = 8;
const HALL = { x: 20, y: 18, z: FLOOR, w: 60, d: 54, h: 34, r: 1.4 };
const FRONT = HALL.y + HALL.d;
const ROW = 78;
const COLUMNS = [22, 34.5, 65.5, 78];
const BEAM = { x: 15, y: 15, z: 42, w: 70, d: 70, h: 6, r: 1.6 };
const EAVE = BEAM.z + BEAM.h;
const PEAK = EAVE + 18;
const [LEFT, RIGHT, NEAR, FAR] = [15, 85, 85, 15];
const GABLE = pathOf(
  [iso([LEFT, NEAR, EAVE]), iso([50, NEAR, PEAK]), iso([RIGHT, NEAR, EAVE])],
  true,
);
const INNER = pathOf(
  [
    iso([LEFT + 15, NEAR, EAVE + 2.6]),
    iso([50, NEAR, PEAK - 5]),
    iso([RIGHT - 15, NEAR, EAVE + 2.6]),
  ],
  true,
);
const slope = (eave: number) =>
  pathOf(
    [iso([50, NEAR, PEAK]), iso([eave, NEAR, EAVE]), iso([eave, FAR, EAVE]), iso([50, FAR, PEAK])],
    true,
  );

/** The door is a vault's, round, where it shows between two columns. */
const DOOR = { x: 44, z: FLOOR + 12, r: 7.8 };

/** Its wheel turns, it rolls aside, a coin goes in, and it shuts again. */
const STORY = 3.4;
const COIN = 5;
const WALK: Point3[] = [
  [0, 0, 0],
  [0, 0, 0],
  [0, -7, 6],
  [0, -12, 4],
  [0, -16, 9],
  [0, -21, 9.4],
  [0, -28, 9.4],
];

/** A column with its foot and its head. */
function Column<M>(html: Html.H<M>, { x }: { x: number }) {
  const slab = { x: x - 5.4, y: ROW - 5.4, w: 10.8, d: 10.8, r: 1.4 };
  return [
    Box(html, { ...slab, z: FLOOR, h: 2.4 }),
    Disc(html, { x: x, y: ROW, r: 4, z: FLOOR + 2.4, h: 29 }),
    Box(html, { ...slab, z: BEAM.z - 2.6, h: 2.6 }),
  ];
}

export function Bank<M>(html: Html.H<M>, props: IsoProps) {
  const id = nextId("bank");
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: plan(8, 8, 84, 84, 3), h: 8 }),
      STEPS.map((step) => /* step.z */ Box(html, { ...step })),
      Shadow(html, { of: plan(HALL.x, HALL.y, HALL.w, HALL.d, 1), h: 14, z: FLOOR }),
      Box(html, { ...HALL, m: "deep" }),
      On(
        html,
        { face: "right", x: HALL.x + HALL.w, y: FRONT, z: HALL.z + HALL.h },
        isoKids(
          [7, 22.5, 38].map((x) =>
            html.rect
              .key(String(x))
              .attrs(
                svgAttrs({
                  x: x,
                  y: 8,
                  width: 9,
                  height: 17,
                  rx: 1.2,
                  fill: "var(--iso-deep-top)",
                }),
              ),
          ),
        ),
      ),
      On(
        html,
        { face: "left", x: DOOR.x, y: FRONT, z: DOOR.z },
        isoKids(
          html.circle.attrs(
            svgAttrs({ r: DOOR.r + 1.6, fill: "var(--iso-body-lit)", stroke: "var(--iso-line)" }),
          ),
          html.circle.attrs(svgAttrs({ r: DOOR.r, fill: "var(--iso-line-strong)" })),
          html.clipPath
            .attrs(svgAttrs({ id: id }))
            .children(...isoKids(html.circle.attrs(svgAttrs({ r: DOOR.r })))),
          html.g
            .attrs(svgAttrs({ "clip-path": `url(#${id})` }))
            .children(
              ...isoKids(
                Act(
                  html,
                  {
                    path: [0, 0, 15, 15, 0, 0].map((x): Point3 => [x, 0, 0]),
                    times: [0, 0.16, 0.36, 0.7, 0.88, 1],
                    duration: STORY,
                    ease: EASE_IN_OUT,
                  },
                  isoKids(
                    html.circle.attrs(
                      svgAttrs({
                        r: DOOR.r,
                        fill: "var(--iso-accent-lit)",
                        stroke: "var(--iso-accent-edge)",
                      }),
                    ),
                    Act(
                      html,
                      {
                        rotate: [0, 180, 180, 360],
                        times: [0, 0.3, 0.74, 1],
                        duration: STORY,
                        ease: EASE_IN_OUT,
                      },
                      isoKids(
                        html.circle.attrs(svgAttrs({ r: DOOR.r, fill: "none" })),
                        html.circle.attrs(
                          svgAttrs({
                            r: 4.4,
                            fill: "none",
                            stroke: "var(--iso-accent-ink)",
                            "stroke-width": 1.6,
                          }),
                        ),
                        html.circle.attrs(
                          svgAttrs({ cy: -4.4, r: 2, fill: "var(--iso-accent-ink)" }),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
        ),
      ),
      COLUMNS.slice(0, 2).map((x) => /* x */ Column(html, { x: x })),
      Act(
        html,
        {
          path: WALK,
          opacity: [0, 1, 1, 1, 1, 1, 0],
          times: [0, 0.1, 0.28, 0.44, 0.6, 0.78, 1],
          duration: 1.4,
          delay: 0.85,
          ease: "linear",
        },
        isoKids(
          On(
            html,
            { face: "right", x: DOOR.x + 1, y: 98, z: COIN },
            isoKids(
              html.path.attrs(
                svgAttrs({ d: rodOf(COIN, 2.4, "right"), fill: "var(--iso-accent-dim)" }),
              ),
              html.circle.attrs(
                svgAttrs({
                  r: COIN,
                  fill: "var(--iso-accent-lit)",
                  stroke: "var(--iso-accent-edge)",
                }),
              ),
            ),
          ),
        ),
      ),
      COLUMNS.slice(2).map((x) => /* x */ Column(html, { x: x })),
      Box(html, { ...BEAM }),
      html.path.attrs(
        svgAttrs({ d: slope(LEFT), fill: "var(--iso-body-top)", stroke: "var(--iso-line)" }),
      ),
      html.path.attrs(
        svgAttrs({ d: slope(RIGHT), fill: "var(--iso-body-dim)", stroke: "var(--iso-line)" }),
      ),
      html.path.attrs(
        svgAttrs({ d: GABLE, fill: "var(--iso-body-lit)", stroke: "var(--iso-line)" }),
      ),
      html.path.attrs(
        svgAttrs({ d: INNER, fill: "var(--iso-body-top)", stroke: "var(--iso-inset)" }),
      ),
    ),
  );
}
