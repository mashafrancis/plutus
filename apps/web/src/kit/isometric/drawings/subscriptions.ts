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
  circle,
  DEG,
  EASE_IN_OUT,
  iso,
  pathOf,
  plan,
  plateOf,
  rodOf,
  round,
  type Point3,
} from "../iso-kit";

/** An app that is paid every month: the year lies around it as a ring. */
const PAD = { x: 50, y: 50, r: 43, h: 4 };
const APP = { w: 46, h: 46, thick: 11, r: 11 };
const LEFT = 50 - APP.w / 2;
const FRONT = 50 + APP.thick / 2;
const TOP = PAD.h + APP.h;
const YEAR = { r: 35.4, dot: 7.4, paid: 8 };
/** A dash without length and with round ends is a dot: one for each month. */
const MONTHS = `0.01 ${((Math.PI * 2 * YEAR.r) / 12 - 0.01).toFixed(3)}`;
const [END_X, END_Y] = [Math.cos, Math.sin].map((of) =>
  round(YEAR.r * of((YEAR.paid - 0.5) * 30 * DEG)),
);

/** A coin for the slot in its top: what is in the slot does not show. */
const COIN = { r: 11, thick: 3, up: 3.4 };
const SLOT = 50 + COIN.thick / 2;
const ABOVE = pathOf([iso([0, SLOT, TOP]), iso([100, SLOT, TOP]), [230, -40], [-30, -40]], true);

/** A coin drops in, the app plays, the year goes round, and the next one comes. */
const STORY = 3.2;
const DROPS = {
  path: [0, 4, -16, -16, 24, 0, 0].map((z): Point3 => [0, 0, z]),
  opacity: [1, 1, 1, 0, 0, 1, 1],
  times: [0, 0.07, 0.17, 0.18, 0.62, 0.86, 1],
  duration: STORY,
  ease: "easeInOut" as const,
};
/** Month by month, so that dot stops on dot. */
const TICKS = Array.from({ length: 13 }, (_, month) => month);
const TURNS = {
  rotate: [0, ...TICKS.map((month) => month * 30), 360],
  times: [0, ...TICKS.map((month) => round(0.16 + month * 0.058)), 1],
  duration: STORY,
  ease: EASE_IN_OUT,
};
const PLAYS = {
  scale: [1, 1, 1.2, 1, 1],
  times: [0, 0.16, 0.24, 0.36, 1],
  duration: STORY,
  ease: "easeInOut" as const,
};

export function Subscriptions<M>(html: Html.H<M>, props: IsoProps) {
  const id = nextId("subscriptions");
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: circle(PAD.x, PAD.y, PAD.r), h: 7 }),
      Disc(html, { ...PAD, m: "deep" }),
      On(
        html,
        { face: "top", x: 50, y: 50, z: PAD.h },
        isoKids(
          html.circle.attrs(
            svgAttrs({
              r: YEAR.r,
              fill: "none",
              stroke: "var(--iso-ink)",
              "stroke-width": YEAR.dot,
              "stroke-dasharray": MONTHS,
              "stroke-linecap": "round",
              "vector-effect": "none",
            }),
          ),
          Act(
            html,
            { ...TURNS },
            isoKids(
              html.circle.attrs(svgAttrs({ r: YEAR.r, fill: "none" })),
              html.path.attrs(
                svgAttrs({
                  d: `M${YEAR.r} 0A${YEAR.r} ${YEAR.r} 0 1 1 ${END_X} ${END_Y}`,
                  fill: "none",
                  stroke: "var(--iso-accent)",
                  "stroke-width": YEAR.dot,
                  "stroke-dasharray": MONTHS,
                  "stroke-linecap": "round",
                  "vector-effect": "none",
                }),
              ),
            ),
          ),
        ),
      ),
      Shadow(html, {
        of: plan(LEFT + 5, FRONT - APP.thick, APP.w - 10, APP.thick, 3),
        h: 22,
        z: PAD.h,
      }),
      On(
        html,
        { face: "left", x: LEFT, y: FRONT, z: TOP },
        isoKids(
          html.path.attrs(
            svgAttrs({
              d: plateOf(APP.w, APP.h, APP.thick, APP.r),
              fill: "var(--iso-body-dim)",
              stroke: "var(--iso-line)",
            }),
          ),
        ),
      ),
      On(
        html,
        { face: "left", x: 50, y: 50, z: TOP },
        isoKids(
          html.path.attrs(
            svgAttrs({
              d: `M${1 - COIN.r} 0H${COIN.r - 1}`,
              stroke: "var(--iso-hole)",
              "stroke-width": 3.4,
            }),
          ),
        ),
      ),
      html.clipPath
        .attrs(svgAttrs({ id: id }))
        .children(...isoKids(html.path.attrs(svgAttrs({ d: ABOVE })))),
      html.g
        .attrs(svgAttrs({ "clip-path": `url(#${id})` }))
        .children(
          ...isoKids(
            Act(
              html,
              { ...DROPS },
              isoKids(
                On(
                  html,
                  { face: "left", x: 50, y: SLOT, z: TOP + COIN.up },
                  isoKids(
                    html.path.attrs(
                      svgAttrs({
                        d: rodOf(COIN.r, COIN.thick),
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
                      svgAttrs({ r: COIN.r - 3, fill: "none", stroke: "var(--iso-accent-inset)" }),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      On(
        html,
        { face: "left", x: LEFT, y: FRONT, z: TOP },
        isoKids(
          html.rect.attrs(
            svgAttrs({
              width: APP.w,
              height: APP.h,
              rx: APP.r,
              fill: "var(--iso-body-top)",
              stroke: "var(--iso-line)",
            }),
          ),
          Act(
            html,
            { ...PLAYS },
            isoKids(
              html.path.attrs(
                svgAttrs({
                  d: "M18.4 15.2V30.8L31.6 23Z",
                  fill: "var(--iso-accent)",
                  stroke: "var(--iso-accent)",
                  "stroke-width": 4,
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
