import type { Html } from "effect/ui/html";
import { curveMonotoneX, curveNatural } from "d3-shape";
import { Grid, type GridChild } from "./Grid";
import {
  ChartTooltip,
  DatePill,
  chartContainerClass,
  type ChartTooltipChild,
} from "./ChartTooltip";
import { XAxis, YAxis, pickTickIndexes, type XAxisChild, type YAxisChild } from "./axes";
import {
  defaultGrid,
  findChild,
  findChildren,
  paintGrid,
  renderGrid,
  renderYAxisLabels,
  seriesValues,
} from "./cartesian";
import {
  chartCssVars,
  chartDomId,
  chartLabelClass,
  plotMargin,
  readLabel,
  readOptionalNumber,
  type ChartDatum,
  type Margin,
} from "./chart-context";
import {
  ChartSizeMount,
  cachedChartSize,
  registerChartPainter,
  type ChartSize,
} from "./chart-size";
import {
  areaPath,
  indexX,
  linePath,
  linearScale,
  parseChartDate,
  resolveTimeSeriesYDomain,
  round,
  shortDateLabel,
  timeScale,
  yTicks,
  type Point,
} from "./geometry";

export interface AreaOptions {
  readonly dataKey: string;
  readonly label?: string;
  readonly fill?: string;
  readonly fillOpacity?: number;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly curve?: "monotone" | "natural";
  readonly showLine?: boolean;
  readonly gradientToOpacity?: number;
  readonly dashFromIndex?: number;
  readonly dashArray?: string;
}

export interface AreaChild extends AreaOptions {
  readonly _tag: "Area";
}

export const Area = (options: AreaOptions): AreaChild => ({
  _tag: "Area",
  fill: options.fill ?? chartCssVars.linePrimary,
  fillOpacity: options.fillOpacity ?? 0.4,
  stroke: options.stroke,
  strokeWidth: options.strokeWidth ?? 2,
  curve: options.curve ?? "monotone",
  showLine: options.showLine ?? true,
  gradientToOpacity: options.gradientToOpacity ?? 0,
  dashFromIndex: options.dashFromIndex,
  dashArray: options.dashArray ?? "6,4",
  dataKey: options.dataKey,
  label: options.label,
});

export interface LineOptions {
  readonly dataKey: string;
  readonly label?: string;
  readonly stroke?: string;
  readonly strokeWidth?: number;
  readonly curve?: "monotone" | "natural";
  readonly fadeEdges?: boolean;
  readonly dashFromIndex?: number;
  readonly dashArray?: string;
}

export interface LineChild extends LineOptions {
  readonly _tag: "Line";
}

export const Line = (options: LineOptions): LineChild => ({
  _tag: "Line",
  stroke: options.stroke ?? chartCssVars.lineSecondary,
  strokeWidth: options.strokeWidth ?? 2.5,
  curve: options.curve ?? "natural",
  fadeEdges: options.fadeEdges ?? true,
  dashFromIndex: options.dashFromIndex,
  dashArray: options.dashArray ?? "6,4",
  dataKey: options.dataKey,
  label: options.label,
});

export type AreaChartChild =
  | GridChild
  | AreaChild
  | LineChild
  | XAxisChild
  | YAxisChild
  | ChartTooltipChild;

export interface AreaChartOptions {
  readonly id: string;
  readonly data?: ReadonlyArray<ChartDatum>;
  readonly xDataKey?: string;
  readonly margin?: Partial<Margin>;
  readonly animationDuration?: number;
  readonly aspectRatio?: string;
  readonly height?: number;
  readonly width?: number;
  readonly children?: ReadonlyArray<AreaChartChild>;
  readonly label?: string;
  readonly formatValue?: (value: number) => string;
}

const splitDash = (
  points: Point[],
  dashFromIndex: number | undefined,
): { solid: Point[]; dashed: Point[] } => {
  if (dashFromIndex === undefined) return { solid: points, dashed: [] };
  if (dashFromIndex <= 0) return { solid: [], dashed: points };
  if (dashFromIndex >= points.length) return { solid: points, dashed: [] };
  return { solid: points.slice(0, dashFromIndex + 1), dashed: points.slice(dashFromIndex) };
};

const layoutArea = (
  options: AreaChartOptions,
  size: ChartSize,
  format: (value: number) => string,
) => {
  const data = options.data ?? [];
  const children = options.children ?? [Grid(), XAxis(), YAxis(), ChartTooltip.child()];
  const xDataKey = options.xDataKey ?? "date";
  const width = size.width;
  const height = size.height;
  const areas = findChildren<AreaChild>(children, "Area");
  const lines = findChildren<LineChild>(children, "Line");
  const keys = [...areas.map((area) => area.dataKey), ...lines.map((line) => line.dataKey)];
  const yDomain = resolveTimeSeriesYDomain(seriesValues(data, keys));
  const yAxis = findChild<YAxisChild>(children, "YAxis");
  const orientation = yAxis?.orientation ?? "left";
  const provisional = plotMargin(options.margin, height, [], orientation);
  const provisionalInner = Math.max(0, height - provisional.top - provisional.bottom);
  const tickLabels = yTicks(linearScale(yDomain, [provisionalInner, 0])).map(format);
  const margin = plotMargin(options.margin, height, tickLabels, orientation);
  const innerWidth = Math.max(0, width - margin.left - margin.right);
  const innerHeight = Math.max(0, height - margin.top - margin.bottom);
  const yScale = linearScale(yDomain, [innerHeight, 0]);
  const labels = data.map((row) => readLabel(row, xDataKey));
  const dates = data.map((row) => parseChartDate(row[xDataKey]));
  const uniqueDates =
    dates.length > 0 &&
    dates.every((date) => date !== null) &&
    new Set(dates.map((date) => date?.getTime())).size === dates.length;
  const useTime = uniqueDates;
  const xAt = (index: number): number => {
    if (useTime) {
      const first = dates[0];
      const last = dates[dates.length - 1];
      if (!first || !last) return indexX(index, data.length, innerWidth);
      return timeScale([first, last], [0, innerWidth])(dates[index] ?? first);
    }
    return indexX(index, data.length, innerWidth);
  };
  const xs = data.map((_, index) => xAt(index));
  const pointsFor = (key: string): Point[] =>
    data.flatMap((row, index) => {
      const value = readOptionalNumber(row, key);
      return value === null ? [] : [{ x: xAt(index), y: yScale(value) }];
    });
  return {
    data,
    children,
    margin,
    width,
    height,
    innerWidth,
    innerHeight,
    areas,
    lines,
    keys,
    yScale,
    labels,
    useTime,
    xAt,
    xs,
    pointsFor,
    xDataKey,
    grid: findChild<GridChild>(children, "Grid") ?? defaultGrid(),
    xAxis: findChild<XAxisChild>(children, "XAxis"),
    yAxis,
    tooltip: findChild<ChartTooltipChild>(children, "ChartTooltip"),
    baseline: yScale(Math.min(Math.max(yDomain[0], 0), yDomain[1])),
  };
};

const hoverBand = (
  layout: ReturnType<typeof layoutArea>,
  index: number,
): { left: number; width: number } => {
  const x = layout.xs[index] ?? 0;
  const xs = layout.xs;
  const start = index === 0 ? 0 : ((xs[index - 1] ?? x) + x) / 2;
  const end = index === xs.length - 1 ? layout.innerWidth : (x + (xs[index + 1] ?? x)) / 2;
  return {
    left: ((layout.margin.left + start) / layout.width) * 100,
    width: ((end - start) / layout.width) * 100,
  };
};

const pointTitle = (layout: ReturnType<typeof layoutArea>, index: number): string => {
  const row = layout.data[index];
  const axisLabel = layout.xAxis?.labels?.[index];
  if (axisLabel) return axisLabel;
  const rowLabel = layout.labels[index] ?? "";
  if (rowLabel) return layout.useTime ? shortDateLabel(row?.[layout.xDataKey]) : rowLabel;
  return `Point ${index + 1}`;
};

const paintArea = (node: HTMLElement, options: AreaChartOptions, size: ChartSize) => {
  const format =
    findChild<ChartTooltipChild>(options.children, "ChartTooltip")?.formatValue ??
    options.formatValue ??
    findChild<YAxisChild>(options.children, "YAxis")?.formatValue ??
    ((value: number) => String(value));
  const layout = layoutArea(options, size, format);
  const svg = node.querySelector("svg");
  if (svg) svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
  const plot = node.querySelector("[data-chart-plot]");
  if (plot) plot.setAttribute("transform", `translate(${layout.margin.left} ${layout.margin.top})`);
  for (const area of layout.areas) {
    const points = layout.pointsFor(area.dataKey);
    const curve = area.curve === "natural" ? curveNatural : curveMonotoneX;
    node
      .querySelector(`[data-area-fill="${area.dataKey}"]`)
      ?.setAttribute("d", areaPath(points, layout.baseline, curve));
    const split = splitDash(points, area.dashFromIndex);
    node
      .querySelector(`[data-area-line="${area.dataKey}"]`)
      ?.setAttribute("d", linePath(split.solid, curve));
    node
      .querySelector(`[data-area-dash="${area.dataKey}"]`)
      ?.setAttribute("d", split.dashed.length > 0 ? linePath(split.dashed, curve) : "");
  }
  for (const line of layout.lines) {
    const points = layout.pointsFor(line.dataKey);
    const curve = line.curve === "monotone" ? curveMonotoneX : curveNatural;
    const split = splitDash(points, line.dashFromIndex);
    node
      .querySelector(`[data-line="${line.dataKey}"]`)
      ?.setAttribute("d", linePath(split.solid, curve));
    node
      .querySelector(`[data-line-dash="${line.dataKey}"]`)
      ?.setAttribute("d", split.dashed.length > 0 ? linePath(split.dashed, curve) : "");
  }
  node.querySelectorAll("[data-chart-y]").forEach((label) => {
    const tick = Number((label as HTMLElement).dataset.chartY);
    (label as HTMLElement).style.top =
      `${round(((layout.margin.top + layout.yScale(tick)) / layout.height) * 100)}%`;
  });
  paintGrid(node, layout.innerWidth, layout.innerHeight, layout.yScale);
  node.querySelectorAll("[data-line-fade]").forEach((gradient) => {
    gradient.setAttribute("x2", String(layout.innerWidth));
  });
  if (layout.data.length === 1) {
    for (const area of layout.areas) {
      const point = layout.pointsFor(area.dataKey)[0];
      const marker = node.querySelector(`[data-area-point="${area.dataKey}"]`);
      if (!point || !marker) continue;
      marker.setAttribute("cx", String(round(point.x)));
      marker.setAttribute("cy", String(round(point.y)));
    }
  }
  node.querySelectorAll("[data-chart-y]").forEach((label) => {
    const gap = layout.yAxis?.labelGap ?? 8;
    const gutter =
      layout.yAxis?.orientation === "right" ? layout.margin.right : layout.margin.left;
    (label as HTMLElement).style.width = `${gutter - gap}px`;
  });
  layout.data.forEach((row, index) => {
    for (const area of layout.areas) {
      const dot = node.querySelector(`[data-area-dot="${area.dataKey}-${index}"]`) as HTMLElement | null;
      const value = readOptionalNumber(row, area.dataKey);
      if (!dot || value === null) continue;
      dot.style.top = `${round(((layout.margin.top + layout.yScale(value)) / layout.height) * 100)}%`;
    }
  });
  const visibleTicks = new Set(
    pickTickIndexes(layout.data.length, layout.width < 420 ? 3 : (layout.xAxis?.numTicks ?? 5)),
  );
  node.querySelectorAll("[data-area-x]").forEach((label) => {
    const index = Number((label as HTMLElement).dataset.areaX);
    const left = ((layout.margin.left + layout.xAt(index)) / layout.width) * 100;
    (label as HTMLElement).style.left = `${round(left)}%`;
    (label as HTMLElement).style.display = visibleTicks.has(index) ? "" : "none";
  });
  layout.data.forEach((_, index) => {
    const hover = node.querySelector(`[data-area-hover="${index}"]`) as HTMLElement | null;
    if (!hover) return;
    const band = hoverBand(layout, index);
    hover.style.left = `${round(band.left)}%`;
    hover.style.width = `${round(band.width)}%`;
  });
};

export const AreaChart = <M>(h: Html.H<M>, options: AreaChartOptions) => {
  const chartId = chartDomId(options.id, options.label, options.id);
  const fallback = {
    width: options.width ?? 640,
    height: options.height ?? Math.round((options.width ?? 640) / 2),
  };
  const size = cachedChartSize(chartId, fallback);
  const previewFormat =
    findChild<ChartTooltipChild>(options.children, "ChartTooltip")?.formatValue ??
    options.formatValue ??
    findChild<YAxisChild>(options.children, "YAxis")?.formatValue ??
    ((value: number) => String(value));
  const layout = layoutArea(options, size, previewFormat);
  const format =
    layout.tooltip?.formatValue ??
    options.formatValue ??
    layout.yAxis?.formatValue ??
    ((value: number) => String(value));
  const tickIndexes = pickTickIndexes(
    layout.data.length,
    layout.width < 420 ? 3 : (layout.xAxis?.numTicks ?? 5),
  );
  registerChartPainter(chartId, (node, next) => paintArea(node, options, next));

  if (layout.data.length === 0) {
    return h.div
      .attrs({
        class: `${chartContainerClass} flex items-center justify-center text-sm text-muted-foreground`,
        style: `height: ${fallback.height}px`,
        role: "img",
        "aria-label": options.label ?? "Area chart",
      })
      .children("No data");
  }

  return h.div
    .attrs({
      class: chartContainerClass,
      style:
        options.height === undefined
          ? `aspect-ratio: ${options.aspectRatio ?? "2 / 1"}`
          : `aspect-ratio: ${options.aspectRatio ?? "2 / 1"}; height: ${options.height}px`,
      role: "img",
      "aria-label": options.label ?? "Area chart",
      "data-chart-id": chartId,
    })
    .onMount(ChartSizeMount({ id: chartId }))
    .children(
      h.svg
        .attrs({
          viewBox: `0 0 ${layout.width} ${layout.height}`,
          class: "h-full w-full overflow-visible",
          preserveAspectRatio: "xMidYMid meet",
        })
        .children(
          h.defs.children(
            ...layout.areas.map((area) =>
              h.linearGradient
                .key(area.dataKey)
                .attrs({
                  id: `${chartId}-${area.dataKey}-fill`,
                  x1: "0",
                  y1: "0",
                  x2: "0",
                  y2: "1",
                })
                .children(
                  h.stop.attrs({
                    offset: "0%",
                    "stop-color": area.fill ?? chartCssVars.linePrimary,
                    "stop-opacity": String(area.fillOpacity ?? 0.4),
                  }),
                  h.stop.attrs({
                    offset: "100%",
                    "stop-color": area.fill ?? chartCssVars.linePrimary,
                    "stop-opacity": String(area.gradientToOpacity ?? 0),
                  }),
                ),
            ),
            ...layout.lines
              .filter((line) => line.fadeEdges !== false)
              .map((line) =>
                h.linearGradient
                  .key(`fade-${line.dataKey}`)
                  .attrs({
                    id: `${chartId}-${line.dataKey}-fade`,
                    "data-line-fade": "",
                    x1: "0",
                    y1: "0",
                    x2: String(layout.innerWidth),
                    y2: "0",
                    gradientUnits: "userSpaceOnUse",
                  })
                  .children(
                    h.stop.attrs({
                      offset: "0%",
                      "stop-color": line.stroke ?? chartCssVars.lineSecondary,
                      "stop-opacity": "0",
                    }),
                    h.stop.attrs({
                      offset: "15%",
                      "stop-color": line.stroke ?? chartCssVars.lineSecondary,
                      "stop-opacity": "1",
                    }),
                    h.stop.attrs({
                      offset: "85%",
                      "stop-color": line.stroke ?? chartCssVars.lineSecondary,
                      "stop-opacity": "1",
                    }),
                    h.stop.attrs({
                      offset: "100%",
                      "stop-color": line.stroke ?? chartCssVars.lineSecondary,
                      "stop-opacity": "0",
                    }),
                  ),
              ),
          ),
          h.g
            .attrs({
              transform: `translate(${layout.margin.left} ${layout.margin.top})`,
              "data-chart-plot": "",
            })
            .children(
              renderGrid(h, {
                grid: layout.grid,
                yScale: layout.yScale,
                innerWidth: layout.innerWidth,
                innerHeight: layout.innerHeight,
                fadeId: `${chartId}-grid-fade`,
              }),
              h.g.attrs({ class: "chart-plot" }).children(
                ...layout.areas.map((area) => {
                  const points = layout.pointsFor(area.dataKey);
                  const curve = area.curve === "natural" ? curveNatural : curveMonotoneX;
                  const stroke = area.stroke ?? area.fill ?? chartCssVars.linePrimary;
                  const split = splitDash(points, area.dashFromIndex);
                  return h.g.key(area.dataKey).children(
                    h.path.attrs({
                      "data-area-fill": area.dataKey,
                      d: areaPath(points, layout.baseline, curve),
                      fill: `url(#${chartId}-${area.dataKey}-fill)`,
                      stroke: "none",
                    }),
                    area.showLine === false
                      ? null
                      : h.path.attrs({
                          "data-area-line": area.dataKey,
                          d: linePath(split.solid, curve),
                          fill: "none",
                          stroke,
                          "stroke-width": String(area.strokeWidth ?? 2),
                          "stroke-linecap": "round",
                          "stroke-linejoin": "round",
                        }),
                    split.dashed.length > 0
                      ? h.path.attrs({
                          "data-area-dash": area.dataKey,
                          d: linePath(split.dashed, curve),
                          fill: "none",
                          stroke,
                          "stroke-width": String(area.strokeWidth ?? 2),
                          "stroke-linecap": "round",
                          "stroke-dasharray": area.dashArray ?? "6,4",
                        })
                      : null,
                  );
                }),
                ...layout.lines.map((line) => {
                  const points = layout.pointsFor(line.dataKey);
                  const curve = line.curve === "monotone" ? curveMonotoneX : curveNatural;
                  const split = splitDash(points, line.dashFromIndex);
                  const stroke =
                    line.fadeEdges === false
                      ? (line.stroke ?? chartCssVars.lineSecondary)
                      : `url(#${chartId}-${line.dataKey}-fade)`;
                  return h.g.key(line.dataKey).children(
                    h.path.attrs({
                      "data-line": line.dataKey,
                      d: linePath(split.solid, curve),
                      fill: "none",
                      stroke,
                      "stroke-width": String(line.strokeWidth ?? 2.5),
                      "stroke-linecap": "round",
                      "stroke-linejoin": "round",
                    }),
                    split.dashed.length > 0
                      ? h.path.attrs({
                          "data-line-dash": line.dataKey,
                          d: linePath(split.dashed, curve),
                          fill: "none",
                          stroke: line.stroke ?? chartCssVars.lineSecondary,
                          "stroke-width": String(line.strokeWidth ?? 2.5),
                          "stroke-dasharray": line.dashArray ?? "6,4",
                        })
                      : null,
                  );
                }),
                layout.data.length === 1
                  ? layout.areas.flatMap((area) => {
                      const point = layout.pointsFor(area.dataKey)[0];
                      if (!point) return [];
                      return [
                        h.circle.attrs({
                          "data-area-point": area.dataKey,
                          cx: String(round(point.x)),
                          cy: String(round(point.y)),
                          r: "4",
                          fill: area.fill ?? chartCssVars.linePrimary,
                        }),
                      ];
                    })
                  : null,
              ),
            ),
        ),
      ...renderYAxisLabels(h, {
        axis: layout.yAxis,
        yScale: layout.yScale,
        margin: layout.margin,
        innerHeight: layout.innerHeight,
        height: layout.height,
        formatValue: format,
      }),
      ...(layout.xAxis
        ? tickIndexes.map((index) => {
            const label =
              layout.xAxis?.labels?.[index] ??
              (layout.useTime
                ? shortDateLabel(layout.data[index]?.[layout.xDataKey])
                : (layout.labels[index] ?? ""));
            const left = ((layout.margin.left + layout.xAt(index)) / layout.width) * 100;
            return h.div
              .key(`x-${index}`)
              .attrs({
                class: `pointer-events-none absolute ${chartLabelClass}`,
                "data-area-x": String(index),
                style: `left: ${round(left)}%; bottom: 12px; transform: translateX(-50%)`,
              })
              .children(label);
          })
        : []),
      ...layout.data.map((row, index) => {
        const band = hoverBand(layout, index);
        const title = pointTitle(layout, index);
        const peak = Math.max(
          ...layout.keys.flatMap((key) => {
            const value = readOptionalNumber(row, key);
            return value === null ? [] : [value];
          }),
          0,
        );
        return h.div
          .key(`hover-${index}`)
          .attrs({
            class: "group/point absolute top-0 bottom-0 outline-none",
            "data-area-hover": String(index),
            style: `left: ${round(band.left)}%; width: ${round(band.width)}%`,
            tabindex: "0",
          })
          .children(
            layout.tooltip?.showCrosshair === false
              ? null
              : h.div.attrs({
                  class:
                    "pointer-events-none absolute inset-y-10 left-1/2 hidden w-px bg-chart-crosshair group-hover/point:block group-focus-within/point:block",
                }),
            ...layout.areas.flatMap((area) => {
              const value = readOptionalNumber(row, area.dataKey);
              if (value === null) return [];
              return [
                h.span.attrs({
                  class:
                    "chart-hover-dot pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background",
                  "data-area-dot": `${area.dataKey}-${index}`,
                  style: `left: 50%; top: ${round(((layout.margin.top + layout.yScale(value)) / layout.height) * 100)}%; background-color: ${area.fill ?? chartCssVars.linePrimary}`,
                }),
              ];
            }),
            ...layout.lines.flatMap((line) => {
              const value = readOptionalNumber(row, line.dataKey);
              if (value === null) return [];
              return [
                h.span.attrs({
                  class:
                    "chart-hover-dot pointer-events-none absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-background",
                  style: `left: 50%; top: ${round(((layout.margin.top + layout.yScale(value)) / layout.height) * 100)}%; background-color: ${line.stroke ?? chartCssVars.lineSecondary}`,
                }),
              ];
            }),
            layout.tooltip
              ? ChartTooltip(h, {
                  title,
                  formatValue: format,
                  rows: [
                    ...layout.areas.flatMap((area) => {
                      const value = readOptionalNumber(row, area.dataKey);
                      return value === null
                        ? []
                        : [
                            {
                              label: area.label ?? area.dataKey,
                              value: format(value),
                              color: area.fill ?? chartCssVars.linePrimary,
                            },
                          ];
                    }),
                    ...layout.lines.flatMap((line) => {
                      const value = readOptionalNumber(row, line.dataKey);
                      return value === null
                        ? []
                        : [
                            {
                              label: line.label ?? line.dataKey,
                              value: format(value),
                              color: line.stroke ?? chartCssVars.lineSecondary,
                            },
                          ];
                    }),
                  ],
                  style: (() => {
                    const topPct =
                      ((layout.margin.top + layout.yScale(peak)) / layout.height) * 100;
                    return topPct < 42
                      ? `left: 50%; top: ${round(topPct)}%; transform: translate(-50%, 12px)`
                      : `left: 50%; top: ${round(topPct)}%; transform: translate(-50%, calc(-100% - 12px))`;
                  })(),
                })
              : null,
            layout.tooltip?.showDatePill === false ? null : DatePill(h, title),
          );
      }),
    );
};

export interface LineChartOptions extends Omit<AreaChartOptions, "children"> {
  readonly children?: ReadonlyArray<AreaChartChild>;
}

export const LineChart = <M>(h: Html.H<M>, options: LineChartOptions) => AreaChart(h, options);
