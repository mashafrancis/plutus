import type { Html } from "effect/ui/html";
import { ChartTooltip, chartContainerClass } from "./ChartTooltip";
import { PieHoverMount } from "./chart-size";
import { paletteColor, pieArcs, arcPath, round } from "./geometry";

export interface PieDatum {
  readonly label: string;
  readonly value: number;
  readonly color?: string;
  readonly fill?: string;
}

export interface PieSliceOptions {
  readonly index: number;
  readonly color?: string;
  readonly hoverEffect?: "translate" | "grow" | "none";
  readonly hoverOffset?: number;
}

export interface PieSliceChild extends PieSliceOptions {
  readonly _tag: "PieSlice";
}

export const PieSlice = (options: PieSliceOptions): PieSliceChild => ({
  _tag: "PieSlice",
  hoverEffect: options.hoverEffect ?? "translate",
  hoverOffset: options.hoverOffset,
  index: options.index,
  color: options.color,
});

export interface PieCenterOptions {
  readonly defaultLabel?: string;
  readonly formatValue?: (value: number) => string;
  readonly prefix?: string;
  readonly suffix?: string;
  readonly value?: string;
  readonly label?: string;
}

export interface PieCenterChild extends PieCenterOptions {
  readonly _tag: "PieCenter";
}

export const PieCenter = (options: PieCenterOptions = {}): PieCenterChild => ({
  _tag: "PieCenter",
  defaultLabel: options.defaultLabel ?? "Total",
  formatValue: options.formatValue,
  prefix: options.prefix,
  suffix: options.suffix,
  value: options.value,
  label: options.label,
});

export type PieChartChild = PieSliceChild | PieCenterChild;

export interface PieChartOptions {
  readonly data: ReadonlyArray<PieDatum>;
  readonly size?: number;
  readonly innerRadius?: number;
  readonly padAngle?: number;
  readonly cornerRadius?: number;
  readonly startAngle?: number;
  readonly endAngle?: number;
  readonly hoverOffset?: number;
  readonly children?: ReadonlyArray<PieChartChild>;
  readonly label?: string;
  readonly formatValue?: (value: number) => string;
}

export const PieChart = <M>(h: Html.H<M>, options: PieChartOptions) => {
  const size = options.size ?? 200;
  const hoverOffset = options.hoverOffset ?? 10;
  const innerRadius = options.innerRadius ?? 0;
  const padAngle = options.padAngle ?? 0;
  const cornerRadius = options.cornerRadius ?? 0;
  const startAngle = options.startAngle ?? -Math.PI / 2;
  const endAngle = options.endAngle ?? (3 * Math.PI) / 2;
  const data = options.data;
  const total = data.reduce(
    (sum, item) => sum + (Number.isFinite(item.value) && item.value > 0 ? item.value : 0),
    0,
  );
  const center = size / 2;
  const outerRadius = Math.max(0, center - hoverOffset);
  const children = options.children ?? data.map((_, index) => PieSlice({ index }));
  const slices = children.filter((child): child is PieSliceChild => child._tag === "PieSlice");
  const pieCenter = children.find((child): child is PieCenterChild => child._tag === "PieCenter");
  const arcs = pieArcs(
    data.map((item) => (Number.isFinite(item.value) && item.value > 0 ? item.value : 0)),
    startAngle,
    endAngle,
    padAngle,
  );
  const format =
    options.formatValue ?? pieCenter?.formatValue ?? ((value: number) => String(value));

  return h.div
    .attrs({
      class: `${chartContainerClass} chart-pie mx-auto`,
      style: `width: ${size}px; height: ${size}px`,
      role: "img",
      "aria-label": options.label ?? "Pie chart",
    })
    .onMount(PieHoverMount())
    .children(
      h.svg
        .attrs({
          viewBox: `0 0 ${size} ${size}`,
          width: String(size),
          height: String(size),
          class: "overflow-visible",
        })
        .children(
          h.g.attrs({ transform: `translate(${center} ${center})` }).children(
            data.every((item) => !Number.isFinite(item.value) || item.value <= 0)
              ? h.circle.attrs({
                  cx: "0",
                  cy: "0",
                  r: String((outerRadius + innerRadius) / 2),
                  fill: "none",
                  stroke: "var(--muted)",
                  "stroke-width": String(Math.max(outerRadius - innerRadius, 1)),
                })
              : slices.map((slice) => {
                  const item = data[slice.index];
                  const arc = arcs[slice.index];
                  if (!item || !arc || item.value <= 0) return null;
                  const color = slice.color ?? item.color ?? paletteColor(slice.index);
                  const mid = (arc.startAngle + arc.endAngle) / 2;
                  const offset = slice.hoverOffset ?? hoverOffset;
                  const dx = slice.hoverEffect === "none" ? 0 : Math.sin(mid) * offset;
                  const dy = slice.hoverEffect === "none" ? 0 : -Math.cos(mid) * offset;
                  const share = total === 0 ? 0 : (item.value / total) * 100;
                  return h.g
                    .key(String(slice.index))
                    .attrs({
                      class: "group/point outline-none",
                      tabindex: "0",
                      role: "img",
                      "aria-label": `${item.label}, ${format(item.value)}, ${share.toFixed(1)}%`,
                      "data-pie-slice": String(slice.index),
                    })
                    .children(
                      h.path.attrs({
                        class: "chart-slice",
                        d: arcPath(
                          innerRadius,
                          outerRadius,
                          arc.startAngle,
                          arc.endAngle,
                          cornerRadius,
                          arc.padAngle,
                        ),
                        fill: item.fill ?? color,
                        style: `--slice-dx: ${round(dx)}px; --slice-dy: ${round(dy)}px`,
                      }),
                    );
                }),
          ),
        ),
      pieCenter
        ? h.div
            .attrs({
              class:
                "pointer-events-none absolute inset-0 flex flex-col items-center justify-center",
            })
            .children(
              h.div
                .class("text-kpi")
                .children(
                  pieCenter.value ??
                    `${pieCenter.prefix ?? ""}${(pieCenter.formatValue ?? format)(total)}${pieCenter.suffix ?? ""}`,
                ),
              h.div
                .class("text-xs text-muted-foreground")
                .children(pieCenter.label ?? pieCenter.defaultLabel ?? "Total"),
            )
        : null,
      ...slices.map((slice) => {
        const item = data[slice.index];
        if (!item || item.value <= 0) return null;
        const color = slice.color ?? item.color ?? paletteColor(slice.index);
        return ChartTooltip(h, {
          title: item.label,
          className: "hidden",
          rows: [
            { label: "Amount", value: format(item.value), color },
            {
              label: "Share",
              value: `${total === 0 ? 0 : ((item.value / total) * 100).toFixed(1)}%`,
            },
          ],
          style: "left: 50%; top: 8px",
        }).attrs({ "data-pie-tip": String(slice.index) });
      }),
    );
};
