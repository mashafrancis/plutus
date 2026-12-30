import type { Html } from "effect/ui/html";
import { Act, Box, IsoFigure, On, Shadow, isoKids, svgAttrs, type IsoProps } from "../iso-figure";
import { EASE_IN_OUT, plan, plateOf, RISE, round, type Point3 } from "../iso-kit";

/** A card in disguise: it wears a burglar's mask, and looks around. */
const STAND = { x: 5, y: 37, w: 90, d: 26, h: 9, r: 6 };
/** What is in the slot does not show: the card ends at the stand. */
const CARD = { x: 11, y: 52, w: 78, h: 48, r: 7, thick: 4 };
const TOP = STAND.h + CARD.h;
const MASK = { x: 50, z: TOP - 19 };
/** The mask, with its two eye holes left open. */
const SHAPE =
  "M-27-6C-20-11.4-7-10 0-6.4C7-10 20-11.4 27-6C29 3 21.4 11.4 12.6 10.4C6.6 9.7 3.4 6 0 4.6C-3.4 6-6.6 9.7-12.6 10.4C-21.4 11.4-29 3-27-6Z";
const EYES = [-13, 13];
/** Half closed: it is up to something. */
const EYE = "M-6.4-1.4H6.4A6.4 5 0 0 1-6.4-1.4Z";
const PUPIL = "M-2.7-1.4H2.7A2.7 3.4 0 0 1-2.7-1.4Z";

/** Left, right, and then somebody pulls the mask off for a moment. */
const STORY = 3.6;
const looks = (x: number): Point3 => [x, 0, 0];
const LOOKS = {
  path: [0, -2.6, -2.6, 2.6, 2.6, 0, 0].map(looks),
  times: [0, 0.08, 0.2, 0.28, 0.42, 0.5, 1],
  duration: STORY,
  ease: EASE_IN_OUT,
};
const SLIPS = {
  path: [0, 0, 25, 25, -1, 0].map((z): Point3 => [0, 0, z]),
  times: [0, 0.54, 0.66, 0.8, 0.92, 1],
  duration: STORY,
  ease: EASE_IN_OUT,
};
const SHOWS = {
  opacity: [0, 0, 1, 1, 0, 0],
  times: [0, 0.55, 0.62, 0.82, 0.9, 1],
  duration: STORY,
  ease: "linear" as const,
};
/** Caught: it shakes. */
const SHAKES = {
  path: [0, 0, -2, 2, -1.4, 1.4, 0, 0].map(looks),
  times: [0, 0.64, 0.67, 0.7, 0.73, 0.76, 0.8, 1],
  duration: STORY,
  ease: "easeInOut" as const,
};

export function FraudAlert<M>(html: Html.H<M>, props: IsoProps) {
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: plan(STAND.x, STAND.y, STAND.w, STAND.d, STAND.r), h: 14 }),
      Box(html, { ...STAND, m: "deep" }),
      On(
        html,
        { face: "top", x: CARD.x, y: CARD.y - 5, z: STAND.h },
        isoKids(
          html.rect.attrs(
            svgAttrs({ x: -1.6, width: CARD.w + 3.2, height: 6.2, rx: 2, fill: "var(--iso-hole)" }),
          ),
        ),
      ),
      Act(
        html,
        { ...SHAKES },
        isoKids(
          On(
            html,
            { face: "left", x: CARD.x, y: CARD.y, z: TOP },
            isoKids(
              html.path.attrs(
                svgAttrs({
                  d: plateOf(CARD.w, CARD.h, CARD.thick, CARD.r, CARD.r, 0),
                  fill: "var(--iso-body-dim)",
                  stroke: "var(--iso-line)",
                }),
              ),
              html.path.attrs(
                svgAttrs({
                  d: `M0 ${CARD.h}V${CARD.r}A${CARD.r} ${CARD.r} 0 0 1 ${CARD.r} 0H${CARD.w - CARD.r}A${CARD.r} ${CARD.r} 0 0 1 ${CARD.w} ${CARD.r}V${CARD.h}Z`,
                  fill: "var(--iso-body-top)",
                  stroke: "var(--iso-line)",
                }),
              ),
              html.path.attrs(
                svgAttrs({
                  d: "M8 38.6H20M24 38.6H36M40 38.6H52M56 38.6H70",
                  stroke: "var(--iso-ink-strong)",
                  "stroke-width": 2.6,
                }),
              ),
              Act(
                html,
                { ...SHOWS },
                isoKids(
                  html.rect.attrs(
                    svgAttrs({
                      x: 27,
                      y: 10,
                      width: 24,
                      height: 18,
                      rx: 3,
                      fill: "none",
                      stroke: "var(--iso-line-strong)",
                      "stroke-dasharray": "3 2.6",
                      "stroke-width": 1,
                      "vector-effect": "none",
                    }),
                  ),
                ),
              ),
            ),
          ),
          Act(
            html,
            { ...SLIPS },
            isoKids(
              On(
                html,
                { face: "left", x: MASK.x, y: CARD.y, z: MASK.z },
                isoKids(
                  html.path.attrs(
                    svgAttrs({
                      d: `M-39-4.7H39l${CARD.thick} ${round(-CARD.thick * RISE)}v3.4L39-1.3H-39Z`,
                      fill: "var(--iso-accent-dim)",
                    }),
                  ),
                  html.path.attrs(
                    svgAttrs({
                      d: SHAPE,
                      transform: `translate(1.8 ${round(-1.8 * RISE)})`,
                      fill: "var(--iso-accent-dim)",
                    }),
                  ),
                  html.path.attrs(
                    svgAttrs({
                      d: SHAPE,
                      fill: "var(--iso-accent-lit)",
                      stroke: "var(--iso-accent-edge)",
                    }),
                  ),
                  EYES.map((x) =>
                    html.path
                      .key(String(x))
                      .attrs(
                        svgAttrs({
                          d: EYE,
                          transform: `translate(${x})`,
                          fill: "var(--iso-body-top)",
                        }),
                      ),
                  ),
                ),
              ),
              Act(
                html,
                { ...LOOKS },
                isoKids(
                  On(
                    html,
                    { face: "left", x: MASK.x, y: CARD.y, z: MASK.z },
                    isoKids(
                      EYES.map((x) =>
                        html.path
                          .key(String(x))
                          .attrs(
                            svgAttrs({
                              d: PUPIL,
                              transform: `translate(${x})`,
                              fill: "var(--iso-accent-dim)",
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
      ),
    ),
  );
}
