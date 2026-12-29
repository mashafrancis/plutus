import type { Html } from "effect/ui/html";
import { ChartTooltip, chartFigureAttrs, chartContainerClass } from "./ChartTooltip";
import { extent, paletteColor, round } from "./geometry";

export interface BarSeries {
  readonly key: string;
  readonly label: string;
  readonly color?: string;
  readonly values: ReadonlyArray<number>;
  /** Draws this series below the zero line, for transfers in and out. */
  readonly below?: boolean;
}

export interface BarChartOptions<M = never> {
  readonly labels: ReadonlyArray<string>;
  readonly series: ReadonlyArray<BarSeries>;
  readonly height?: number;
  readonly stacked?: boolean;
  readonly formatValue?: (value: number) => string;
  readonly label?: string;
  /** Dashed horizontal reference line, such as the average per bar. */
  readonly referenceLine?: { readonly value: number; readonly label?: string };
  /** Writes each bar's value inside or above the bar. */
  readonly showValues?: boolean;
  /** Makes each bar a button. The callback returns the message for that bar. */
  readonly onBarClick?: (index: number) => M;
  /** Highlights one bar. */
  readonly selectedIndex?: number;
}

const WIDTH = 600;

export const BarChart = <M>(h: Html.H<M>, options: BarChartOptions<M>) => {
  const height = options.height ?? 240;
  const format = options.formatValue ?? ((value: number) => String(value));
  const count = options.labels.length;
  const diverging = options.series.some((series) => series.below);
  const aboveSeries = options.series.filter((series) => !series.below);
  const belowSeries = options.series.filter((series) => series.below);
  const seriesCount = Math.max(1, options.series.length);
  const totals = options.labels.map((_, index) =>
    aboveSeries.reduce((sum, series) => sum + Math.max(0, series.values[index] ?? 0), 0),
  );
  const belowTotals = options.labels.map((_, index) =>
    belowSeries.reduce((sum, series) => sum + Math.max(0, series.values[index] ?? 0), 0),
  );
  const values = options.stacked || diverging ? totals : aboveSeries.flatMap((series) => series.values);
  const reference = options.referenceLine?.value;
  const max = Math.max(1, extent(values).max, ...values, reference ?? 0);
  const minBelow = diverging ? Math.max(0, ...belowTotals) : 0;
  const ticks = diverging
    ? [-1, -0.5, 0, 0.5, 1].map((fraction) => (fraction < 0 ? minBelow * fraction : max * fraction))
    : [0, 0.25, 0.5, 0.75, 1].map((fraction) => max * fraction);
  const longestTick = Math.max(...ticks.map((tick) => format(Math.abs(tick)).length));
  const padding = {
    top: 12,
    right: 8,
    bottom: 28,
    left: Math.max(44, Math.ceil(longestTick * 6.5) + 12),
  };
  const plotWidth = WIDTH - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const range = max + minBelow;
  const yAt = (value: number) =>
    diverging
      ? padding.top + ((max - value) / range) * plotHeight
      : padding.top + plotHeight - (Math.max(0, value) / max) * plotHeight;
  const groupWidth = count === 0 ? plotWidth : plotWidth / count;
  const barGap = 4;
  const groupedCount = diverging ? 1 : seriesCount;
  const barWidth =
    options.stacked || diverging
      ? Math.max(2, groupWidth * 0.6)
      : Math.max(2, (groupWidth * 0.7 - barGap * (seriesCount - 1)) / seriesCount);
  const labelStep = Math.max(1, Math.ceil(count / 8));
  const stackedMode = options.stacked || diverging;

  const drawSeries = (
    seriesList: ReadonlyArray<BarSeries>,
    index: number,
    groupStart: number,
    direction: 1 | -1,
  ) => {
    let stackedOffset = 0;
    return seriesList.map((series, seriesIndex) => {
      const value = Math.max(0, series.values[index] ?? 0);
      const color = series.color ?? paletteColor(seriesIndex + 1);
      const edgeA = yAt(direction * stackedOffset);
      const edgeB = yAt(direction * (stackedMode ? stackedOffset + value : value));
      if (stackedMode) stackedOffset += value;
      const groupContentWidth = stackedMode ? barWidth : barWidth * groupedCount + barGap * (groupedCount - 1);
      const x = stackedMode
        ? groupStart + (groupWidth - groupContentWidth) / 2
        : groupStart + (groupWidth - groupContentWidth) / 2 + seriesIndex * (barWidth + barGap);
      const top = Math.min(edgeA, edgeB);
      const barHeight = Math.max(0, Math.abs(edgeB - edgeA));
      const dimmed = options.selectedIndex !== undefined && options.selectedIndex !== index;
      const valueLabel =
        options.showValues && value > 0 && !stackedMode
          ? h.svgText
              .attrs({
                x: String(round(x + barWidth / 2)),
                y: String(round(barHeight > 22 ? top + 15 : top - 4)),
                "text-anchor": "middle",
                fill: barHeight > 22 ? "var(--background)" : "var(--muted-foreground)",
                "font-size": "10",
                ...chartFigureAttrs,
                "font-weight": "600",
              })
              .children(format(value))
          : options.showValues && value > 0 && stackedMode && seriesIndex === seriesList.length - 1
            ? h.svgText
                .attrs({
                  x: String(round(x + barWidth / 2)),
                  y: String(round(yAt(direction * stackedOffset) + (direction === 1 ? 15 : -5))),
                  "text-anchor": "middle",
                  fill: "var(--background)",
                  "font-size": "10",
                  ...chartFigureAttrs,
                  "font-weight": "600",
                })
                .children(format(stackedOffset))
            : null;
      return h.g.key(`${series.key}-${direction}`).children(
        h.rect.attrs({
          x: String(round(x)),
          y: String(round(barHeight === 0 ? edgeA : top)),
          width: String(round(barWidth)),
          height: String(round(barHeight)),
          rx: String(Math.min(4, barWidth / 2, barHeight / 2)),
          fill: color,
          opacity: dimmed ? "0.45" : "1",
        }),
        valueLabel,
      );
    });
  };

  return h.div
    .attrs({ class: chartContainerClass, role: options.onBarClick ? "group" : "img", "aria-label": options.label ?? "Bar chart" })
    .children(
      h.svg
        .attrs({ viewBox: `0 0 ${WIDTH} ${height}`, class: "h-auto w-full overflow-visible" })
        .children(
          ...ticks.map((tick, index) =>
            h.g.key(`tick-${index}`).children(
              h.line.attrs({
                x1: String(padding.left),
                x2: String(WIDTH - padding.right),
                y1: String(round(yAt(tick))),
                y2: String(round(yAt(tick))),
                stroke: tick === 0 && diverging ? "var(--muted-foreground)" : "var(--border)",
                "stroke-dasharray": tick === 0 && diverging ? undefined : "3 3",
              }),
              h.svgText
                .attrs({
                  x: String(padding.left - 8),
                  y: String(round(yAt(tick)) + 4),
                  "text-anchor": "end",
                  fill: "var(--muted-foreground)",
                  "font-size": "11",
                  ...chartFigureAttrs,
                })
                .children(format(Math.abs(tick))),
            ),
          ),
          ...options.labels.map((label, index) => {
            const groupStart = padding.left + index * groupWidth;
            return h.g.key(`group-${index}`).children(
              ...drawSeries(aboveSeries, index, groupStart, 1),
              ...drawSeries(belowSeries, index, groupStart, -1),
              index % labelStep === 0 && label
                ? h.svgText
                    .attrs({
                      x: String(round(groupStart + groupWidth / 2)),
                      y: String(height - 8),
                      "text-anchor": "middle",
                      fill: "var(--muted-foreground)",
                      "font-size": "11",
                      ...chartFigureAttrs,
                    })
                    .children(label)
                : null,
            );
          }),
          reference !== undefined && reference > 0
            ? h.g.key("reference").children(
                h.line.attrs({
                  x1: String(padding.left),
                  x2: String(WIDTH - padding.right),
                  y1: String(round(yAt(reference))),
                  y2: String(round(yAt(reference))),
                  stroke: "var(--foreground)",
                  "stroke-width": "1.5",
                  "stroke-dasharray": "6 4",
                  opacity: "0.6",
                }),
                h.svgText
                  .attrs({
                    x: String(WIDTH - padding.right),
                    y: String(round(yAt(reference)) - 4),
                    "text-anchor": "end",
                    fill: "var(--foreground)",
                    "font-size": "10",
                    ...chartFigureAttrs,
                  })
                  .children(options.referenceLine?.label ?? `Average ${format(reference)}`),
              )
            : null,
        ),
      ...options.labels.map((label, index) => {
        const target = h.div
          .key(`hover-${index}`)
          .attrs({
            class: `group/point absolute top-0 bottom-7 outline-none ${options.onBarClick ? "cursor-pointer rounded-sm focus-visible:ring-2 focus-visible:ring-ring/60" : ""}`,
            style: `left: ${round(((padding.left + index * groupWidth) / WIDTH) * 100)}%; width: ${round((groupWidth / WIDTH) * 100)}%`,
            tabindex: "0",
            role: options.onBarClick ? "button" : undefined,
            "aria-label": options.onBarClick
              ? `${label || `Bar ${index + 1}`}: ${options.series.map((series) => `${series.label} ${format(series.values[index] ?? 0)}`).join(", ")}`
              : undefined,
          })
          .children(
            ChartTooltip(h, {
              title: label || `Bar ${index + 1}`,
              rows: options.series.map((series, seriesIndex) => ({
                label: series.label,
                value: format(series.values[index] ?? 0),
                color: series.color ?? paletteColor(seriesIndex + 1),
              })),
              style: `left: 50%; top: ${round((yAt(options.stacked || diverging ? (totals[index] ?? 0) : Math.max(...options.series.map((series) => series.values[index] ?? 0))) / height) * 100)}%`,
            }),
          );
        if (!options.onBarClick) return target;
        const message = options.onBarClick(index);
        return target.on("click", message);
      }),
    );
};
