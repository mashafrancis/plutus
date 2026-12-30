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
  band,
  circle,
  close,
  EASE_IN_OUT,
  iso,
  open,
  pathOf,
  plan,
  ringOf,
  rodOf,
  type Point3,
} from "../iso-kit";

/** A coin sorter: every coin finds its own tube. */
const BOARD = { x: 9, y: 26, w: 82, d: 9, h: 68, r: 3 };
const FRONT = BOARD.y + BOARD.d;
const TRAY = { x: 9, y: FRONT, w: 82, d: 29, h: 9, r: 5 };
const TUBE = { y: 51, r: 7.6, h: 32 };
const COIN = { r: 6, thick: 3 };
const TUBES = [
  { x: 21, coins: 4 },
  { x: 40.4, coins: 7 },
  { x: 59.8, coins: 5 },
];
/** Money that is spent, and comes again: its coin rolls down to it. */
const LAST = { x: 79.2, coins: 6 };
const RAIL = { from: 13, to: LAST.x - 8, high: 58, low: 49, d: 8, h: 2.6 };
const railAt = (x: number) =>
  RAIL.high - ((x - RAIL.from) * (RAIL.high - RAIL.low)) / (RAIL.to - RAIL.from);
const [HIGH, LOW] = [railAt(RAIL.from), railAt(RAIL.to)];
const LIP = FRONT + RAIL.d;
const flat = (...points: Point3[]) => pathOf(points.map(iso), true);

/** The lowest coin is spent, one rolls down, tips over, and lands on top. */
const STORY = 3.2;
const [START, TIPS, FALLS, LANDS] = [0.12, 0.42, 0.47, 0.58];
const CLOCK = { duration: STORY, ease: "linear" as const };
const AT: Point3 = [21, LIP - 1.6, railAt(21) + COIN.r];
const OVER = LOW + 7;
const ROLLS = {
  path: [
    AT,
    AT,
    [LAST.x, AT[1], LOW + COIN.r],
    [LAST.x, TUBE.y, OVER],
    [LAST.x, TUBE.y, OVER],
    [AT[0] - 8, AT[1], railAt(AT[0] - 8) + COIN.r],
    AT,
    AT,
  ].map(([x, y, z]): Point3 => [x - AT[0], y - AT[1], z - AT[2]]),
  opacity: [1, 1, 1, 1, 0, 0, 1, 1],
  times: [0, START, TIPS, FALLS, FALLS + 0.002, 0.66, 0.9, 1],
  duration: STORY,
  ease: "easeInOut" as const,
};
const TURN = Math.round(((LAST.x - AT[0]) / COIN.r) * (180 / Math.PI));
const TURNS = {
  rotate: [0, 0, TURN, TURN, -76, 0, 0],
  times: [0, START, TIPS, 0.6, 0.66, 0.9, 1],
  duration: STORY,
  ease: "easeInOut" as const,
};
/** Standing, and then lying: each step between a front face and a top. */
const TILTS = {
  skewX: [0, 0, -26.6, -40.9, -45, 0, 0],
  scaleY: [1, 1, 1.28, 1.21, 0.82, 1, 1],
  times: [0, TIPS, TIPS + 0.017, TIPS + 0.034, FALLS, 0.6, 1],
};
const THINS = {
  opacity: [1, 1, 0, 0, 1, 1],
  times: [0, TIPS, TIPS + 0.017, 0.6, 0.64, 1],
};
const TOP = TRAY.h + (LAST.coins - 1) * COIN.thick;
const DROPS = {
  path: [0, OVER - COIN.thick - TOP, OVER - COIN.thick - TOP, 0, 0, 0].map((z): Point3 => [
    0,
    0,
    z,
  ]),
  opacity: [0, 0, 1, 1, 1, 0],
  times: [0, FALLS - 0.002, FALLS, LANDS, 0.98, 1],
  duration: STORY,
  ease: "easeIn" as const,
};
/** The pile sinks by a coin, and is itself again under the one that fell. */
const SINKS = {
  path: [0, 0, -COIN.thick, -COIN.thick, 0, 0].map((z): Point3 => [0, 0, z]),
  times: [0, 0.02, 0.14, 0.97, 0.9701, 1],
  duration: STORY,
  ease: EASE_IN_OUT,
};

/** Coins on top of each other: a solid with a line for each of them. */
function Pile<M>(html: Html.H<M>, { x, coins, m }: { x: number; coins: number; m?: "accent" }) {
  const of = circle(x, TUBE.y, COIN.r);
  return [
    Disc(html, { x: x, y: TUBE.y, r: COIN.r, z: TRAY.h, h: coins * COIN.thick, m: m ?? "deep" }),
    html.path.attrs(
      svgAttrs({
        d: Array.from({ length: coins - 1 }, (_, at) =>
          open(around(of, TRAY.h + (at + 1) * COIN.thick, -45, 135)),
        ).join(""),
        fill: "none",
        stroke: m ? "var(--iso-accent-inset)" : "var(--iso-body-top)",
      }),
    ),
  ];
}

/** A tube of glass, open at the top: what is behind its coins, or before them. */
function Glass<M>(html: Html.H<M>, { x, back }: { x: number; back?: boolean }) {
  const of = circle(x, TUBE.y, TUBE.r);
  const top = TRAY.h + TUBE.h;
  return back
    ? [
        html.path.attrs(
          svgAttrs({
            d: close(around(of, top, 135, 315), around(of, TRAY.h, -45, 135)),
            fill: "var(--iso-body-lit)",
            "fill-opacity": 0.72,
          }),
        ),
        html.path.attrs(svgAttrs({ d: ringOf(of, TRAY.h), fill: "var(--iso-hole)" })),
        html.path.attrs(
          svgAttrs({ d: open(around(of, top, 135, 315)), fill: "none", stroke: "var(--iso-line)" }),
        ),
      ]
    : [
        html.path.attrs(
          svgAttrs({
            d: band(of, TRAY.h, top),
            fill: "var(--iso-body-top)",
            "fill-opacity": 0.1,
            stroke: "var(--iso-line)",
          }),
        ),
        html.path.attrs(
          svgAttrs({ d: ringOf(of, top), fill: "none", stroke: "var(--iso-line-strong)" }),
        ),
      ];
}

export function Budget<M>(html: Html.H<M>, props: IsoProps) {
  const id = nextId("budget");
  const near = open(around(circle(LAST.x, TUBE.y, COIN.r + 0.5), TRAY.h, -45, 135));
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: plan(BOARD.x, BOARD.y, BOARD.w, 38, 4), h: 24 }),
      Box(html, { ...BOARD }),
      On(
        html,
        { face: "left", x: BOARD.x, y: FRONT, z: BOARD.h },
        isoKids(
          html.rect.attrs(
            svgAttrs({
              x: 4,
              y: 4,
              width: BOARD.w - 8,
              height: BOARD.h - 8,
              rx: 2,
              fill: "none",
              stroke: "var(--iso-inset)",
            }),
          ),
        ),
      ),
      Box(html, { ...TRAY, m: "deep" }),
      html.path.attrs(
        svgAttrs({
          d: flat(
            [RAIL.from, FRONT, HIGH],
            [RAIL.to, FRONT, LOW],
            [RAIL.to, LIP, LOW],
            [RAIL.from, LIP, HIGH],
          ),
          fill: "var(--iso-deep-top)",
          stroke: "var(--iso-line)",
        }),
      ),
      html.path.attrs(
        svgAttrs({
          d: flat(
            [RAIL.from, LIP, HIGH],
            [RAIL.to, LIP, LOW],
            [RAIL.to, LIP, LOW - RAIL.h],
            [RAIL.from, LIP, HIGH - RAIL.h],
          ),
          fill: "var(--iso-body-lit)",
          stroke: "var(--iso-line)",
        }),
      ),
      html.path.attrs(
        svgAttrs({
          d: flat(
            [RAIL.to, LIP, LOW],
            [RAIL.to, FRONT, LOW],
            [RAIL.to, FRONT, LOW - RAIL.h],
            [RAIL.to, LIP, LOW - RAIL.h],
          ),
          fill: "var(--iso-body-dim)",
          stroke: "var(--iso-line)",
        }),
      ),
      TUBES.map(({ x, coins }) =>
        html.g
          .key(String(x))
          .children(
            ...isoKids(
              Glass(html, { x: x, back: true }),
              Pile(html, { x: x, coins: coins }),
              Glass(html, { x: x }),
            ),
          ),
      ),
      Glass(html, { x: LAST.x, back: true }),
      html.clipPath
        .attrs(svgAttrs({ id: id }))
        .children(
          ...isoKids(
            html.path.attrs(svgAttrs({ d: `${near}V-60H${near.slice(1, near.indexOf(" "))}Z` })),
          ),
        ),
      html.g
        .attrs(svgAttrs({ "clip-path": `url(#${id})` }))
        .children(
          ...isoKids(
            Act(html, { ...SINKS }, isoKids(Pile(html, { ...LAST, m: "accent" }))),
            Act(
              html,
              { ...DROPS },
              isoKids(
                Disc(html, { x: LAST.x, y: TUBE.y, r: COIN.r, z: TOP, h: COIN.thick, m: "accent" }),
              ),
            ),
          ),
        ),
      Act(
        html,
        { ...ROLLS },
        isoKids(
          On(
            html,
            { face: "left", x: AT[0], y: AT[1], z: AT[2] },
            isoKids(
              Act(
                html,
                { ...CLOCK, ...THINS },
                isoKids(
                  html.path.attrs(
                    svgAttrs({
                      d: rodOf(COIN.r, COIN.thick),
                      fill: "var(--iso-accent-dim)",
                      stroke: "var(--iso-accent-line)",
                    }),
                  ),
                ),
              ),
              Act(
                html,
                { ...CLOCK, ...TILTS },
                isoKids(
                  html.circle.attrs(
                    svgAttrs({
                      r: COIN.r,
                      fill: "var(--iso-accent-lit)",
                      stroke: "var(--iso-accent-edge)",
                    }),
                  ),
                  Act(
                    html,
                    { ...TURNS },
                    isoKids(
                      html.circle.attrs(
                        svgAttrs({
                          r: COIN.r - 2,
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
        ),
      ),
      Glass(html, { x: LAST.x }),
      On(
        html,
        { face: "left", x: TRAY.x, y: TRAY.y + TRAY.d, z: TRAY.h },
        isoKids(
          html.g
            .attrs(svgAttrs({ fill: "var(--iso-line-strong)" }))
            .children(
              ...isoKids(
                html.path.attrs(svgAttrs({ d: "M12 1.6L16.4 5V7.6H7.6V5Z" })),
                html.path.attrs(
                  svgAttrs({
                    d: "M31.4 1.2C33 3.4 34 4.6 34 5.8A2.6 2.6 0 0 1 28.8 5.8C28.8 4.6 29.8 3.4 31.4 1.2Z",
                  }),
                ),
                html.path.attrs(
                  svgAttrs({
                    d: "M50.8 7.8L46.8 4.2A2.2 2.2 0 0 1 50.8 2.6A2.2 2.2 0 0 1 54.8 4.2Z",
                  }),
                ),
                html.path.attrs(
                  svgAttrs({
                    d: "M70.2 1.2L71.3 3.6L73.9 3.9L72 5.6L72.5 8.1L70.2 6.8L67.9 8.1L68.4 5.6L66.5 3.9L69.1 3.6Z",
                  }),
                ),
              ),
            ),
        ),
      ),
    ),
  );
}
