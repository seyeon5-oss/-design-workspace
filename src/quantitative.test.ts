import { describe, expect, it } from "vitest";
import { annualChanges, crossTab, frequency, groupSummary, numericSummary } from "./quantitative";
import type { QuantitativeRow } from "./types";

const rows: QuantitativeRow[] = [
  { id: "1", createdAt: "", updatedAt: "", values: { group: "A", score: 10, year: 2020 } },
  { id: "2", createdAt: "", updatedAt: "", values: { group: "A", score: 20, year: 2021 } },
  { id: "3", createdAt: "", updatedAt: "", values: { group: "B", score: null, year: 2021 } },
  { id: "4", createdAt: "", updatedAt: "", values: { group: null, score: 0, year: 2022 } },
];

describe("quantitative calculations", () => {
  it("excludes missing values without converting them to zero", () => {
    expect(numericSummary([10, 20, null, undefined])).toEqual({
      count: 2, missing: 2, mean: 15, median: 15, minimum: 10, maximum: 20,
    });
    expect(numericSummary([null, undefined])).toMatchObject({ count: 0, missing: 2, mean: null });
  });

  it("counts observed categories and omits missing cells", () => {
    expect(frequency(["A", "B", "A", null, ""])).toEqual([
      { value: "A", count: 2 },
      { value: "B", count: 1 },
    ]);
  });

  it("compares group means using only complete observations", () => {
    expect(groupSummary(rows, "group", "score")).toEqual([
      { group: "A", count: 2, mean: 15 },
    ]);
  });

  it("computes year-over-year changes and leaves a zero baseline rate undefined", () => {
    expect(annualChanges(rows, "year", "score")).toEqual([
      { year: 2020, value: 10, difference: null, percentChange: null },
      { year: 2021, value: 20, difference: 10, percentChange: 100 },
      { year: 2022, value: 0, difference: -20, percentChange: -100 },
    ]);
    const zeroBase = annualChanges([
      { id: "a", createdAt: "", updatedAt: "", values: { year: 1, value: 0 } },
      { id: "b", createdAt: "", updatedAt: "", values: { year: 2, value: 3 } },
    ], "year", "value");
    expect(zeroBase[1]).toMatchObject({ difference: 3, percentChange: null });
  });

  it("creates a cross-tab from complete rows only", () => {
    expect(crossTab(rows, "group", "year")).toEqual({
      rowLabels: ["A", "B"],
      columnLabels: ["2020", "2021"],
      counts: [[1, 1], [0, 1]],
    });
  });
});
