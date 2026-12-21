import { describe, expect, it } from "vitest";
import { parsePaperListQuery } from "./papers-query";

describe("parsePaperListQuery", () => {
  it("defaults to expiry order without archived documents", () => {
    expect(parsePaperListQuery({})).toEqual({
      sort: "expiry",
      include_archived: false,
    });
  });

  it("keeps the closed filter values and trims the search", () => {
    expect(
      parsePaperListQuery({
        q: `  ${"a".repeat(120)}  `,
        category_key: " personal.dni ",
        group_key: "vehicle",
        state: "in_progress",
        expiry_status: "due_30",
        sort: "category",
        include_archived: "1",
      }),
    ).toEqual({
      q: "a".repeat(100),
      category_key: "personal.dni",
      group_key: "vehicle",
      state: "in_progress",
      expiry_status: "due_30",
      sort: "category",
      include_archived: true,
    });
  });

  it("ignores unknown states, statuses and sort values", () => {
    expect(
      parsePaperListQuery({
        q: "   ",
        state: "archived",
        expiry_status: "soon",
        sort: "name",
        include_archived: "true",
      }),
    ).toEqual({
      sort: "expiry",
      include_archived: true,
    });
  });

  it("uses the first value when a query key repeats", () => {
    expect(
      parsePaperListQuery({
        category_key: ["vehicle.insurance", "personal.dni"],
        state: ["renewed", "pending"],
      }),
    ).toMatchObject({
      category_key: "vehicle.insurance",
      state: "renewed",
    });
  });
});
