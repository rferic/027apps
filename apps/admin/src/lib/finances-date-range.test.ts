import { describe, expect, it } from "vitest";
import {
  calendarCells,
  isInRange,
  isRangeEdge,
  monthOfIso,
  pickDateRange,
  shiftMonth,
} from "./finances-date-range";

describe("date range picker helpers", () => {
  it("builds a Monday-first calendar grid in UTC", () => {
    const cells = calendarCells({ year: 2026, month: 11 });
    expect(cells[0]).toBeNull();
    expect(cells[1]).toBe("2026-12-01");
    expect(cells.at(-1)).toBeNull();
    expect(cells.filter(Boolean)).toHaveLength(31);
    expect(cells.indexOf("2026-12-31") % 7).toBe(3);
  });

  it("moves across year boundaries", () => {
    expect(shiftMonth({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
    expect(shiftMonth({ year: 2026, month: 0 }, -1)).toEqual({ year: 2025, month: 11 });
    expect(monthOfIso("2026-12-01")).toEqual({ year: 2026, month: 11 });
  });

  it("picks a range, swaps a reversed second click and starts a new range", () => {
    expect(pickDateRange({ from: "", to: "" }, "2026-12-10")).toEqual({
      from: "2026-12-10",
      to: "",
    });
    expect(pickDateRange({ from: "2026-12-10", to: "" }, "2026-12-20")).toEqual({
      from: "2026-12-10",
      to: "2026-12-20",
    });
    expect(pickDateRange({ from: "2026-12-10", to: "" }, "2026-12-01")).toEqual({
      from: "2026-12-01",
      to: "2026-12-10",
    });
    expect(pickDateRange({ from: "2026-12-10", to: "2026-12-20" }, "2026-12-05")).toEqual({
      from: "2026-12-05",
      to: "",
    });
  });

  it("marks edges and days strictly inside the range", () => {
    const range = { from: "2026-12-10", to: "2026-12-20" };
    expect(isRangeEdge(range, "2026-12-10")).toBe(true);
    expect(isRangeEdge(range, "2026-12-20")).toBe(true);
    expect(isRangeEdge(range, "2026-12-15")).toBe(false);
    expect(isInRange(range, "2026-12-15")).toBe(true);
    expect(isInRange(range, "2026-12-10")).toBe(false);
  });
});
