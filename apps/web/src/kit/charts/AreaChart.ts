import type { Html } from "effect/ui/html";
import { ChartTooltip, chartFigureAttrs, chartContainerClass } from "./ChartTooltip";
import { extent, monotonePath, paletteColor, round, type Point } from "./geometry";

export interface AreaSeries {
  readonly key: string;
  readonly label: string;
  readonly color?: string;
  readonly values: ReadonlyArray<number>;
  /** Draws the series as a dashed line without a fill, for comparison with an earlier period. */
  readonly dashed?: boolean;
}

export interface AreaChartOptions {
  readonly id: string;
  readonly labels: ReadonlyArray<string>;
  readonly series: ReadonlyArray<AreaSeries>;
  readonly height?: number;
  readonly formatValue?: (value: number) => string;
  readonly label?: string;
}

const WIDTH = 600;

export const AreaChart = <M>(h: Html.H<M>, options: AreaChartOptions) => {
  const height = options.height ?? 240;
  const format = options.formatValue ?? ((value: number) => String(value));
  const allValues = options.series.flatMap((series) => series.values);
  const range = extent([0, ...allValues]);
  const min = Math.min(0, range.min);
  const max = range.max <= min ? min + 1 : range.max;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => min + (max - min) * fraction);
  const longestTick = Math.max(...ticks.map((tick) => format(tick).length));
  const padding = {
    top: 12,
    right: 8,
    bottom: 28,
    left: Math.max(44, Math.ceil(longestTick * 6.5) + 12),
  };
  const plotWidth = WIDTH - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const count = Math.max(
    options.labels.length,
    ...options.series.map((series) => series.values.length),
    0,
  );
  const xAt = (index: number) =>
    padding.left + (count <= 1 ? plotWidth / 2 : (index / (count - 1)) * plotWidth);
  const yAt = (value: number) =>
    padding.top + plotHeight - ((value - min) / (max - min)) * plotHeight;
  const baseline = yAt(Math.max(min, 0));

  const labelStep = Math.max(1, Math.ceil(count / 6));
  const gradientId = (key: string) => `${options.id}-${key}-fill`;

  return h.div
    .attrs({ class: chartContainerClass, role: "img", "aria-label": options.label ?? "Area chart" })
    .children(
      h.svg
        .attrs({
          viewBox: `0 0 ${WIDTH} ${height}`,
          class: "h-auto w-full overflow-visible",
          preserveAspectRatio: "none",
        })
        .children(
          h.defs.children(
            options.series.map((series, index) => {
              const color = series.color ?? paletteColor(index + 1);
              return h.linearGradient
                .key(series.key)
                .attrs({ id: gradientId(series.key), x1: "0", y1: "0", x2: "0", y2: "1" })
                .children(
                  h.stop.attrs({ offset: "0%", "stop-color": color, "stop-opacity": "0.4" }),
                  h.stop.attrs({ offset: "100%", "stop-color": color, "stop-opacity": "0" }),
                );
            }),
          ),
          ...ticks.map((tick, index) =>
            h.g.key(`tick-${index}`).children(
              h.line.attrs({
                x1: String(padding.left),
                x2: String(WIDTH - padding.right),
                y1: String(round(yAt(tick))),
                y2: String(round(yAt(tick))),
                stroke: "var(--border)",
                "stroke-dasharray": "3 3",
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
                .children(format(tick)),
            ),
          ),
          ...options.labels.map((label, index) =>
            index % labelStep === 0
              ? h.svgText
                  .key(`label-${index}`)
                  .attrs({
                    x: String(round(xAt(index))),
                    y: String(height - 8),
                    "text-anchor": "middle",
                    fill: "var(--muted-foreground)",
                    "font-size": "11",
                    ...chartFigureAttrs,
                  })
                  .children(label)
              : null,
          ),
          ...options.series.map((series, seriesIndex) => {
            const color = series.color ?? paletteColor(seriesIndex + 1);
            const points: Point[] = series.values.map((value, index) => ({
              x: xAt(index),
              y: yAt(value),
            }));
            const line = monotonePath(points);
            const start = points[0];
            const end = points[points.length - 1];
            if (!start || !end) return null;
            const area =
              points.length === 1
                ? ""
                : `${line} L${round(end.x)},${round(baseline)} L${round(start.x)},${round(baseline)} Z`;
            return h.g.key(series.key).children(
              area && !series.dashed
                ? h.path.attrs({ d: area, fill: `url(#${gradientId(series.key)})`, stroke: "none" })
                : null,
              points.length === 1
                ? h.circle.attrs({
                    cx: String(round(start.x)),
                    cy: String(round(start.y)),
                    r: "3",
                    fill: color,
                  })
                : h.path.attrs({
                    d: line,
                    fill: "none",
                    stroke: color,
                    "stroke-width": series.dashed ? "1.5" : "2",
                    "stroke-dasharray": series.dashed ? "5 4" : undefined,
                    opacity: series.dashed ? "0.6" : "1",
                    "stroke-linecap": "round",
                    "stroke-linejoin": "round",
                    "vector-effect": "non-scaling-stroke",
                  }),
            );
          }),
        ),
      ...Array.from({ length: count }, (_, index) => {
        const left = (xAt(index) / WIDTH) * 100;
        const width = count <= 1 ? 100 : 100 / count;
        return h.div
          .key(`hover-${index}`)
          .attrs({
            class: "group/point absolute top-0 bottom-7 outline-none",
            style: `left: ${round(left - width / 2)}%; width: ${round(width)}%`,
            tabindex: "0",
          })
          .children(
            h.div.attrs({
              class:
                "pointer-events-none absolute inset-y-0 left-1/2 hidden w-px bg-border group-hover/point:block group-focus-within/point:block",
            }),
            ChartTooltip(h, {
              title: options.labels[index] ?? "",
              rows: options.series.map((series, seriesIndex) => ({
                label: series.label,
                value: format(series.values[index] ?? 0),
                color: series.color ?? paletteColor(seriesIndex + 1),
              })),
              style: `left: 50%; top: ${round((yAt(Math.max(...options.series.map((series) => series.values[index] ?? 0))) / height) * 100)}%`,
            }),
          );
      }),
    );
};
