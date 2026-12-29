import type { Html } from "effect/ui/html";
import { ChartTooltip, chartContainerClass } from "./ChartTooltip";
import { arcPath, paletteColor } from "./geometry";

export interface RingDatum {
  readonly label: string;
  readonly value: number;
  readonly maxValue: number;
  readonly color?: string;
}

export interface RingOptions {
  readonly index: number;
  readonly color?: string;
  readonly lineCap?: "round" | "butt";
}

export interface RingChild extends RingOptions {
  readonly _tag: "Ring";
}

export const Ring = (options: RingOptions): RingChild => ({
  _tag: "Ring",
  lineCap: options.lineCap ?? "round",
  index: options.index,
  color: options.color,
});

export interface RingCenterOptions {
  readonly defaultLabel?: string;
  readonly formatValue?: (value: number) => string;
  readonly value?: string;
  readonly label?: string;
  readonly suffix?: string;
}

export interface RingCenterChild extends RingCenterOptions {
  readonly _tag: "RingCenter";
}

export const RingCenter = (options: RingCenterOptions = {}): RingCenterChild => ({
  _tag: "RingCenter",
  defaultLabel: options.defaultLabel ?? "Total",
  formatValue: options.formatValue,
  value: options.value,
  label: options.label,
  suffix: options.suffix,
});

export type RingChartChild = RingChild | RingCenterChild;

export interface RingChartOptions {
  readonly data?: ReadonlyArray<RingDatum>;
  readonly size?: number;
  readonly strokeWidth?: number;
  readonly ringGap?: number;
  readonly baseInnerRadius?: number;
  readonly padding?: number;
  readonly startAngle?: number;
  readonly endAngle?: number;
  readonly children?: ReadonlyArray<RingChartChild>;
  readonly label?: string;
  readonly formatValue?: (value: number) => string;
  readonly arc?: number;
}

export const RingChart = <M>(h: Html.H<M>, options: RingChartOptions) => {
  const data = options.data ?? [];
  const size = options.size ?? 200;
  const strokeWidthProp = options.strokeWidth ?? 12;
  const ringGapProp = options.ringGap ?? 6;
  const baseInnerRadiusProp = options.baseInnerRadius ?? 60;
  const padding = options.padding ?? 8;
  const arc = options.arc;
  const startAngle =
    options.startAngle ?? (arc !== undefined && arc < 1 ? Math.PI * 0.75 : -Math.PI / 2);
  const endAngle =
    options.endAngle ??
    (arc !== undefined && arc < 1 ? startAngle + Math.PI * 2 * arc : (3 * Math.PI) / 2);
  const children = options.children ?? [
    ...data.map((_, index) => Ring({ index })),
    RingCenter({
      defaultLabel: "Total",
      formatValue: options.formatValue,
    }),
  ];
  const rings = children.filter((child): child is RingChild => child._tag === "Ring");
  const center = children.find((child): child is RingCenterChild => child._tag === "RingCenter");
  const chartCenter = size / 2;
  const ringCount = Math.max(data.length, 1);
  const availableRadius = chartCenter - padding;
  const designOuterRadius =
    baseInnerRadiusProp + (ringCount - 1) * (strokeWidthProp + ringGapProp) + strokeWidthProp;
  const scale = Math.min(1, availableRadius / Math.max(designOuterRadius, 1));
  const strokeWidth = strokeWidthProp * scale;
  const ringGap = ringGapProp * scale;
  const baseInnerRadius = baseInnerRadiusProp * scale;
  const format =
    options.formatValue ??
    center?.formatValue ??
    ((value: number) => `${Math.round(value)}%`);
  const total = data.reduce((sum, item) => sum + item.value, 0);

  return h.div
    .attrs({
      class: `${chartContainerClass} chart-ring group/point mx-auto outline-none`,
      style: `width: ${size}px; height: ${size}px`,
      role: "img",
      "aria-label": options.label ?? "Ring chart",
      tabindex: "0",
    })
    .children(
      h.svg
        .attrs({
          viewBox: `0 0 ${size} ${size}`,
          width: String(size),
          height: String(size),
        })
        .children(
          h.g.attrs({ transform: `translate(${chartCenter} ${chartCenter})` }).children(
            ...rings.flatMap((ring) => {
              const item = data[ring.index];
              if (!item) return [];
              const innerRadius = baseInnerRadius + ring.index * (strokeWidth + ringGap);
              const outerRadius = innerRadius + strokeWidth;
              const ratio =
                item.maxValue > 0 ? Math.max(0, Math.min(1, item.value / item.maxValue)) : 0;
              const sweepEnd = startAngle + (endAngle - startAngle) * ratio;
              const color = ring.color ?? item.color ?? paletteColor(ring.index);
              const cap = ring.lineCap === "butt" ? 0 : Math.min(strokeWidth / 2, 6);
              return [
                h.path.key(`${ring.index}-track`).attrs({
                  d: arcPath(innerRadius, outerRadius, startAngle, endAngle, cap),
                  fill: "var(--border)",
                }),
                ratio > 0
                  ? h.path.key(`${ring.index}-value`).attrs({
                      class: "chart-ring-progress",
                      d: arcPath(
                        innerRadius,
                        outerRadius,
                        startAngle,
                        Math.max(startAngle + 0.01, sweepEnd),
                        cap,
                      ),
                      fill: color,
                    })
                  : null,
              ];
            }),
          ),
        ),
      center
        ? h.div
            .attrs({
              class:
                "pointer-events-none absolute inset-0 flex flex-col items-center justify-center",
            })
            .children(
              h.div
                .class("text-kpi")
                .children(center.value ?? `${format(total)}${center.suffix ?? ""}`),
              h.div
                .class("text-xs text-muted-foreground")
                .children(center.label ?? center.defaultLabel ?? "Total"),
            )
        : null,
      ChartTooltip(h, {
        rows: data.map((item, index) => ({
          label: item.label,
          value: format(item.maxValue > 0 ? (item.value / item.maxValue) * 100 : 0),
          color: item.color ?? paletteColor(index),
        })),
        style: "left: 50%; top: 20%",
      }),
    );
};
