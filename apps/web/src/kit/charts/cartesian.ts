import type { Html } from "effect/ui/html";
import { Grid, type GridChild } from "./Grid";
import { chartCssVars, type ChartDatum, readOptionalNumber } from "./chart-context";
import { formatLargeNumber, linearScale, round, yTicks } from "./geometry";
import type { Margin } from "./chart-context";
import type { YAxisChild } from "./axes";

export const findChild = <T extends { readonly _tag: string }>(
  children: ReadonlyArray<{ readonly _tag: string }> | undefined,
  tag: T["_tag"],
): T | undefined => children?.find((child) => child._tag === tag) as T | undefined;

export const findChildren = <T extends { readonly _tag: string }>(
  children: ReadonlyArray<{ readonly _tag: string }> | undefined,
  tag: T["_tag"],
): T[] => (children ?? []).filter((child) => child._tag === tag) as T[];

export const seriesValues = (
  data: ReadonlyArray<ChartDatum>,
  keys: ReadonlyArray<string>,
): number[] =>
  data.flatMap((row) =>
    keys.flatMap((key) => {
      const value = readOptionalNumber(row, key);
      return value === null ? [] : [value];
    }),
  );

export const renderGrid = <M>(
  h: Html.H<M>,
  options: {
    readonly grid: GridChild;
    readonly yScale: ReturnType<typeof linearScale>;
    readonly innerWidth: number;
    readonly innerHeight: number;
    readonly fadeId: string;
  },
) => {
  const ticks = yTicks(options.yScale, options.grid.numTicksRows ?? 5);
  const visible =
    options.grid.hideHorizontalEdgeLines && ticks.length > 2 ? ticks.slice(1, -1) : ticks;
  const highlight = new Set(options.grid.highlightRowValues ?? []);
  const columns = options.grid.numTicksColumns ?? 10;
  const columnIndexes = Array.from({ length: columns + 1 }, (_, index) => index).filter(
    (index) =>
      !options.grid.hideVerticalEdgeLines || (index > 0 && index < columns),
  );
  return h.g.children(
    options.grid.fadeHorizontal
      ? h.defs.children(
          h.linearGradient
            .attrs({ id: options.fadeId, x1: "0", y1: "0", x2: "1", y2: "0" })
            .children(
              h.stop.attrs({ offset: "0%", "stop-color": "white", "stop-opacity": "0" }),
              h.stop.attrs({ offset: "8%", "stop-color": "white", "stop-opacity": "1" }),
              h.stop.attrs({ offset: "92%", "stop-color": "white", "stop-opacity": "1" }),
              h.stop.attrs({ offset: "100%", "stop-color": "white", "stop-opacity": "0" }),
            ),
          h.mask.attrs({ id: `${options.fadeId}-mask` }).children(
            h.rect.attrs({
              "data-grid-mask": "",
              x: "0",
              y: "0",
              width: String(options.innerWidth),
              height: String(options.innerHeight),
              fill: `url(#${options.fadeId})`,
            }),
          ),
        )
      : null,
    h.g
      .attrs({
        mask: options.grid.fadeHorizontal ? `url(#${options.fadeId}-mask)` : undefined,
      })
      .children(
        options.grid.horizontal === false
          ? []
          : visible.map((tick) => {
              const y = options.yScale(tick);
              const emphasized = highlight.has(tick);
              return h.line.key(`row-${tick}`).attrs({
                "data-grid-row": String(tick),
                x1: "0",
                x2: String(options.innerWidth),
                y1: String(round(y)),
                y2: String(round(y)),
                stroke: emphasized
                  ? (options.grid.highlightRowStroke ?? chartCssVars.foregroundMuted)
                  : (options.grid.stroke ?? chartCssVars.grid),
                "stroke-opacity": String(options.grid.strokeOpacity ?? 1),
                "stroke-width": String(options.grid.strokeWidth ?? 1),
                "stroke-dasharray": emphasized
                  ? undefined
                  : (options.grid.strokeDasharray ?? "4,4"),
              });
            }),
        options.grid.vertical
          ? columnIndexes.map((index) => {
              const x = columns === 0 ? 0 : (index / columns) * options.innerWidth;
              return h.line.key(`col-${index}`).attrs({
                "data-grid-col": String(index),
                "data-grid-cols": String(columns),
                x1: String(round(x)),
                x2: String(round(x)),
                y1: "0",
                y2: String(options.innerHeight),
                stroke: options.grid.stroke ?? chartCssVars.grid,
                "stroke-opacity": String(options.grid.strokeOpacity ?? 1),
                "stroke-width": String(options.grid.strokeWidth ?? 1),
                "stroke-dasharray": options.grid.strokeDasharray ?? "4,4",
              });
            })
          : [],
      ),
  );
};

export const paintGrid = (
  node: HTMLElement,
  innerWidth: number,
  innerHeight: number,
  yScale: (tick: number) => number,
) => {
  node.querySelectorAll("[data-grid-row]").forEach((line) => {
    const tick = Number(line.getAttribute("data-grid-row"));
    const y = String(round(yScale(tick)));
    line.setAttribute("x2", String(innerWidth));
    line.setAttribute("y1", y);
    line.setAttribute("y2", y);
  });
  node.querySelectorAll("[data-grid-col]").forEach((line) => {
    const index = Number(line.getAttribute("data-grid-col"));
    const columns = Number(line.getAttribute("data-grid-cols"));
    const x = String(round(columns === 0 ? 0 : (index / columns) * innerWidth));
    line.setAttribute("x1", x);
    line.setAttribute("x2", x);
    line.setAttribute("y2", String(innerHeight));
  });
  node.querySelector("[data-grid-mask]")?.setAttribute("width", String(innerWidth));
  node.querySelector("[data-grid-mask]")?.setAttribute("height", String(innerHeight));
};

export const renderYAxisLabels = <M>(
  h: Html.H<M>,
  options: {
    readonly axis: YAxisChild | undefined;
    readonly yScale: ReturnType<typeof linearScale>;
    readonly margin: Margin;
    readonly innerHeight: number;
    readonly height: number;
    readonly formatValue?: (value: number) => string;
  },
) => {
  if (!options.axis) return [];
  const ticks = yTicks(options.yScale, options.axis.numTicks ?? 5);
  const format =
    options.axis.formatValue ??
    options.formatValue ??
    ((value: number) =>
      options.axis?.formatLargeNumbers === false ? String(value) : formatLargeNumber(value));
  const height = Math.max(options.height, 1);
  const right = options.axis.orientation === "right";
  const gap = options.axis.labelGap ?? 8;
  return ticks.map((tick) =>
    h.div
      .key(`y-${tick}`)
      .attrs({
        class: right
          ? "pointer-events-none absolute flex h-0 items-center justify-start text-xs text-chart-label font-mono tabular-nums"
          : "pointer-events-none absolute flex h-0 items-center justify-end text-xs text-chart-label font-mono tabular-nums",
        "data-chart-y": String(tick),
        style: right
          ? `top: ${round(((options.margin.top + options.yScale(tick)) / height) * 100)}%; right: 0; width: ${options.margin.right - gap}px`
          : `top: ${round(((options.margin.top + options.yScale(tick)) / height) * 100)}%; left: 0; width: ${options.margin.left - gap}px`,
      })
      .children(format(tick)),
  );
};

export const defaultGrid = (): GridChild => Grid();
