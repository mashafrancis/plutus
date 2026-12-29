import { Effect, Schema } from "effect";
import { Component, Mount } from "effect/ui";

export interface ChartSize {
  readonly width: number;
  readonly height: number;
}

const sizes = new Map<string, ChartSize>();
const painters = new Map<string, (node: HTMLElement, size: ChartSize) => void>();

export const cachedChartSize = (id: string, fallback: ChartSize): ChartSize =>
  sizes.get(id) ?? fallback;

export const registerChartPainter = (
  id: string,
  paint: (node: HTMLElement, size: ChartSize) => void,
): void => {
  painters.set(id, paint);
};

const readSize = (node: HTMLElement): ChartSize => ({
  width: Math.max(1, Math.round(node.clientWidth)),
  height: Math.max(1, Math.round(node.clientHeight)),
});

/** Bklit ParentSize: measure the host and keep the SVG viewBox in CSS pixels. */
export const ChartSizeMount = Mount.make(
  "ChartSize",
  { args: { id: Schema.String } },
  (node: HTMLElement, { id }) =>
    Effect.callback<Component.Noop>((_resume, signal) => {
      const apply = () => {
        const size = readSize(node);
        sizes.set(id, size);
        painters.get(id)?.(node, size);
      };
      apply();
      const observer = new ResizeObserver(() => apply());
      observer.observe(node);
      signal.addEventListener("abort", () => observer.disconnect(), { once: true });
    }),
);
