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
  EASE_IN_OUT,
  iso,
  onFace,
  pathOf,
  plan,
  RISE,
  rodOf,
  round,
  type Point3,
} from "../iso-kit";

/** A shopping bag, and on its front the slide that pays. */
const BAG = { x: 20, y: 34, w: 60, d: 32, h: 46 };
const RIGHT = BAG.x + BAG.w;
const FRONT = BAG.y + BAG.d;
const MIDDLE = BAG.y + BAG.d / 2;
/** Its sides are folded in: so far at the top, and not at all down here. */
const PINCH = 4.6;
const FOLD = 15;
const flat = (...points: Point3[]) => pathOf(points.map(iso), true);
const MOUTH = flat(
  [BAG.x, BAG.y, BAG.h],
  [RIGHT, BAG.y, BAG.h],
  [RIGHT - PINCH, MIDDLE, BAG.h],
  [RIGHT, FRONT, BAG.h],
  [BAG.x, FRONT, BAG.h],
  [BAG.x + PINCH, MIDDLE, BAG.h],
);
const pleat = (y: number) =>
  flat([RIGHT, y, BAG.h], [RIGHT - PINCH, MIDDLE, BAG.h], [RIGHT, MIDDLE, FOLD], [RIGHT, y, 0]);
const CORD = "M-11 0V-5A11 11 0 0 1 11-5V0";

/** The slide: a knob in a track, on the bag's front. */
const TRACK = { x: 5, y: 16, width: 50, height: 18, rx: 9 };
const KNOB = { x: 14, y: 25, r: 7.4, out: 3 };
const FAR = TRACK.width - TRACK.height;

/** It slides across, the bag takes the goods, and it slides back. */
const STORY = 3;
const SLIDES = {
  path: [0, FAR, FAR, 0].map((x): Point3 => [x, 0, 0]),
  times: [0, 0.32, 0.66, 1],
  duration: STORY,
  ease: EASE_IN_OUT,
};
/** Nothing of the fill shows while the knob rests. */
const FILLS = {
  opacity: [0, 1, 1, 0],
  times: [0, 0.1, 0.9, 1],
  duration: STORY,
  ease: "linear" as const,
};
const turns = (from: number, to: number) => ({
  opacity: [from, from, to, to, from, from],
  times: [0, 0.28, 0.34, 0.68, 0.76, 1],
  duration: STORY,
  ease: "linear" as const,
});
const hops = (at: number) => ({
  path: [0, 0, 7, 0, 0].map((z): Point3 => [0, 0, z]),
  times: [0, at, at + 0.07, at + 0.15, 1],
  duration: STORY,
  ease: "easeInOut" as const,
});

export function Checkout<M>(html: Html.H<M>, props: IsoProps) {
  const id = nextId("checkout");
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: plan(BAG.x, BAG.y, BAG.w, BAG.d, 1), h: 26 }),
      html.path.attrs(svgAttrs({ d: MOUTH, fill: "var(--iso-hole)", stroke: "var(--iso-line)" })),
      On(
        html,
        { face: "left", x: 50, y: BAG.y, z: BAG.h },
        isoKids(
          html.path.attrs(
            svgAttrs({
              d: CORD,
              fill: "none",
              stroke: "var(--iso-line)",
              "stroke-width": 2.2,
              "vector-effect": "none",
            }),
          ),
        ),
      ),
      Act(
        html,
        { ...hops(0.36) },
        isoKids(
          Disc(html, { x: 64, y: 50, r: 7.4, z: 6, h: 49 }),
          Disc(html, { x: 64, y: 50, r: 5.6, z: 55, h: 4, m: "deep" }),
        ),
      ),
      Act(
        html,
        { ...hops(0.42) },
        isoKids(
          Box(html, { x: 27, y: 40, z: 6, w: 24, d: 20, h: 47 }),
          On(
            html,
            { face: "top", x: 27, y: 40, z: 53 },
            isoKids(
              html.path.attrs(svgAttrs({ d: "M9.6 0H14.4V20H9.6Z", fill: "var(--iso-deep-top)" })),
            ),
          ),
        ),
      ),
      html.path.attrs(
        svgAttrs({ d: pleat(BAG.y), fill: "var(--iso-body-dim)", stroke: "var(--iso-line)" }),
      ),
      html.path.attrs(
        svgAttrs({ d: pleat(FRONT), fill: "var(--iso-deep-lit)", stroke: "var(--iso-line)" }),
      ),
      html.path.attrs(
        svgAttrs({
          d: flat([RIGHT, BAG.y, 0], [RIGHT, MIDDLE, FOLD], [RIGHT, FRONT, 0]),
          fill: "var(--iso-body-dim)",
          stroke: "var(--iso-line)",
        }),
      ),
      On(
        html,
        { face: "left", x: BAG.x, y: FRONT, z: BAG.h },
        isoKids(
          html.rect.attrs(
            svgAttrs({
              width: BAG.w,
              height: BAG.h,
              fill: "var(--iso-body-lit)",
              stroke: "var(--iso-line)",
            }),
          ),
          html.path.attrs(
            svgAttrs({
              d: CORD,
              transform: "translate(30 4)",
              fill: "none",
              stroke: "var(--iso-line-strong)",
              "stroke-width": 2.2,
              "vector-effect": "none",
            }),
          ),
          html.rect.attrs(
            svgAttrs({ ...TRACK, fill: "var(--iso-deep-top)", stroke: "var(--iso-line)" }),
          ),
          html.path.attrs(
            svgAttrs({
              d: "M28 21.6L31.4 25L28 28.4M35 21.6L38.4 25L35 28.4M42 21.6L45.4 25L42 28.4",
              fill: "none",
              stroke: "var(--iso-line-strong)",
              "stroke-width": 1.8,
            }),
          ),
        ),
      ),
      html.clipPath
        .attrs(svgAttrs({ id: id }))
        .children(
          ...isoKids(
            html.rect.attrs(
              svgAttrs({ ...TRACK, transform: onFace("left", [BAG.x, FRONT, BAG.h]) }),
            ),
          ),
        ),
      html.g
        .attrs(svgAttrs({ "clip-path": `url(#${id})` }))
        .children(
          ...isoKids(
            Act(
              html,
              { ...SLIDES },
              isoKids(
                On(
                  html,
                  { face: "left", x: BAG.x, y: FRONT, z: BAG.h },
                  isoKids(
                    Act(
                      html,
                      { ...FILLS },
                      isoKids(
                        html.rect.attrs(
                          svgAttrs({
                            ...TRACK,
                            x: KNOB.x + TRACK.rx - 60,
                            width: 60,
                            fill: "var(--iso-accent-lit)",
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
      Act(
        html,
        { ...SLIDES },
        isoKids(
          On(
            html,
            { face: "left", x: BAG.x + KNOB.x, y: FRONT, z: BAG.h - KNOB.y },
            isoKids(
              html.g
                .attrs(svgAttrs({ transform: `translate(${-KNOB.out} ${round(KNOB.out * RISE)})` }))
                .children(
                  ...isoKids(
                    html.path.attrs(
                      svgAttrs({
                        d: rodOf(KNOB.r, KNOB.out),
                        fill: "var(--iso-accent-dim)",
                        stroke: "var(--iso-accent-line)",
                      }),
                    ),
                    html.circle.attrs(
                      svgAttrs({
                        r: KNOB.r,
                        fill: "var(--iso-accent-lit)",
                        stroke: "var(--iso-accent-edge)",
                      }),
                    ),
                    Act(
                      html,
                      { ...turns(1, 0) },
                      isoKids(
                        html.path.attrs(
                          svgAttrs({
                            d: "M-3 0H3M0.4-2.8L3.2 0L0.4 2.8",
                            fill: "none",
                            stroke: "var(--iso-accent-ink)",
                            "stroke-width": 2,
                          }),
                        ),
                      ),
                    ),
                    Act(
                      html,
                      { ...turns(0, 1) },
                      isoKids(
                        html.path.attrs(
                          svgAttrs({
                            d: "M-3.2 0.2L-0.8 2.6L3.4-2.4",
                            fill: "none",
                            stroke: "var(--iso-accent-ink)",
                            "stroke-width": 2,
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
  );
}
