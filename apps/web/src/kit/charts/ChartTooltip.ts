import type { Html } from "effect/ui/html";
import { cn } from "../cn";

export interface TooltipRow {
  readonly label: string;
  readonly value: string | number;
  readonly color?: string;
}

export interface ChartTooltipOptions {
  readonly title?: string;
  readonly rows?: ReadonlyArray<TooltipRow>;
  readonly formatValue?: (value: number) => string;
  readonly showCrosshair?: boolean;
  readonly showDatePill?: boolean;
  readonly className?: string;
  readonly style?: string;
}

export interface ChartTooltipChild extends ChartTooltipOptions {
  readonly _tag: "ChartTooltip";
}

export const ChartTooltip = Object.assign(
  <M>(h: Html.H<M>, options: ChartTooltipOptions) => tooltipView(h, options),
  {
    child: (options: ChartTooltipOptions = {}): ChartTooltipChild => ({
      _tag: "ChartTooltip",
      showCrosshair: options.showCrosshair,
      showDatePill: options.showDatePill ?? true,
      formatValue: options.formatValue,
      rows: options.rows,
      title: options.title,
    }),
  },
);

export const chartFigureAttrs = {
  "font-family": "var(--font-mono)",
  style: "font-variant-numeric: tabular-nums",
} as const;

export const chartContainerClass = "relative w-full";

const tooltipView = <M>(h: Html.H<M>, options: ChartTooltipOptions) =>
  h.div
    .attrs({
      class: cn(
        "pointer-events-none absolute z-10 hidden min-w-40 -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-chart-tooltip-background text-chart-tooltip-foreground text-sm shadow-md group-hover/point:block group-focus-within/point:block",
        options.className,
      ),
      style: options.style,
      role: "tooltip",
    })
    .children(
      options.title
        ? h.div
            .class("border-b px-4 py-2 text-left text-sm font-medium text-chart-tooltip-foreground")
            .children(options.title)
        : null,
      h.div.class("flex flex-col gap-2 px-4 py-3").children(
        (options.rows ?? []).map((row, index) =>
          h.div
            .key(String(index))
            .class("flex items-center justify-between gap-6")
            .children(
              h.div.class("flex min-w-0 items-center gap-2").children(
                row.color
                  ? h.span.attrs({
                      class: "size-2 shrink-0 rounded-full",
                      style: `background-color: ${row.color}`,
                    })
                  : null,
                h.span.class("truncate text-sm text-chart-tooltip-muted").children(row.label),
              ),
              h.span
                .class(
                  "text-right text-sm font-medium font-mono tabular-nums text-chart-tooltip-foreground",
                )
                .children(
                  typeof row.value === "number"
                    ? (options.formatValue ?? String)(row.value)
                    : row.value,
                ),
            ),
        ),
      ),
    );

export const DatePill = <M>(h: Html.H<M>, label: string) =>
  h.div
    .attrs({
      class:
        "pointer-events-none absolute bottom-2 left-1/2 z-10 hidden -translate-x-1/2 rounded-full bg-zinc-900 px-4 py-1 text-xs text-white shadow-md group-hover/point:block group-focus-within/point:block dark:bg-zinc-100 dark:text-zinc-900",
    })
    .children(label);
