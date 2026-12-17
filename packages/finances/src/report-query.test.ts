import { describe, expect, it } from "vitest";
import { localizedCatalogue } from "./catalogue";
import {
  cleanReportFilters,
  currentYearInTimeZone,
  emptyReportFilters,
  hasReportFilters,
  lastTwelveMonthsRange,
  parseReportDetail,
  parseReportFilters,
  parseReportYear,
  reportExportQueryString,
  reportQueryString
} from "./report-query";

const catalogue = localizedCatalogue("es");
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

describe("report filter URL helpers", () => {
  it("parses dates, leaf and group categories, closed attributes and envelope", () => {
    const filters = parseReportFilters(
      {
        from: "2026-03-01",
        to: "2026-03-31",
        categories: "food,vehicle.fuel,food,bogus",
        nature: "one_off",
        recurring: "no",
        cost_type: "variable",
        beneficiary: "children",
        reimbursable: "pending",
        envelope: ENVELOPE
      },
      catalogue
    );
    expect(filters).toEqual({
      from: "2026-03-01",
      to: "2026-03-31",
      categories: ["food", "vehicle.fuel"],
      nature: "one_off",
      recurring: "no",
      cost_type: "variable",
      beneficiary: "children",
      reimbursable: "pending",
      envelope: ENVELOPE
    });
    expect(hasReportFilters(filters)).toBe(true);
  });

  it("drops unknown values and repairs an inverted range", () => {
    const filters = parseReportFilters(
      {
        from: "2026-12-31",
        to: "2026-01-01",
        nature: "nope",
        envelope: "not-an-envelope",
        categories: "not.here"
      },
      catalogue
    );
    expect(filters).toEqual({ ...emptyReportFilters(), from: "2026-12-31" });
  });

  it("accepts the no-envelope filter and a stale detail group", () => {
    const filters = parseReportFilters({ envelope: "none", detail: "food" }, catalogue);
    expect(filters.envelope).toBe("none");
    expect(parseReportDetail({ detail: "food" }, catalogue)).toBe("food");
    expect(parseReportDetail({ detail: "bogus" }, catalogue)).toBeNull();
    expect(parseReportDetail({}, catalogue)).toBeNull();
  });

  it("resolves the year from the explicit param, the range, or null", () => {
    expect(parseReportYear({ year: "2025" }, emptyReportFilters())).toBe(2025);
    expect(parseReportYear({}, { ...emptyReportFilters(), to: "2026-06-30" })).toBe(2026);
    expect(parseReportYear({ year: "99999" }, emptyReportFilters())).toBeNull();
  });

  it("builds panel and CSV URLs with the same filters and effective period", () => {
    const filters = {
      ...emptyReportFilters(),
      categories: ["food"],
      nature: "one_off",
      envelope: "none"
    };
    const panel = reportQueryString(filters, { year: 2026, detail: "food" });
    expect(panel).toBe(
      "/panel/finances/report?categories=food&nature=one_off&envelope=none&year=2026&detail=food"
    );
    const exported = reportExportQueryString(filters, {
      from: "2026-01-01",
      to: "2026-12-31",
      year: 2026,
      detail: "food"
    });
    expect(exported).toBe(
      "/api/v1/finances/report/export?from=2026-01-01&to=2026-12-31&categories=food&nature=one_off&envelope=none&group_by=category&year=2026&detail=food"
    );
    expect(reportQueryString(cleanReportFilters(filters))).toBe(
      "/panel/finances/report?categories=food&nature=one_off&envelope=none"
    );
  });

  it("computes the twelve calendar months ending in the selected month", () => {
    expect(lastTwelveMonthsRange(new Date(2026, 11, 17))).toEqual({
      from: "2026-01-01",
      to: "2026-12-31",
    });
    expect(lastTwelveMonthsRange(new Date(2027, 1, 10))).toEqual({
      from: "2026-03-01",
      to: "2027-02-28",
    });
    expect(lastTwelveMonthsRange(new Date(2028, 1, 10))).toEqual({
      from: "2027-03-01",
      to: "2028-02-29",
    });
  });

  it("computes the calendar year in the instance time zone, falling back to UTC", () => {
    const instant = new Date("2026-12-31T23:30:00.000Z");
    expect(currentYearInTimeZone("Europe/Madrid", instant)).toBe(2027);
    expect(currentYearInTimeZone("UTC", instant)).toBe(2026);
    expect(currentYearInTimeZone("Not/AZone", instant)).toBe(2026);
  });
});
