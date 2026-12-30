import type { Html } from "effect/ui/html";
import {
  Act,
  Box,
  Disc,
  IsoFigure,
  On,
  Shadow,
  isoKids,
  svgAttrs,
  type IsoProps,
} from "../iso-figure";
import { plan, type Point3 } from "../iso-kit";

/** Five days on a board, each a rod with its bar: solid when the price rose. */
const BOARD = { x: 34, y: 4, w: 32, d: 92, h: 4, r: 6 };
const BAR = 7.4;
const DAYS: { from: number; to: number; tip: number; m?: "accent" }[] = [
  { from: 11, to: 26, tip: 33, m: "accent" },
  { from: 17, to: 30, tip: 38 },
  { from: 22, to: 43, tip: 50, m: "accent" },
  { from: 37, to: 62, tip: 69, m: "accent" },
  { from: 44, to: 57, tip: 65 },
];
const placeOf = (day: number) => 84 - day * 17;

/** The bars rise and fall in a wave, and the last day falls the most. */
const sways = (day: number) => ({
  path: (day === 4 ? [0, -20, 5, 0] : [0, 5, -5, 0]).map((z): Point3 => [0, 0, z]),
  times: [0, 0.35, 0.72, 1],
  duration: 1.9,
  delay: day * 0.16,
  ease: "easeInOut" as const,
});

export function Stocks<M>(html: Html.H<M>, props: IsoProps) {
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: plan(BOARD.x, BOARD.y, BOARD.w, BOARD.d, BOARD.r), h: 8 }),
      Box(html, { ...BOARD, m: "deep" }),
      On(
        html,
        { face: "top", x: BOARD.x, y: BOARD.y, z: BOARD.h },
        isoKids(
          html.path.attrs(
            svgAttrs({
              d: DAYS.map((_, day) => `M4 ${placeOf(day) - BOARD.y}H28`).join(""),
              stroke: "var(--iso-body-top)",
              "stroke-width": 1.2,
            }),
          ),
        ),
      ),
      DAYS.map(({ from, to, tip, m }, day) => {
        const y = placeOf(day);
        return html.g
          .key(String(y))
          .children(
            ...isoKids(
              Shadow(html, { of: plan(50 - BAR / 2, y - BAR / 2, BAR, BAR, 2), h: 12, z: BOARD.h }),
              Disc(html, { x: 50, y: y, r: 1.3, z: BOARD.h, h: tip - BOARD.h, m: "deep" }),
              Act(
                html,
                { ...sways(day) },
                isoKids(
                  Box(html, {
                    x: 50 - BAR / 2,
                    y: y - BAR / 2,
                    z: from,
                    w: BAR,
                    d: BAR,
                    h: to - from,
                    r: 1.6,
                    m: m,
                  }),
                  Disc(html, { x: 50, y: y, r: 1.3, z: to, h: tip - to, m: "deep" }),
                ),
              ),
            ),
          );
      }).reverse(),
    ),
  );
}
