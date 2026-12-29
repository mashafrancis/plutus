import { max, min } from "d3-array";
import { scaleBand, scaleLinear, scalePoint, scaleTime } from "d3-scale";
import {
  arc,
  area,
  curveLinear,
  curveMonotoneX,
  curveNatural,
  line,
  pie,
  type CurveFactory,
} from "d3-shape";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export const finite = (value: number): number => (Number.isFinite(value) ? value : 0);

export const round = (value: number): number => Math.round(finite(value) * 100) / 100;

export const chartPalette = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
] as const;

export const paletteColor = (index: number): string =>
  chartPalette[((index % chartPalette.length) + chartPalette.length) % chartPalette.length] ??
  "var(--chart-1)";

export const extent = (
  values: ReadonlyArray<number>,
): { readonly min: number; readonly max: number } => {
  const lo = min(values, (value) => finite(value));
  const hi = max(values, (value) => finite(value));
  if (lo === undefined || hi === undefined) return { min: 0, max: 1 };
  if (lo === hi) return { min: lo - 1, max: hi + 1 };
  return { min: lo, max: hi };
};

/** Bklit time-series y-domain: zero-anchored while every value is >= 0. */
export const resolveTimeSeriesYDomain = (
  values: ReadonlyArray<number>,
): readonly [number, number] => {
  if (values.length === 0) return [0, 100];
  const lo = min(values, finite) ?? 0;
  const hi = max(values, finite) ?? 0;
  if (lo >= 0) return [0, hi <= 0 ? 100 : hi * 1.1];
  const padding = (hi - lo) * 0.05 || 1;
  return [lo - padding, hi + padding];
};

export const resolveBarYDomain = (values: ReadonlyArray<number>): readonly [number, number] => {
  const hi = max(values, (value) => Math.max(0, finite(value))) ?? 0;
  const lo = min(values, (value) => Math.min(0, finite(value))) ?? 0;
  if (lo < 0) return [lo * 1.1, Math.max(hi * 1.1, 1)];
  return [0, hi <= 0 ? 100 : hi * 1.1];
};

export const linearScale = (domain: readonly [number, number], range: readonly [number, number]) =>
  scaleLinear()
    .domain([...domain])
    .range([...range]);

export const timeScale = (domain: readonly [Date, Date], range: readonly [number, number]) =>
  scaleTime()
    .domain([...domain])
    .range([...range]);

export const pointScale = (domain: ReadonlyArray<string>, range: readonly [number, number]) =>
  scalePoint<string>()
    .domain([...domain])
    .range([...range])
    .padding(0.5);

export const bandScale = (
  domain: ReadonlyArray<string>,
  range: readonly [number, number],
  padding = 0.2,
) =>
  scaleBand<string>()
    .domain([...domain])
    .range([...range])
    .padding(padding);

export const yTicks = (scale: ReturnType<typeof linearScale>, count = 5): number[] =>
  scale.ticks(count);

export const curveFor = (name: "monotone" | "natural" | "linear"): CurveFactory => {
  if (name === "natural") return curveNatural;
  if (name === "linear") return curveLinear;
  return curveMonotoneX;
};

/** Evenly spaced x when labels repeat or dates are missing. */
export const indexX = (index: number, count: number, innerWidth: number): number => {
  if (count <= 1) return innerWidth / 2;
  return (index / (count - 1)) * innerWidth;
};

export const linePath = (
  points: ReadonlyArray<Point>,
  curve: CurveFactory = curveMonotoneX,
): string => {
  if (points.length === 0) return "";
  return (
    line<Point>()
      .x((point) => point.x)
      .y((point) => point.y)
      .curve(curve)(points as Point[]) ?? ""
  );
};

export const areaPath = (
  points: ReadonlyArray<Point>,
  baseline: number,
  curve: CurveFactory = curveMonotoneX,
): string => {
  if (points.length === 0) return "";
  return (
    area<Point>()
      .x((point) => point.x)
      .y0(baseline)
      .y1((point) => point.y)
      .curve(curve)(points as Point[]) ?? ""
  );
};

/** Kept for any leftover callers; d3 curveMonotoneX is the source of truth. */
export const monotonePath = (points: ReadonlyArray<Point>): string =>
  linePath(points, curveMonotoneX);

export interface PieArc {
  readonly index: number;
  readonly startAngle: number;
  readonly endAngle: number;
  readonly padAngle: number;
  readonly value: number;
}

export const pieArcs = (
  values: ReadonlyArray<number>,
  startAngle = -Math.PI / 2,
  endAngle = (3 * Math.PI) / 2,
  padAngle = 0,
): PieArc[] =>
  pie<number>()
    .value((value) => value)
    .startAngle(startAngle)
    .endAngle(endAngle)
    .padAngle(padAngle)
    .sort(null)(values as number[])
    .map((slice, index) => ({
      index,
      startAngle: slice.startAngle,
      endAngle: slice.endAngle,
      padAngle: slice.padAngle,
      value: slice.value,
    }));

export const arcPath = (
  innerRadius: number,
  outerRadius: number,
  startAngle: number,
  endAngle: number,
  cornerRadius = 0,
  padAngle = 0,
): string =>
  arc()
    .innerRadius(innerRadius)
    .outerRadius(outerRadius)
    .startAngle(startAngle)
    .endAngle(endAngle)
    .cornerRadius(cornerRadius)
    .padAngle(padAngle)({
    innerRadius,
    outerRadius,
    startAngle,
    endAngle,
  }) ?? "";

export const polar = (cx: number, cy: number, radius: number, angle: number): Point => ({
  x: cx + radius * Math.cos(angle),
  y: cy + radius * Math.sin(angle),
});

export const formatLargeNumber = (value: number): string => {
  if (Math.abs(value) >= 1000) return `${Number((value / 1000).toFixed(1))}k`;
  return String(value);
};

export const parseChartDate = (value: unknown): Date | null => {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  if (typeof value === "string" && value.length > 0) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  }
  return null;
};

export const shortDateLabel = (value: unknown): string => {
  const date = parseChartDate(value);
  if (!date) return String(value ?? "");
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
