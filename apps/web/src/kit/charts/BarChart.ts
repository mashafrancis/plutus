import type { Html } from "effect/ui/html";
import { ChartTooltip, chartContainerClass } from "./ChartTooltip";
import { extent, paletteColor, round } from "./geometry";

export interface BarSeries {
  readonly key: string;
  readonly label: string;
  readonly color?: string;
  readonly values: ReadonlyArray<number>;
}

export interface BarChartOptions {
  readonly labels: ReadonlyArray<string>;
  readonly series: ReadonlyArray<BarSeries>;
  readonly height?: number;
  readonly stacked?: boolean;
  readonly formatValue?: (value: number) => string;
  readonly label?: string;
}

const WIDTH = 600;

export const BarChart = <M>(h: Html.H<M>, options: BarChartOptions) => {
  const height = options.height ?? 240;
  const format = options.formatValue ?? ((value: number) => String(value));
  const count = options.labels.length;
  const seriesCount = Math.max(1, options.series.length);
  const totals = options.labels.map((_, index) =>
    options.series.reduce((sum, series) => sum + Math.max(0, series.values[index] ?? 0), 0),
  );
  const values = options.stacked ? totals : options.series.flatMap((series) => series.values);
  const max = Math.max(1, extent(values).max, ...values);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((fraction) => max * fraction);
  const longestTick = Math.max(...ticks.map((tick) => format(tick).length));
  const padding = {
    top: 12,
    right: 8,
    bottom: 28,
    left: Math.max(44, Math.ceil(longestTick * 6.5) + 12),
  };
  const plotWidth = WIDTH - padding.left - padding.right;
  const plotHeight = height - padding.top - padding.bottom;
  const yAt = (value: number) => padding.top + plotHeight - (Math.max(0, value) / max) * plotHeight;
  const groupWidth = count === 0 ? plotWidth : plotWidth / count;
  const barGap = 4;
  const barWidth = options.stacked
    ? Math.max(2, groupWidth * 0.6)
    : Math.max(2, (groupWidth * 0.7 - barGap * (seriesCount - 1)) / seriesCount);
  const labelStep = Math.max(1, Math.ceil(count / 8));

  return h.div
    .attrs({ class: chartContainerClass, role: "img", "aria-label": options.label ?? "Bar chart" })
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
                })
                .children(format(tick)),
            ),
          ),
          ...options.labels.map((label, index) => {
            const groupStart = padding.left + index * groupWidth;
            let stackedOffset = 0;
            return h.g.key(`group-${index}`).children(
              ...options.series.map((series, seriesIndex) => {
                const value = Math.max(0, series.values[index] ?? 0);
                const color = series.color ?? paletteColor(seriesIndex + 1);
                const top = options.stacked ? yAt(stackedOffset + value) : yAt(value);
                const bottom = options.stacked ? yAt(stackedOffset) : yAt(0);
                if (options.stacked) stackedOffset += value;
                const groupContentWidth = options.stacked
                  ? barWidth
                  : barWidth * seriesCount + barGap * (seriesCount - 1);
                const x = options.stacked
                  ? groupStart + (groupWidth - groupContentWidth) / 2
                  : groupStart +
                    (groupWidth - groupContentWidth) / 2 +
                    seriesIndex * (barWidth + barGap);
                const barHeight = Math.max(0, bottom - top);
                return h.rect.key(series.key).attrs({
                  x: String(round(x)),
                  y: String(round(barHeight === 0 ? bottom : top)),
                  width: String(round(barWidth)),
                  height: String(round(barHeight)),
                  rx: String(Math.min(4, barWidth / 2, barHeight / 2)),
                  fill: color,
                });
              }),
              index % labelStep === 0
                ? h.svgText
                    .attrs({
                      x: String(round(groupStart + groupWidth / 2)),
                      y: String(height - 8),
                      "text-anchor": "middle",
                      fill: "var(--muted-foreground)",
                      "font-size": "11",
                    })
                    .children(label)
                : null,
            );
          }),
        ),
      ...options.labels.map((label, index) =>
        h.div
          .key(`hover-${index}`)
          .attrs({
            class: "group/point absolute top-0 bottom-7 outline-none",
            style: `left: ${round(((padding.left + index * groupWidth) / WIDTH) * 100)}%; width: ${round((groupWidth / WIDTH) * 100)}%`,
            tabindex: "0",
          })
          .children(
            ChartTooltip(h, {
              title: label,
              rows: options.series.map((series, seriesIndex) => ({
                label: series.label,
                value: format(series.values[index] ?? 0),
                color: series.color ?? paletteColor(seriesIndex + 1),
              })),
              style: `left: 50%; top: ${round((yAt(options.stacked ? (totals[index] ?? 0) : Math.max(...options.series.map((series) => series.values[index] ?? 0))) / height) * 100)}%`,
            }),
          ),
      ),
    );
};
