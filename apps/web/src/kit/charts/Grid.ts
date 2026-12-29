export interface GridOptions {
  readonly horizontal?: boolean;
  readonly vertical?: boolean;
  readonly numTicksRows?: number;
  readonly numTicksColumns?: number;
  readonly stroke?: string;
  readonly strokeOpacity?: number;
  readonly strokeWidth?: number;
  readonly strokeDasharray?: string;
  readonly highlightRowValues?: ReadonlyArray<number>;
  readonly highlightRowStroke?: string;
  readonly fadeHorizontal?: boolean;
  readonly fadeVertical?: boolean;
  readonly hideHorizontalEdgeLines?: boolean;
  readonly hideVerticalEdgeLines?: boolean;
}

export interface GridChild extends GridOptions {
  readonly _tag: "Grid";
}

export const Grid = (options: GridOptions = {}): GridChild => ({
  _tag: "Grid",
  horizontal: options.horizontal ?? true,
  vertical: options.vertical ?? false,
  numTicksRows: options.numTicksRows ?? 5,
  numTicksColumns: options.numTicksColumns ?? 10,
  stroke: options.stroke ?? "var(--chart-grid)",
  strokeOpacity: options.strokeOpacity ?? 1,
  strokeWidth: options.strokeWidth ?? 1,
  strokeDasharray: options.strokeDasharray ?? "4,4",
  highlightRowValues: options.highlightRowValues,
  highlightRowStroke: options.highlightRowStroke ?? "var(--chart-foreground-muted)",
  fadeHorizontal: options.fadeHorizontal ?? true,
  fadeVertical: options.fadeVertical ?? false,
  hideHorizontalEdgeLines: options.hideHorizontalEdgeLines ?? false,
  hideVerticalEdgeLines: options.hideVerticalEdgeLines ?? false,
});
