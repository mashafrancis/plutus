export const chartCssVars = {
  background: "var(--chart-background)",
  foreground: "var(--chart-foreground)",
  foregroundMuted: "var(--chart-foreground-muted)",
  label: "var(--chart-label)",
  linePrimary: "var(--chart-line-primary)",
  lineSecondary: "var(--chart-line-secondary)",
  crosshair: "var(--chart-crosshair)",
  grid: "var(--chart-grid)",
  indicatorColor: "var(--chart-indicator-color)",
  tooltipBackground: "var(--chart-tooltip-background)",
  tooltipForeground: "var(--chart-tooltip-foreground)",
  tooltipMuted: "var(--chart-tooltip-muted)",
} as const;

export const DEFAULT_MARGIN = { top: 40, right: 40, bottom: 40, left: 40 } as const;
export const DEFAULT_ANIMATION_DURATION_MS = 1100;
export const DEFAULT_ANIMATION_EASING = "cubic-bezier(0.85, 0, 0.15, 1)";
export const DEFAULT_ASPECT_RATIO = "2 / 1";

export interface Margin {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}

export const resolveMargin = (margin?: Partial<Margin>): Margin => ({
  top: margin?.top ?? DEFAULT_MARGIN.top,
  right: margin?.right ?? DEFAULT_MARGIN.right,
  bottom: margin?.bottom ?? DEFAULT_MARGIN.bottom,
  left: margin?.left ?? DEFAULT_MARGIN.left,
});

export type ChartDatum = Record<string, unknown>;

export const readNumber = (row: ChartDatum, key: string): number => {
  const value = row[key];
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
};

export const readLabel = (row: ChartDatum, key: string): string => {
  const value = row[key];
  if (value instanceof Date) return value.toISOString();
  return value == null ? "" : String(value);
};

export const chartFigureClass = "font-mono tabular-nums";
export const chartLabelClass = "text-xs text-chart-label";
