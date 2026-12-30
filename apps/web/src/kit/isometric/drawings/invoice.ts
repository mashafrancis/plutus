import type { Html } from "effect/ui/html";
import { Act, Box, IsoFigure, On, Shadow, isoKids, svgAttrs, type IsoProps } from "../iso-figure";
import { EASE_IN_OUT, iso, pathOf, plan, type Point3 } from "../iso-kit";

/** An invoice taken apart: its head, its items and its total float over it. */
const SHEET = { x: 21, y: 13, w: 58, d: 74, h: 2, r: 4 };
const PART = { x: 26, w: 48, h: 2.2, r: 3 };
const HEAD = { ...PART, y: 18, d: 15, z: 18 };
const ITEMS = { ...PART, y: 36, d: 28, z: 12 };
const TOTAL = { ...PART, y: 67, d: 15, z: 6 };
/** Where a part belongs on the sheet, and the lines it comes up along. */
const place = ({ x, y, w, d, r }: typeof HEAD) => ({
  x,
  y,
  width: w,
  height: d,
  rx: r,
});
const guides = ({ x, y, w, d, z }: typeof HEAD) =>
  [
    [x + 1, y + d - 1],
    [x + w - 1, y + d - 1],
    [x + w - 1, y + 1],
  ]
    .map(([a, b]) => pathOf([iso([a, b, SHEET.h]), iso([a, b, z])]))
    .join("");

/** They settle on the sheet one after another, and come up again. */
const STORY = 3.4;
const settles = ({ z }: typeof HEAD, at: number) => ({
  path: [0, 0, SHEET.h - z, SHEET.h - z, 0, 0].map((up): Point3 => [0, 0, up]),
  times: [0, at * 0.07, 0.24 + at * 0.07, 0.56, 0.84, 1],
  duration: STORY,
  ease: EASE_IN_OUT,
});
const FADES = {
  opacity: [1, 0, 0, 1, 1],
  times: [0, 0.1, 0.72, 0.9, 1],
  duration: STORY,
  ease: "linear" as const,
};

export function Invoice<M>(html: Html.H<M>, props: IsoProps) {
  return IsoFigure(
    html,
    { ...props },
    isoKids(
      Shadow(html, { of: plan(SHEET.x, SHEET.y, SHEET.w, SHEET.d, SHEET.r), h: 5 }),
      Box(html, { ...SHEET }),
      On(
        html,
        { face: "top", x: 0, y: 0, z: SHEET.h },
        isoKids(
          [HEAD, ITEMS, TOTAL].map((part) =>
            html.rect
              .key(String(part.y))
              .attrs(
                svgAttrs({ ...place(part), fill: "var(--iso-well)", stroke: "var(--iso-line)" }),
              ),
          ),
        ),
      ),
      [HEAD, ITEMS, TOTAL].map((part, at) =>
        html.g
          .key(String(part.y))
          .children(
            ...isoKids(
              Act(
                html,
                { ...FADES },
                isoKids(
                  html.path.attrs(
                    svgAttrs({
                      d: guides(part),
                      stroke: "var(--iso-line-strong)",
                      "stroke-dasharray": "2 2.4",
                    }),
                  ),
                ),
              ),
              Act(
                html,
                { ...settles(part, at) },
                isoKids(
                  Box(html, { ...part, m: part === TOTAL ? "accent" : "body" }),
                  On(
                    html,
                    { face: "top", x: part.x, y: part.y, z: part.z + part.h },
                    isoKids(
                      part === HEAD
                        ? [
                            html.circle.attrs(
                              svgAttrs({ cx: 8, cy: 7.5, r: 3.8, fill: "var(--iso-accent)" }),
                            ),
                            html.path.attrs(
                              svgAttrs({
                                d: "M16 5.4H28M16 10H23",
                                stroke: "var(--iso-line-strong)",
                                "stroke-width": 2,
                              }),
                            ),
                            html.path.attrs(
                              svgAttrs({
                                d: "M36 5.4H43",
                                stroke: "var(--iso-ink)",
                                "stroke-width": 2,
                              }),
                            ),
                          ]
                        : null,
                      part === ITEMS
                        ? [
                            html.path.attrs(
                              svgAttrs({
                                d: "M5 5.4H20M5 11.2H16M5 17H22M5 22.8H18",
                                stroke: "var(--iso-ink-strong)",
                                "stroke-width": 2,
                              }),
                            ),
                            html.path.attrs(
                              svgAttrs({
                                d: "M36 5.4H43M38 11.2H43M35 17H43M38 22.8H43",
                                stroke: "var(--iso-line-strong)",
                                "stroke-width": 2,
                              }),
                            ),
                          ]
                        : null,
                      part === TOTAL
                        ? [
                            html.path.attrs(
                              svgAttrs({
                                d: "M-3.4 0.2L-1 2.8L3.6-2.8",
                                transform: "translate(9 7.5) rotate(-45)",
                                fill: "none",
                                stroke: "var(--iso-accent-ink)",
                                "stroke-width": 2.4,
                              }),
                            ),
                            html.path.attrs(
                              svgAttrs({
                                d: "M30 7.5H42.6",
                                stroke: "var(--iso-accent-ink)",
                                "stroke-width": 3.4,
                              }),
                            ),
                          ]
                        : null,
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
