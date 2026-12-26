import type { QuantitativeDataset, QuantitativeRow } from "./types";

export interface NumericSummary {
  count: number;
  missing: number;
  mean: number | null;
  median: number | null;
  minimum: number | null;
  maximum: number | null;
}

export interface Frequency {
  value: string;
  count: number;
}

export interface GroupSummary {
  group: string;
  count: number;
  mean: number;
}

export interface AnnualChange {
  year: number;
  value: number;
  difference: number | null;
  percentChange: number | null;
}

function cellLabel(value: string | number | null | undefined): string {
  return value === null || value === undefined || String(value).trim() === "" ? "" : String(value);
}

export function numericSummary(values: (number | null | undefined)[]): NumericSummary {
  const observed = values.filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  if (!observed.length) {
    return { count: 0, missing: values.length, mean: null, median: null, minimum: null, maximum: null };
  }
  const sorted = [...observed].sort((left, right) => left - right);
  const middle = Math.floor(sorted.length / 2);
  return {
    count: observed.length,
    missing: values.length - observed.length,
    mean: observed.reduce((sum, value) => sum + value, 0) / observed.length,
    median: sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2,
    minimum: sorted[0],
    maximum: sorted[sorted.length - 1],
  };
}

export function frequency(values: (string | number | null | undefined)[]): Frequency[] {
  const counts = new Map<string, number>();
  for (const value of values) {
    const label = cellLabel(value);
    if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return [...counts].map(([value, count]) => ({ value, count })).sort((left, right) => left.value.localeCompare(right.value, "ko"));
}

export function groupSummary(
  rows: QuantitativeRow[],
  groupVariableId: string,
  valueVariableId: string,
): GroupSummary[] {
  const groups = new Map<string, number[]>();
  for (const row of rows) {
    const group = cellLabel(row.values[groupVariableId]);
    const value = row.values[valueVariableId];
    if (!group || typeof value !== "number" || !Number.isFinite(value)) continue;
    groups.set(group, [...(groups.get(group) ?? []), value]);
  }
  return [...groups]
    .map(([group, values]) => ({
      group,
      count: values.length,
      mean: values.reduce((sum, value) => sum + value, 0) / values.length,
    }))
    .sort((left, right) => left.group.localeCompare(right.group, "ko"));
}

export function annualChanges(
  rows: QuantitativeRow[],
  yearVariableId: string,
  valueVariableId: string,
): AnnualChange[] {
  const byYear = new Map<number, number[]>();
  for (const row of rows) {
    const year = Number(cellLabel(row.values[yearVariableId]));
    const value = row.values[valueVariableId];
    if (!Number.isInteger(year) || typeof value !== "number" || !Number.isFinite(value)) continue;
    byYear.set(year, [...(byYear.get(year) ?? []), value]);
  }
  let previous: { year: number; value: number } | undefined;
  return [...byYear]
    .map(([year, values]) => ({ year, value: values.reduce((sum, value) => sum + value, 0) / values.length }))
    .sort((left, right) => left.year - right.year)
    .map(({ year, value }) => {
      const difference = previous ? value - previous.value : null;
      const percentChange = previous && previous.value > 0 ? (difference! / previous.value) * 100 : null;
      previous = { year, value };
      return { year, value, difference, percentChange };
    });
}

export function crossTab(
  rows: QuantitativeRow[],
  rowVariableId: string,
  columnVariableId: string,
): { rowLabels: string[]; columnLabels: string[]; counts: number[][] } {
  const completePairs = rows.flatMap((row) => {
    const rowLabel = cellLabel(row.values[rowVariableId]);
    const columnLabel = cellLabel(row.values[columnVariableId]);
    return rowLabel && columnLabel ? [{ rowLabel, columnLabel }] : [];
  });
  const rowLabels = frequency(completePairs.map((pair) => pair.rowLabel)).map((item) => item.value);
  const columnLabels = frequency(completePairs.map((pair) => pair.columnLabel)).map((item) => item.value);
  const rowIndex = new Map(rowLabels.map((label, index) => [label, index]));
  const columnIndex = new Map(columnLabels.map((label, index) => [label, index]));
  const counts = rowLabels.map(() => columnLabels.map(() => 0));
  for (const pair of completePairs) {
    const rowPosition = rowIndex.get(pair.rowLabel);
    const columnPosition = columnIndex.get(pair.columnLabel);
    if (rowPosition !== undefined && columnPosition !== undefined) counts[rowPosition][columnPosition] += 1;
  }
  return { rowLabels, columnLabels, counts };
}

export function missingCellCount(dataset: QuantitativeDataset, variableId: string): number {
  return dataset.rows.reduce((count, row) => {
    const value = row.values[variableId];
    return count + (value === null || value === undefined || String(value).trim() === "" ? 1 : 0);
  }, 0);
}
