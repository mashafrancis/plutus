import { Effect, Schema } from "effect";
import { Component, Mount } from "effect/ui";

export interface ChartSize {
  readonly width: number;
  readonly height: number;
}

const sizes = new Map<string, ChartSize>();
const painters = new Map<string, (node: HTMLElement, size: ChartSize) => void>();
const mounts = new Map<string, number>();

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

/** Pie tooltips sit outside the SVG, so slice hover toggles them on the host. */
export const PieHoverMount = Mount.make(
  "PieHover",
  { args: {} },
  (node: HTMLElement) =>
    Effect.callback<Component.Noop>((_resume, signal) => {
      const show = (index: string | null) => {
        node.querySelectorAll("[data-pie-tip]").forEach((tip) => {
          const active = index !== null && (tip as HTMLElement).dataset.pieTip === index;
          tip.classList.toggle("hidden", !active);
          tip.classList.toggle("block", active);
        });
      };
      const indexOf = (event: Event) => {
        const slice = (event.target as Element | null)?.closest("[data-pie-slice]");
        return slice?.getAttribute("data-pie-slice") ?? null;
      };
      const onOver = (event: Event) => show(indexOf(event));
      const onOut = () => show(null);
      node.addEventListener("pointerover", onOver);
      node.addEventListener("pointerleave", onOut);
      node.addEventListener("focusin", onOver);
      node.addEventListener("focusout", onOut);
      signal.addEventListener(
        "abort",
        () => {
          node.removeEventListener("pointerover", onOver);
          node.removeEventListener("pointerleave", onOut);
          node.removeEventListener("focusin", onOver);
          node.removeEventListener("focusout", onOut);
        },
        { once: true },
      );
    }),
);

/** Bklit ParentSize: measure the host and keep the SVG viewBox in CSS pixels. */
export const ChartSizeMount = Mount.make(
  "ChartSize",
  { args: { id: Schema.String } },
  (node: HTMLElement, { id }) =>
    Effect.callback<Component.Noop>((_resume, signal) => {
      const token = (mounts.get(id) ?? 0) + 1;
      mounts.set(id, token);
      const apply = () => {
        const size = readSize(node);
        sizes.set(id, size);
        painters.get(id)?.(node, size);
      };
      apply();
      const observer = new ResizeObserver(() => apply());
      observer.observe(node);
      signal.addEventListener(
        "abort",
        () => {
          observer.disconnect();
          if (mounts.get(id) !== token) return;
          mounts.delete(id);
          sizes.delete(id);
          painters.delete(id);
        },
        { once: true },
      );
    }),
);
