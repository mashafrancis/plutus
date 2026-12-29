import { describe, expect, it } from "vitest";
import {
  areaPath,
  curveFor,
  indexX,
  linePath,
  pieArcs,
  resolveBarYDomain,
  resolveTimeSeriesYDomain,
  arcPath,
} from "./geometry";
import { pickBarLabelIndexes, pickTickIndexes } from "./axes";
import { curveLinear } from "d3-shape";

describe("chart geometry", () => {
  it("anchors a non-negative series at zero and pads the top by 10%", () => {
    expect(resolveTimeSeriesYDomain([10, 20, 40])).toEqual([0, 44]);
  });

  it("builds a monotone line and a closed area from d3-shape", () => {
    const points = [
      { x: 0, y: 10 },
      { x: 10, y: 4 },
      { x: 20, y: 8 },
    ];
    expect(linePath(points).startsWith("M")).toBe(true);
    expect(areaPath(points, 20).includes("Z")).toBe(true);
  });

  it("lays pie slices with d3-shape and draws an annular arc", () => {
    const arcs = pieArcs([1, 1]);
    expect(arcs).toHaveLength(2);
    expect(
      arcPath(20, 40, arcs[0]?.startAngle ?? 0, arcs[0]?.endAngle ?? 0).length,
    ).toBeGreaterThan(0);
  });

  it("keeps a linear curve and spaces repeated labels by index", () => {
    expect(curveFor("linear")).toBe(curveLinear);
    expect(indexX(1, 3, 100)).toBe(50);
    expect(indexX(0, 1, 100)).toBe(50);
  });

  it("includes a reference value above the bars in the y domain", () => {
    const domain = resolveBarYDomain([10, 100]);
    expect(domain[0]).toBe(0);
    expect(domain[1]).toBeGreaterThan(100);
  });

  it("picks axis ticks and thins crowded bar labels", () => {
    expect(pickTickIndexes(0, 5)).toEqual([]);
    expect(pickTickIndexes(1, 5)).toEqual([0]);
    expect(pickBarLabelIndexes(13, { maxLabels: 12 })).toEqual([0, 2, 4, 6, 8, 10, 12]);
  });

  it("keeps zero pie values as empty arcs", () => {
    const arcs = pieArcs([0, 0]);
    expect(arcs).toHaveLength(2);
    expect(arcs.every((arc) => arc.startAngle === arc.endAngle)).toBe(true);
  });
});
