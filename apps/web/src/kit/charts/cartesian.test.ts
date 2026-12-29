import { describe, expect, it } from "vitest";
import { seriesValues } from "./cartesian";

describe("chart series values", () => {
  it("skips missing samples instead of treating them as zero", () => {
    expect(
      seriesValues(
        [{ current: 10, previous: 8 }, { current: 12 }, { previous: 7 }],
        ["current", "previous"],
      ),
    ).toEqual([10, 8, 12, 7]);
  });
});
