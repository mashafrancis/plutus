import type { Html } from "effect/ui/html";
import {
  Act,
  Box,
  IsoFigure,
  On,
  Shadow,
  isoKids,
  nextId,
  svgAttrs,
  type IsoProps,
} from "../iso-figure";
import { around, open, plan, prism, rodOf, round, type Point3 } from "../iso-kit";

/** A coin rides the crest of a wave, and the wave is a row of slats. */
const BASE = { x: 6, y: 21, w: 88, d: 58, h: 5, r: 10 };
const SLAT = { y: 28, w: 5.2, d: 44, r: 1.4 };
const SLATS = Array.from({ length: 14 }, (_, at) => round(10 + at * 5.75));
/** All of them together: their place on the base. */
const ROW = [SLATS[0], SLAT.y, round(SLATS[SLATS.length - 1] + SLAT.w - SLATS[0]), SLAT.d] as const;
const COIN = { r: 11, thick: 5 };

/** How high a slat stands, by how far away the crest is. */
const LOW = 4;
const SWELL = 17;
const LONG = 44;
const level = (away: number) => LOW + (SWELL * (1 + Math.cos((away * 2 * Math.PI) / LONG))) / 2;

/** The crest runs to where the next one stood, and comes back. */
const STORY = 3.6;
const [MIDDLE, SWING] = [50, -22];
const BEATS = Array.from({ length: 25 }, (_, at) => round(at / 24));
const CREST = BEATS.map((t) => MIDDLE + SWING * Math.cos(t * 2 * Math.PI));
const REST = CREST[0];
const FLOWS = { times: BEATS, duration: STORY, ease: "linear" as const };
const TURNS = CREST.map((x) => round(((x - REST) / COIN.r) * (180 / Math.PI)));

export function CashFlow<M>(html: Html.H<M>, props: IsoProps) {
  const id = nextId("cash-flow");
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: plan(BASE.x, BASE.y, BASE.w, BASE.d, BASE.r), h: 8 }),
      Box(html, { ...BASE, m: "deep" }),
      html.clipPath
        .attrs(svgAttrs({ id: id }))
        .children(
          ...isoKids(
            html.path.attrs(svgAttrs({ d: prism(plan(...ROW, SLAT.r), BASE.h, 60).outline })),
          ),
        ),
      html.g.attrs(svgAttrs({ "clip-path": `url(#${id})` })).children(
        ...isoKids(
          SLATS.map((x) => {
            const heights = CREST.map((crest) => level(x + SLAT.w / 2 - crest));
            return /* x */ Act(
              html,
              { ...FLOWS, path: heights.map((h): Point3 => [0, 0, h - heights[0]]) },
              isoKids(
                Box(html, {
                  ...SLAT,
                  x: x,
                  z: round(BASE.h + heights[0] - LOW - SWELL),
                  h: LOW + SWELL,
                }),
              ),
            );
          }),
        ),
      ),
      html.path.attrs(
        svgAttrs({
          d: open(around(plan(...ROW, SLAT.r), BASE.h, -45, 135)),
          fill: "none",
          stroke: "var(--iso-line)",
        }),
      ),
      Act(
        html,
        { ...FLOWS, path: CREST.map((x): Point3 => [x - REST, 0, 0]) },
        isoKids(
          On(
            html,
            { face: "left", x: REST, y: 50 + COIN.thick / 2, z: BASE.h + LOW + SWELL + COIN.r },
            isoKids(
              html.path.attrs(
                svgAttrs({
                  d: rodOf(COIN.r, COIN.thick),
                  fill: "var(--iso-accent-dim)",
                  stroke: "var(--iso-accent-line)",
                }),
              ),
              Act(
                html,
                { ...FLOWS, rotate: TURNS },
                isoKids(
                  html.circle.attrs(
                    svgAttrs({
                      r: COIN.r,
                      fill: "var(--iso-accent-lit)",
                      stroke: "var(--iso-accent-edge)",
                    }),
                  ),
                  html.circle.attrs(
                    svgAttrs({ r: COIN.r - 2.6, fill: "none", stroke: "var(--iso-accent-inset)" }),
                  ),
                  html.path.attrs(
                    svgAttrs({
                      d: "M-3.6 3.4V0.6M0 3.4V-1.6M3.6 3.4V-3.6",
                      stroke: "var(--iso-accent-ink)",
                      "stroke-width": 2.4,
                    }),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}
