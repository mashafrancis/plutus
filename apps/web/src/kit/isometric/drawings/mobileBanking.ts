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
  plateOf,
  RISE,
  round,
  type Point3,
} from "../iso-kit";

/** A phone that is a bank: it has a drawer, and the drawer is full. */
const PHONE = { x: 31, w: 44, h: 78, front: 40, thick: 13, r: 7 };
const LEAN = Math.hypot(1, RISE);
const SIDE = plateOf(PHONE.w, PHONE.h, PHONE.thick, PHONE.r, PHONE.r, 0);
/** The light turns with the corner: from the top edge to the right one. */
const TURNS = [((PHONE.w - PHONE.r) * RISE) / LEAN, (PHONE.w * RISE + PHONE.r) / LEAN].flatMap(
  (at) => [round((at * RISE) / LEAN), round(at / LEAN)],
);
const FACE = `M0 ${PHONE.r}A${PHONE.r} ${PHONE.r} 0 0 1 ${PHONE.r} 0H${PHONE.w - PHONE.r}A${PHONE.r} ${PHONE.r} 0 0 1 ${PHONE.w} ${PHONE.r}V${PHONE.h}H0Z`;
const BARS = [9, 13, 10.6, 16, 14, 21];

/** The opening, and all that can be seen of what comes out of it. */
const HOLE = { x: 35, z: 5, w: 36, h: 14 };
const [LEFT, RIGHT, HIGH] = [HOLE.x, HOLE.x + HOLE.w, HOLE.z + HOLE.h];
const OUTSIDE = pathOf(
  [
    [LEFT, PHONE.front, HIGH],
    [RIGHT, PHONE.front, HIGH],
    [RIGHT, PHONE.front, HOLE.z],
    [RIGHT, PHONE.front + 50, HOLE.z],
    [LEFT, PHONE.front + 50, HOLE.z],
    [LEFT, PHONE.front + 50, HIGH + 20],
    [LEFT, PHONE.front, HIGH + 20],
  ].map(([x, y, z]) => iso([x, y, z])),
  true,
);
const TRAY = { x: 37, y: PHONE.front, z: 6, w: 32, d: 25, h: 8, r: 1 };
const COINS = [47, 58].flatMap((y) =>
  [43.4, 53, 62.6].map((x, at) => ({
    x,
    y,
    coins: 2 + ((at + (y > 50 ? 1 : 0)) % 3),
  })),
);
const COIN = 1.8;

/** The drawer shuts, the balance goes up, and it opens again. */
const STORY = 3.2;
const OUT = 23;
const DRAWER = {
  path: [0, -OUT, -OUT, 1.2, 0].map((y): Point3 => [0, y, 0]),
  times: [0.04, 0.26, 0.62, 0.88, 1],
  duration: STORY,
  ease: [EASE_IN_OUT, "linear" as const, EASE_IN_OUT, EASE_OUT],
};

export function MobileBanking<M>(html: Html.H<M>, props: IsoProps) {
  const id = nextId("mobile-banking");
  const [x1, y1, x2, y2] = TURNS;
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      html.linearGradient
        .attrs(
          svgAttrs({
            id: `${id}side`,
            gradientUnits: "userSpaceOnUse",
            x1: x1,
            y1: y1,
            x2: x2,
            y2: y2,
          }),
        )
        .children(
          ...isoKids(
            html.stop.attrs(svgAttrs({ "stop-color": "var(--iso-body-top)" })),
            html.stop.attrs(svgAttrs({ offset: "100%", "stop-color": "var(--iso-body-dim)" })),
          ),
        ),
      Shadow(html, {
        of: plan(PHONE.x, PHONE.front - PHONE.thick, PHONE.w, PHONE.thick, 2),
        h: 30,
      }),
      Act(
        html,
        { ...DRAWER },
        isoKids(Shadow(html, { of: plan(34, PHONE.front + 8, 38, 20, 1), h: 6 })),
      ),
      On(
        html,
        { face: "left", x: PHONE.x, y: PHONE.front, z: PHONE.h },
        isoKids(
          html.path.attrs(
            svgAttrs({ d: SIDE, fill: `url(#${id}side)`, stroke: "var(--iso-line)" }),
          ),
          html.path.attrs(
            svgAttrs({ d: FACE, fill: "var(--iso-body-lit)", stroke: "var(--iso-line)" }),
          ),
          html.rect.attrs(
            svgAttrs({
              x: 3,
              y: 3,
              width: 38,
              height: 52,
              rx: 4.6,
              fill: "var(--iso-body-top)",
              stroke: "var(--iso-line)",
            }),
          ),
          html.path.attrs(
            svgAttrs({ d: "M18 6.8H26", stroke: "var(--iso-line-strong)", "stroke-width": 3 }),
          ),
          html.path.attrs(
            svgAttrs({ d: "M8 13.4H17", stroke: "var(--iso-ink)", "stroke-width": 2 }),
          ),
          html.path.attrs(
            svgAttrs({ d: "M8 19H27", stroke: "var(--iso-line-strong)", "stroke-width": 4 }),
          ),
          html.path.attrs(svgAttrs({ d: "M8 47.6H36", stroke: "var(--iso-inset)" })),
          BARS.map((h, at) => {
            const last = at === BARS.length - 1;
            const bar = html.rect.attrs(
              svgAttrs({
                x: 8 + at * 4.9,
                y: 47.6 - h,
                width: 3.4,
                height: h,
                rx: 1,
                fill: last ? "var(--iso-accent)" : "var(--iso-ink)",
              }),
            );
            return last
              ? /* h */ Act(
                  html,
                  { scaleY: [1, 0.5, 0.5, 1], times: [0, 0.2, 0.32, 0.58], duration: STORY },
                  isoKids(
                    html.rect.attrs(
                      svgAttrs({
                        x: 8 + at * 4.9,
                        y: 47.6 - h,
                        width: 3.4,
                        height: h * 2,
                        fill: "none",
                      }),
                    ),
                    bar,
                  ),
                )
              : html.g.key(String(h)).children(...isoKids(bar));
          }),
        ),
      ),
      On(
        html,
        { face: "right", x: PHONE.x + PHONE.w, y: PHONE.front, z: PHONE.h },
        isoKids(
          [
            [17, 7],
            [27, 11],
          ].map(([y, height]) =>
            html.rect
              .key(String(y))
              .attrs(
                svgAttrs({
                  x: 5,
                  y: y,
                  width: 2.8,
                  height: height,
                  rx: 1.4,
                  fill: "var(--iso-deep-top)",
                  stroke: "var(--iso-line)",
                }),
              ),
          ),
        ),
      ),
      On(
        html,
        { face: "left", x: HOLE.x, y: PHONE.front, z: HIGH },
        isoKids(
          html.rect.attrs(
            svgAttrs({ width: HOLE.w, height: HOLE.h, rx: 1.6, fill: "var(--iso-hole)" }),
          ),
        ),
      ),
      html.clipPath
        .attrs(svgAttrs({ id: id }))
        .children(...isoKids(html.path.attrs(svgAttrs({ d: OUTSIDE })))),
      html.g.attrs(svgAttrs({ "clip-path": `url(#${id})` })).children(
        ...isoKids(
          Act(
            html,
            { ...DRAWER },
            isoKids(
              Box(html, { ...TRAY, m: "deep" }),
              COINS.map(({ x, y, coins }) =>
                html.g
                  .key(String(`${x} ${y}`))
                  .children(
                    ...isoKids(
                      Disc(html, { x: x, y: y, z: TRAY.z + TRAY.h, r: 4.4, h: coins * COIN }),
                      html.path.attrs(
                        svgAttrs({
                          d: Array.from({ length: coins - 1 }, (_, at) =>
                            open(
                              around(
                                circle(x, y, 4.4),
                                TRAY.z + TRAY.h + (at + 1) * COIN,
                                -45,
                                135,
                              ),
                            ),
                          ).join(""),
                          fill: "none",
                          stroke: "var(--iso-line)",
                        }),
                      ),
                    ),
                  ),
              ),
            ),
          ),
        ),
      ),
      Act(
        html,
        { ...DRAWER },
        isoKids(
          Box(html, { x: 33, y: 65, z: 3.4, w: 40, d: 3.4, h: 17, r: 1.4, m: "accent" }),
          On(
            html,
            { face: "left", x: 33, y: 68.4, z: 20.4 },
            isoKids(
              html.path.attrs(
                svgAttrs({
                  d: "M14 8.5H26",
                  stroke: "var(--iso-accent-ink)",
                  "stroke-width": 2.6,
                  "vector-effect": "none",
                }),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
