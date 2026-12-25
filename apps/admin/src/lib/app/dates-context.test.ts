import { describe, expect, it } from "vitest";
import {
  DATES_CONTEXT_MONTH_FIELD,
  DATES_CONTEXT_TAB_FIELD,
  datesContextFields,
  datesContextFromFormData,
  datesContextQuery,
  datesEventHref,
  datesListHref,
  explicitDatesContext,
  isValidMonth,
  resolveDatesListQuery,
} from "./dates-context";

describe("Dates navigation context", () => {
  it("resolves the list tab and falls back to the current month", () => {
    expect(resolveDatesListQuery({})).toEqual({
      tab: "upcoming",
      month: resolveDatesListQuery({}).month,
    });
    expect(resolveDatesListQuery({ view: "calendar", month: "2026-04" })).toEqual({
      tab: "calendar",
      month: "2026-04",
    });
    expect(resolveDatesListQuery({ tab: "calendar", month: "2026-13" }).month).not.toBe(
      "2026-13",
    );
  });

  it("validates months strictly", () => {
    expect(isValidMonth("2026-04")).toBe(true);
    expect(isValidMonth("2026-13")).toBe(false);
    expect(isValidMonth("2026-4")).toBe(false);
    expect(isValidMonth(undefined)).toBe(false);
  });

  it("keeps the tab and month in list and event links", () => {
    expect(datesListHref({ tab: "calendar", month: "2026-04" })).toBe(
      "/app/dates?tab=calendar&month=2026-04",
    );
    expect(datesListHref({ tab: "upcoming", month: "2026-04" })).toBe(
      "/app/dates?month=2026-04",
    );
    expect(datesListHref({ tab: "upcoming", month: null })).toBe("/app/dates");
    expect(datesEventHref("ev-1", { tab: "calendar", month: "2026-04" })).toBe(
      "/app/dates/ev-1?tab=calendar&month=2026-04",
    );
    expect(datesEventHref("ev-1", { tab: "upcoming", month: null })).toBe(
      "/app/dates/ev-1",
    );
  });

  it("reads explicit context from detail/edit/new queries and drops invalid months", () => {
    expect(explicitDatesContext({ tab: "calendar", month: "2026-04" })).toEqual({
      tab: "calendar",
      month: "2026-04",
    });
    expect(explicitDatesContext({ month: "2026-04" })).toEqual({
      tab: "upcoming",
      month: "2026-04",
    });
    expect(explicitDatesContext({ tab: "calendar", month: "bad" })).toEqual({
      tab: "calendar",
      month: null,
    });
    expect(datesContextQuery({ tab: "upcoming", month: null })).toBe("");
  });

  it("round-trips context through hidden form fields", () => {
    const fields = datesContextFields({ tab: "calendar", month: "2026-04" });
    expect(fields).toEqual({
      [DATES_CONTEXT_TAB_FIELD]: "calendar",
      [DATES_CONTEXT_MONTH_FIELD]: "2026-04",
    });
    const form = new FormData();
    for (const [key, value] of Object.entries(fields)) form.set(key, value);
    expect(datesContextFromFormData(form)).toEqual({
      tab: "calendar",
      month: "2026-04",
    });

    const bad = new FormData();
    bad.set(DATES_CONTEXT_TAB_FIELD, "calendar");
    bad.set(DATES_CONTEXT_MONTH_FIELD, "../evil");
    expect(datesContextFromFormData(bad)).toEqual({ tab: "calendar", month: null });
    expect(datesContextFromFormData(new FormData())).toEqual({
      tab: "upcoming",
      month: null,
    });
  });
});
