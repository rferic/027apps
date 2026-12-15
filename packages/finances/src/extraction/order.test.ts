import { describe, expect, it } from "vitest";
import { chronologicalRows } from "./order";
import type { ParsedRow } from "./types";

function row(occurredOn: string, sourceRow: number): ParsedRow {
  return {
    source_row: sourceRow,
    occurred_on: occurredOn,
    concept: `ROW ${sourceRow}`,
    amount_minor: -100,
    balance_after_minor: 1000 - sourceRow * 100,
    currency: null,
  };
}

describe("chronologicalRows", () => {
  it("reverses strictly descending rows and keeps their source_row", () => {
    const rows = [row("2026-12-15", 5), row("2026-12-08", 6), row("2026-12-01", 7)];
    const result = chronologicalRows(rows);

    expect(result.map((entry) => [entry.occurred_on, entry.source_row])).toEqual([
      ["2026-12-01", 7],
      ["2026-12-08", 6],
      ["2026-12-15", 5],
    ]);
    expect(result).not.toBe(rows);
    expect(rows.map((entry) => entry.occurred_on)).toEqual([
      "2026-12-15",
      "2026-12-08",
      "2026-12-01",
    ]);
  });

  it("reverses descending rows with same-date pairs as a whole", () => {
    const rows = [
      row("2026-12-15", 5),
      row("2026-12-15", 6),
      row("2026-12-01", 7),
    ];
    const result = chronologicalRows(rows);

    expect(result.map((entry) => [entry.occurred_on, entry.source_row])).toEqual([
      ["2026-12-01", 7],
      ["2026-12-15", 6],
      ["2026-12-15", 5],
    ]);
  });

  it("leaves ascending rows untouched", () => {
    const rows = [row("2026-12-01", 5), row("2026-12-08", 6), row("2026-12-15", 7)];
    expect(chronologicalRows(rows)).toBe(rows);
  });

  it("leaves unordered rows untouched", () => {
    const rows = [row("2026-12-08", 5), row("2026-12-15", 6), row("2026-12-01", 7)];
    expect(chronologicalRows(rows)).toBe(rows);
  });

  it("leaves rows with a single date or no rows untouched", () => {
    const sameDate = [row("2026-12-15", 5), row("2026-12-15", 6)];
    expect(chronologicalRows(sameDate)).toBe(sameDate);
    expect(chronologicalRows([])).toEqual([]);
    const single = [row("2026-12-15", 5)];
    expect(chronologicalRows(single)).toBe(single);
  });
});
