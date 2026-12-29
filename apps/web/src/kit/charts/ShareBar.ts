import type { Html } from "effect/ui/html";
import { cn } from "../cn";
import { paletteColor, round } from "./geometry";

export interface ShareSegment {
  readonly key: string;
  readonly label: string;
  readonly value: number;
  readonly color?: string;
}

export interface ShareBarOptions {
  readonly segments: ReadonlyArray<ShareSegment>;
  readonly className?: string;
  readonly label?: string;
  readonly height?: number;
}

/** One horizontal bar split into segments sized by each item's share of the total. */
export const ShareBar = <M>(h: Html.H<M>, options: ShareBarOptions) => {
  const segments = options.segments.filter(
    (segment) => Number.isFinite(segment.value) && segment.value > 0,
  );
  const total = segments.reduce((sum, segment) => sum + segment.value, 0);
  const height = options.height ?? 10;
  return h.div
    .attrs({
      class: cn(
        "flex w-full gap-0.5 overflow-hidden rounded-full bg-chart-grid",
        options.className,
      ),
      style: `height: ${height}px`,
      role: "img",
      "aria-label":
        options.label ??
        (segments.length === 0
          ? "No data"
          : segments
              .map((segment) => `${segment.label} ${Math.round((segment.value / total) * 100)}%`)
              .join(", ")),
    })
    .children(
      segments.map((segment, index) =>
        h.div.key(segment.key).attrs({
          class: "chart-bar h-full",
          style: `width: ${round((segment.value / Math.max(total, 1)) * 100)}%; background-color: ${segment.color ?? paletteColor(index)}`,
          title: `${segment.label}: ${Math.round((segment.value / Math.max(total, 1)) * 100)}%`,
        }),
      ),
    );
};
