import type { Html } from "effect/ui/html";
import { Grid, type GridChild } from "./Grid";
import { ChartTooltip, chartContainerClass, type ChartTooltipChild } from "./ChartTooltip";
import { BarXAxis, pickBarLabelIndexes, type BarXAxisChild, type YAxisChild } from "./axes";
import { defaultGrid, findChild, findChildren, renderGrid, renderYAxisLabels } from "./cartesian";
import {
  chartCssVars,
  chartLabelClass,
  readLabel,
  readNumber,
  resolveMargin,
  type ChartDatum,
  type Margin,
} from "./chart-context";
import {
  ChartSizeMount,
  cachedChartSize,
  registerChartPainter,
  type ChartSize,
} from "./chart-size";
import { bandScale, linearScale, resolveBarYDomain, round } from "./geometry";

export interface BarOptions {
  readonly dataKey: string;
  readonly label?: string;
  readonly fill?: string;
  readonly stroke?: string;
  readonly lineCap?: "round" | "butt" | number;
  readonly fadedOpacity?: number;
  readonly groupGap?: number;
  readonly showValue?: boolean;
  readonly valueLabelFormatter?: (value: number) => string;
}

export interface BarChild extends BarOptions {
  readonly _tag: "Bar";
}

export const Bar = (options: BarOptions): BarChild => ({
  _tag: "Bar",
  fill: options.fill ?? chartCssVars.linePrimary,
  stroke: options.stroke,
  lineCap: options.lineCap ?? "round",
  fadedOpacity: options.fadedOpacity ?? 0.3,
  groupGap: options.groupGap ?? 4,
  showValue: options.showValue ?? false,
  valueLabelFormatter: options.valueLabelFormatter,
  dataKey: options.dataKey,
  label: options.label,
});

export type BarChartChild = GridChild | BarChild | BarXAxisChild | YAxisChild | ChartTooltipChild;

export interface BarChartOptions<M = never> {
  readonly id?: string;
  readonly data?: ReadonlyArray<ChartDatum>;
  readonly xDataKey?: string;
  readonly margin?: Partial<Margin>;
  readonly animationDuration?: number;
  readonly aspectRatio?: string;
  readonly height?: number;
  readonly width?: number;
  readonly barGap?: number;
  readonly stacked?: boolean;
  readonly children?: ReadonlyArray<BarChartChild>;
  readonly label?: string;
  readonly formatValue?: (value: number) => string;
  readonly onBarClick?: (index: number) => M;
  readonly selectedIndex?: number;
  readonly referenceLine?: { readonly value: number; readonly label?: string };
}

const cornerRadius = (lineCap: BarChild["lineCap"], barWidth: number): number => {
  if (typeof lineCap === "number") return lineCap;
  if (lineCap === "round") return Math.min(barWidth / 2, 8);
  return 0;
};

const layoutBar = <M>(options: BarChartOptions<M>, size: ChartSize) => {
  const data = options.data ?? [];
  const children = options.children ?? [
    Grid(),
    BarXAxis(),
    ChartTooltip.child({ showCrosshair: false }),
  ];
  const xDataKey = options.xDataKey ?? "name";
  const margin = resolveMargin(options.margin);
  const width = size.width;
  const height = size.height;
  const innerWidth = Math.max(0, width - margin.left - margin.right);
  const innerHeight = Math.max(0, height - margin.top - margin.bottom);
  return { data, children, xDataKey, margin, width, height, innerWidth, innerHeight };
};

const paintBar = <M>(node: HTMLElement, options: BarChartOptions<M>, size: ChartSize) => {
  const layout = layoutBar(options, size);
  const bars = findChildren<BarChild>(layout.children, "Bar");
  const keys = bars.map((bar) => bar.dataKey);
  const stacked = options.stacked ?? false;
  const totals = layout.data.map((row) =>
    stacked
      ? keys.reduce((sum, key) => sum + readNumber(row, key), 0)
      : Math.max(...keys.map((key) => readNumber(row, key)), 0),
  );
  const signed = layout.data.flatMap((row) => keys.map((key) => readNumber(row, key)));
  const yDomain = resolveBarYDomain(stacked ? totals : signed);
  const yScale = linearScale(yDomain, [layout.innerHeight, 0]);
  const categories = layout.data.map(
    (row, index) => readLabel(row, layout.xDataKey) || String(index),
  );
  const xScale = bandScale(categories, [0, layout.innerWidth], options.barGap ?? 0.2);
  const seriesCount = Math.max(1, bars.length);
  const zeroY = yScale(0);
  const svg = node.querySelector("svg");
  if (svg) svg.setAttribute("viewBox", `0 0 ${layout.width} ${layout.height}`);
  node
    .querySelector("[data-chart-plot]")
    ?.setAttribute("transform", `translate(${layout.margin.left} ${layout.margin.top})`);
  node.querySelectorAll("line").forEach((line) => {
    if (line.getAttribute("x2") !== null) line.setAttribute("x2", String(layout.innerWidth));
  });
  layout.data.forEach((row, index) => {
    const category = categories[index] ?? String(index);
    const bandX = xScale(category) ?? 0;
    const bandWidth = xScale.bandwidth();
    let stackedOffset = 0;
    bars.forEach((bar, seriesIndex) => {
      const value = readNumber(row, bar.dataKey);
      const groupGap = seriesCount > 1 && !stacked ? (bar.groupGap ?? 4) : 0;
      const barWidth = stacked
        ? bandWidth
        : (bandWidth - groupGap * (seriesCount - 1)) / seriesCount;
      const x = stacked ? bandX : bandX + seriesIndex * (barWidth + groupGap);
      const y0 = stacked ? yScale(stackedOffset) : zeroY;
      const y1 = stacked ? yScale(stackedOffset + value) : yScale(value);
      if (stacked) stackedOffset += value;
      const top = Math.min(y0, y1);
      const barHeight = Math.max(0, Math.abs(y1 - y0));
      const rect = node.querySelector(`[data-bar="${bar.dataKey}-${index}"]`);
      if (!rect) return;
      rect.setAttribute("x", String(round(x)));
      rect.setAttribute("y", String(round(top)));
      rect.setAttribute("width", String(round(Math.max(barWidth, 0))));
      rect.setAttribute("height", String(round(barHeight)));
      rect.setAttribute("rx", String(round(cornerRadius(bar.lineCap, barWidth))));
    });
    const hover = node.querySelector(`[data-bar-hover="${index}"]`) as HTMLElement | null;
    if (hover) {
      hover.style.left = `${round(((layout.margin.left + bandX) / layout.width) * 100)}%`;
      hover.style.width = `${round((bandWidth / layout.width) * 100)}%`;
    }
  });
  const axis = findChild<BarXAxisChild>(layout.children, "BarXAxis");
  const visibleLabels = new Set(
    pickBarLabelIndexes(
      layout.data.length,
      axis && !axis.showAllLabels && layout.width < 420
        ? { ...axis, maxLabels: Math.min(axis.maxLabels ?? 12, 4) }
        : axis,
    ),
  );
  node.querySelectorAll("[data-bar-x]").forEach((label) => {
    const index = Number((label as HTMLElement).dataset.barX);
    const category = categories[index] ?? "";
    const left =
      ((layout.margin.left + (xScale(category) ?? 0) + xScale.bandwidth() / 2) / layout.width) *
      100;
    (label as HTMLElement).style.left = `${round(left)}%`;
    (label as HTMLElement).style.display = visibleLabels.has(index) ? "" : "none";
  });
  node.querySelectorAll("[data-chart-y]").forEach((label) => {
    const tick = Number((label as HTMLElement).dataset.chartY);
    (label as HTMLElement).style.top =
      `${round(((layout.margin.top + yScale(tick)) / layout.height) * 100)}%`;
  });
};

export const BarChart = <M>(h: Html.H<M>, options: BarChartOptions<M>) => {
  const chartId = options.id ?? options.label ?? "bar-chart";
  const fallback = {
    width: options.width ?? 640,
    height: options.height ?? Math.round((options.width ?? 640) / 2),
  };
  const size = cachedChartSize(chartId, fallback);
  const { data, children, xDataKey, margin, width, height, innerWidth, innerHeight } = layoutBar(
    options,
    size,
  );
  registerChartPainter(chartId, (node, next) => paintBar(node, options, next));
  const bars = findChildren<BarChild>(children, "Bar");
  const keys = bars.map((bar) => bar.dataKey);
  const stacked = options.stacked ?? false;
  const totals = data.map((row) =>
    stacked
      ? keys.reduce((sum, key) => sum + readNumber(row, key), 0)
      : Math.max(...keys.map((key) => readNumber(row, key)), 0),
  );
  const signed = data.flatMap((row) => keys.map((key) => readNumber(row, key)));
  const yDomain = resolveBarYDomain(stacked ? totals : signed);
  const yScale = linearScale(yDomain, [innerHeight, 0]);
  const categories = data.map((row, index) => readLabel(row, xDataKey) || String(index));
  const xScale = bandScale(categories, [0, innerWidth], options.barGap ?? 0.2);
  const grid = findChild<GridChild>(children, "Grid") ?? defaultGrid();
  const xAxis = findChild<BarXAxisChild>(children, "BarXAxis");
  const yAxis = findChild<YAxisChild>(children, "YAxis");
  const tooltip = findChild<ChartTooltipChild>(children, "ChartTooltip");
  const format =
    tooltip?.formatValue ??
    options.formatValue ??
    yAxis?.formatValue ??
    ((value: number) => String(value));
  const seriesCount = Math.max(1, bars.length);
  const tickIndexes = new Set(
    pickBarLabelIndexes(
      data.length,
      xAxis && !xAxis.showAllLabels && width < 420
        ? { ...xAxis, maxLabels: Math.min(xAxis.maxLabels ?? 12, 4) }
        : xAxis,
    ),
  );
  const zeroY = yScale(0);

  return h.div
    .attrs({
      class: `${chartContainerClass} chart-bars`,
      style: `aspect-ratio: ${options.aspectRatio ?? "2 / 1"}; height: ${fallback.height}px`,
      role: options.onBarClick ? "group" : "img",
      "aria-label": options.label ?? "Bar chart",
      "data-chart-id": chartId,
    })
    .onMount(ChartSizeMount({ id: chartId }))
    .children(
      h.svg
        .attrs({
          viewBox: `0 0 ${width} ${height}`,
          class: "h-full w-full overflow-visible",
          preserveAspectRatio: "xMidYMid meet",
        })
        .children(
          h.g
            .attrs({ transform: `translate(${margin.left} ${margin.top})`, "data-chart-plot": "" })
            .children(
              renderGrid(h, {
                grid,
                yScale,
                innerWidth,
                innerHeight,
                fadeId: `${options.id ?? "bar-chart"}-grid-fade`,
              }),
              options.referenceLine
                ? h.line.attrs({
                    x1: "0",
                    x2: String(innerWidth),
                    y1: String(round(yScale(options.referenceLine.value))),
                    y2: String(round(yScale(options.referenceLine.value))),
                    stroke: chartCssVars.foregroundMuted,
                    "stroke-dasharray": "4,4",
                  })
                : null,
              ...data.map((row, index) => {
                const category = categories[index] ?? String(index);
                const bandX = xScale(category) ?? 0;
                const bandWidth = xScale.bandwidth();
                let stackedOffset = 0;
                return h.g.key(`group-${index}`).children(
                  ...bars.map((bar, seriesIndex) => {
                    const value = readNumber(row, bar.dataKey);
                    const groupGap = seriesCount > 1 && !stacked ? (bar.groupGap ?? 4) : 0;
                    const barWidth = stacked
                      ? bandWidth
                      : (bandWidth - groupGap * (seriesCount - 1)) / seriesCount;
                    const x = stacked ? bandX : bandX + seriesIndex * (barWidth + groupGap);
                    const y0 = stacked ? yScale(stackedOffset) : zeroY;
                    const y1 = stacked ? yScale(stackedOffset + value) : yScale(value);
                    if (stacked) stackedOffset += value;
                    const top = Math.min(y0, y1);
                    const barHeight = Math.max(0, Math.abs(y1 - y0));
                    const rx = cornerRadius(bar.lineCap, barWidth);
                    const dimmed =
                      options.selectedIndex !== undefined && options.selectedIndex !== index;
                    return h.g.key(`${bar.dataKey}-${index}`).children(
                      h.rect.attrs({
                        class: "chart-bar",
                        "data-bar": `${bar.dataKey}-${index}`,
                        x: String(round(x)),
                        y: String(round(top)),
                        width: String(round(Math.max(barWidth, 0))),
                        height: String(round(barHeight)),
                        rx: String(round(rx)),
                        fill: bar.fill ?? chartCssVars.linePrimary,
                        opacity: dimmed ? String(bar.fadedOpacity ?? 0.3) : "1",
                        style: `transform-origin: ${round(x + barWidth / 2)}px ${round(zeroY)}px; animation-delay: ${index * 40}ms`,
                      }),
                      bar.showValue && value !== 0
                        ? h.svgText
                            .attrs({
                              x: String(round(x + barWidth / 2)),
                              y: String(round(top - 4)),
                              "text-anchor": "middle",
                              fill: "var(--chart-label)",
                              "font-size": "12",
                              "font-family": "var(--font-mono)",
                              style: "font-variant-numeric: tabular-nums",
                            })
                            .children((bar.valueLabelFormatter ?? format)(Math.abs(value)))
                        : null,
                    );
                  }),
                );
              }),
            ),
        ),
      ...renderYAxisLabels(h, {
        axis: yAxis,
        yScale,
        margin,
        innerHeight,
        height,
        formatValue: format,
      }),
      ...(xAxis
        ? categories.map((category, index) => {
            const left =
              ((margin.left + (xScale(category) ?? 0) + xScale.bandwidth() / 2) / width) * 100;
            return h.div
              .key(`x-${index}`)
              .attrs({
                class: `pointer-events-none absolute ${chartLabelClass}`,
                "data-bar-x": String(index),
                style: `left: ${round(left)}%; bottom: 12px; transform: translateX(-50%); display: ${tickIndexes.has(index) ? "block" : "none"}`,
              })
              .children(category);
          })
        : []),
      ...data.map((row, index) => {
        const category = categories[index] ?? "";
        const left = ((margin.left + (xScale(category) ?? 0)) / width) * 100;
        const widthPct = (xScale.bandwidth() / width) * 100;
        const target = h.div
          .key(`hover-${index}`)
          .attrs({
            class: `group/point absolute top-0 bottom-0 outline-none ${options.onBarClick ? "cursor-pointer" : ""}`,
            "data-bar-hover": String(index),
            style: `left: ${round(left)}%; width: ${round(widthPct)}%`,
            tabindex: "0",
            role: options.onBarClick ? "button" : undefined,
          })
          .children(
            tooltip
              ? ChartTooltip(h, {
                  title: category || `Bar ${index + 1}`,
                  formatValue: format,
                  rows: bars.map((bar) => ({
                    label: bar.label ?? bar.dataKey,
                    value: format(Math.abs(readNumber(row, bar.dataKey))),
                    color: bar.fill ?? chartCssVars.linePrimary,
                  })),
                  style: "left: 50%; top: 18%; transform: translate(-50%, 0)",
                })
              : null,
          );
        if (!options.onBarClick) return target;
        return target.on("click", options.onBarClick(index));
      }),
    );
};
