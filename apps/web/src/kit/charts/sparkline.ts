import type { Html } from "effect/ui/html";
import { chartCssVars } from "./chart-context";
import { areaPath, curveFor, extent, linePath, linearScale, round, type Point } from "./geometry";

export interface SparklineOptions {
  readonly id?: string;
  readonly data: ReadonlyArray<Record<string, unknown>>;
  readonly dataKey: string;
  readonly width?: number;
  readonly height?: number;
  readonly color?: string;
  readonly padding?: number;
  readonly strokeWidth?: number;
  readonly curve?: "monotone" | "natural";
  readonly fill?: "gradient" | "solid";
  readonly fillOpacity?: number;
  readonly label?: string;
}

const layout = (options: SparklineOptions, includeZero: boolean) => {
  const width = options.width ?? 120;
  const height = options.height ?? 32;
  const padding = options.padding ?? 2;
  const values = options.data.map((row) => {
    const value = row[options.dataKey];
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
  });
  const range = extent(values);
  const min = includeZero ? Math.min(0, range.min) : range.min;
  const max = includeZero ? Math.max(0, range.max) : range.max;
  const yScale = linearScale([min, max === min ? min + 1 : max], [height - padding, padding]);
  const innerWidth = Math.max(0, width - padding * 2);
  const points: Point[] = values.map((value, index) => ({
    x: values.length <= 1 ? width / 2 : padding + (index / (values.length - 1)) * innerWidth,
    y: yScale(value),
  }));
  return { width, height, padding, values, points, yScale, baseline: yScale(Math.max(min, 0)) };
};

export const LineSparkline = <M>(h: Html.H<M>, options: SparklineOptions) => {
  const { width, height, points } = layout(options, false);
  const color = options.color ?? chartCssVars.linePrimary;
  const curve = curveFor(options.curve ?? "monotone");
  return h.svg
    .attrs({
      viewBox: `0 0 ${width} ${height}`,
      width: String(width),
      height: String(height),
      class: "overflow-visible chart-reveal",
      role: "img",
      "aria-label": options.label ?? "Sparkline",
    })
    .children(
      h.path.attrs({
        d: linePath(points, curve),
        fill: "none",
        stroke: color,
        "stroke-width": String(options.strokeWidth ?? 1.5),
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }),
      points.length === 1
        ? h.circle.attrs({
            cx: String(round(points[0]?.x ?? 0)),
            cy: String(round(points[0]?.y ?? 0)),
            r: "2.5",
            fill: color,
          })
        : null,
    );
};

export const AreaSparkline = <M>(h: Html.H<M>, options: SparklineOptions) => {
  const { width, height, points, baseline } = layout(options, false);
  const color = options.color ?? chartCssVars.linePrimary;
  const curve = curveFor(options.curve ?? "monotone");
  const gradientId = `${options.id ?? options.label ?? options.dataKey}-sparkline`.replace(
    /[^a-zA-Z0-9_-]+/g,
    "-",
  );
  return h.svg
    .attrs({
      viewBox: `0 0 ${width} ${height}`,
      width: String(width),
      height: String(height),
      class: "overflow-visible chart-reveal",
      role: "img",
      "aria-label": options.label ?? "Area sparkline",
    })
    .children(
      h.defs.children(
        h.linearGradient.attrs({ id: gradientId, x1: "0", y1: "0", x2: "0", y2: "1" }).children(
          h.stop.attrs({
            offset: "0%",
            "stop-color": color,
            "stop-opacity": String(options.fillOpacity ?? 0.4),
          }),
          h.stop.attrs({ offset: "100%", "stop-color": color, "stop-opacity": "0" }),
        ),
      ),
      h.path.attrs({
        d: areaPath(points, baseline, curve),
        fill: options.fill === "solid" ? color : `url(#${gradientId})`,
      }),
      h.path.attrs({
        d: linePath(points, curve),
        fill: "none",
        stroke: color,
        "stroke-width": String(options.strokeWidth ?? 1.5),
        "stroke-linecap": "round",
      }),
      points.length === 1
        ? h.circle.attrs({
            cx: String(round(points[0]?.x ?? 0)),
            cy: String(round(points[0]?.y ?? 0)),
            r: "2.5",
            fill: color,
          })
        : null,
    );
};

export const BarSparkline = <M>(h: Html.H<M>, options: SparklineOptions) => {
  const { width, height, padding, values, yScale, baseline } = layout(options, true);
  const color = options.color ?? chartCssVars.linePrimary;
  const band = values.length === 0 ? 0 : (width - padding * 2) / values.length;
  const gap = 2;
  return h.svg
    .attrs({
      viewBox: `0 0 ${width} ${height}`,
      width: String(width),
      height: String(height),
      class: "overflow-visible chart-bars",
      role: "img",
      "aria-label": options.label ?? "Bar sparkline",
    })
    .children(
      values.map((value, index) => {
        const y = yScale(value);
        const top = Math.min(y, baseline);
        return h.rect.key(String(index)).attrs({
          class: "chart-bar",
          x: String(round(padding + index * band + gap / 2)),
          y: String(round(top)),
          width: String(round(Math.max(1, band - gap))),
          height: String(round(Math.max(1, Math.abs(baseline - y)))),
          rx: "2",
          fill: color,
        });
      }),
    );
};
