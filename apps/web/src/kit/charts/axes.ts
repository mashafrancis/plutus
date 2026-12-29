export interface XAxisOptions {
  readonly numTicks?: number;
  readonly labels?: ReadonlyArray<string>;
  readonly tickMode?: "domain" | "data";
}

export interface XAxisChild extends XAxisOptions {
  readonly _tag: "XAxis";
}

export const XAxis = (options: XAxisOptions = {}): XAxisChild => ({
  _tag: "XAxis",
  numTicks: options.numTicks ?? 5,
  labels: options.labels,
  tickMode: options.tickMode ?? "data",
});

export interface YAxisOptions {
  readonly numTicks?: number;
  readonly formatLargeNumbers?: boolean;
  readonly formatValue?: (value: number) => string;
  readonly labelGap?: number;
  readonly orientation?: "left" | "right";
}

export interface YAxisChild extends YAxisOptions {
  readonly _tag: "YAxis";
}

export const YAxis = (options: YAxisOptions = {}): YAxisChild => ({
  _tag: "YAxis",
  numTicks: options.numTicks ?? 5,
  formatLargeNumbers: options.formatLargeNumbers ?? true,
  formatValue: options.formatValue,
  labelGap: options.labelGap ?? 8,
  orientation: options.orientation ?? "left",
});

export interface BarXAxisOptions {
  readonly showAllLabels?: boolean;
  readonly maxLabels?: number;
}

export interface BarXAxisChild extends BarXAxisOptions {
  readonly _tag: "BarXAxis";
}

export const BarXAxis = (options: BarXAxisOptions = {}): BarXAxisChild => ({
  _tag: "BarXAxis",
  showAllLabels: options.showAllLabels ?? false,
  maxLabels: options.maxLabels ?? 12,
});

export interface BarYAxisOptions {
  readonly showAllLabels?: boolean;
  readonly maxLabels?: number;
}

export interface BarYAxisChild extends BarYAxisOptions {
  readonly _tag: "BarYAxis";
}

export const BarYAxis = (options: BarYAxisOptions = {}): BarYAxisChild => ({
  _tag: "BarYAxis",
  showAllLabels: options.showAllLabels ?? true,
  maxLabels: options.maxLabels ?? 20,
});

export const pickTickIndexes = (count: number, numTicks: number): number[] => {
  if (count <= 0) return [];
  if (count <= numTicks) return Array.from({ length: count }, (_, index) => index);
  const last = count - 1;
  const indexes = new Set<number>([0, last]);
  for (let tick = 1; tick < numTicks - 1; tick++) {
    indexes.add(Math.round((tick / (numTicks - 1)) * last));
  }
  return [...indexes].sort((a, b) => a - b);
};

export const pickBarLabelIndexes = (
  count: number,
  axis: { readonly showAllLabels?: boolean; readonly maxLabels?: number } | undefined,
): number[] => {
  if (!axis || count <= 0) return [];
  const maxLabels = axis.maxLabels ?? 12;
  if (axis.showAllLabels || count <= maxLabels)
    return Array.from({ length: count }, (_, index) => index);
  const step = Math.ceil(count / Math.max(1, maxLabels));
  return Array.from({ length: count }, (_, index) => index).filter((index) => index % step === 0);
};
