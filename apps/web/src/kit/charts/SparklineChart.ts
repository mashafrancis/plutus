import type { Html } from "effect/ui/html";
import { AreaSparkline, BarSparkline, LineSparkline } from "./sparkline";

export interface SparklineChartOptions {
  readonly id: string;
  readonly values: ReadonlyArray<number>;
  readonly labels?: ReadonlyArray<string>;
  readonly color?: string;
  readonly width?: number;
  readonly height?: number;
  readonly variant?: "line" | "bar" | "area";
  readonly formatValue?: (value: number) => string;
  readonly label?: string;
}

/** Thin wrapper over Bklit sparklines. Bklit sparklines have no tooltip. */
export const SparklineChart = <M>(h: Html.H<M>, options: SparklineChartOptions) => {
  const data = options.values.map((value, index) => ({
    value,
    label: options.labels?.[index] ?? String(index),
  }));
  const shared = {
    id: options.id,
    data,
    dataKey: "value",
    width: options.width,
    height: options.height ?? 32,
    color: options.color,
    label: options.label,
  };
  if (options.variant === "bar") return BarSparkline(h, shared);
  if (options.variant === "line") return LineSparkline(h, shared);
  return AreaSparkline(h, shared);
};
