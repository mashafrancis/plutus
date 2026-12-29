import type { Html } from "effect/ui/html";
import { cn } from "../cn";
import { formatPercent } from "../format";

export interface ProgressBarItem {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly max?: number;
  readonly color?: string;
  readonly detail?: string;
}

export interface ProgressBarChartOptions {
  readonly items: ReadonlyArray<ProgressBarItem>;
  readonly className?: string;
}

const defaultColors = [
  "var(--chart-2)",
  "var(--chart-4)",
  "var(--chart-1)",
  "var(--chart-5)",
  "var(--chart-3)",
];

/** Linear gauge track, matching Bklit Gauge `orientation="linear"`. */
export const ProgressBarChart = <M>(h: Html.H<M>, options: ProgressBarChartOptions) =>
  h.div.class(cn("flex flex-col gap-3", options.className)).children(
    options.items.map((item, index) => {
      const max = item.max ?? 100;
      const percent =
        max > 0 && Number.isFinite(item.value)
          ? Math.max(0, Math.min(100, (item.value / max) * 100))
          : 0;
      const color = item.color ?? defaultColors[index % defaultColors.length] ?? "var(--chart-2)";
      return h.div
        .key(item.key)
        .class("flex flex-col gap-1.5")
        .children(
          h.div
            .class("flex items-center justify-between text-sm")
            .children(
              h.span.children(item.label),
              h.span
                .class("font-mono text-muted-foreground tabular-nums")
                .children(item.detail ?? formatPercent(percent)),
            ),
          h.div
            .attrs({
              class: "h-2 w-full overflow-hidden rounded-full bg-chart-grid",
              role: "progressbar",
              "aria-valuemin": "0",
              "aria-valuemax": "100",
              "aria-valuenow": String(Math.round(percent)),
              "aria-label": item.label,
            })
            .children(
              h.div.attrs({
                class: "chart-bar h-full rounded-full",
                style: `width: ${percent}%; background-color: ${color}`,
              }),
            ),
        );
    }),
  );
