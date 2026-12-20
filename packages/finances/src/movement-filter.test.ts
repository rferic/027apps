import { describe, expect, it } from "vitest";
import { DomainError } from "@027apps/core/errors.js";
import { conceptSearchTerm, movementFilterSql } from "./filters";
import { movementFilterConditions } from "./movements";

describe("concept filter", () => {
  it("normalises case and accents for both filter builders", () => {
    expect(conceptSearchTerm("  CAFÉ  ")).toBe("cafe");
    expect(conceptSearchTerm("   ")).toBeNull();
    const shared = movementFilterSql({ concept: "Mercadona" }, 1);
    expect(shared.params).toEqual(["mercadona"]);
    expect(shared.sql).toContain("translate(lower(mv.concept)");
    const listed = movementFilterConditions({ concept: "Mercadona" }, 3);
    expect(listed.params).toEqual(["mercadona"]);
    expect(listed.conditions[0]).toContain("position($3 in translate(lower(mv.concept)");
  });

  it("rejects an overlong search term", () => {
    expect(() => movementFilterSql({ concept: "x".repeat(121) }, 1)).toThrow(DomainError);
    expect(() => movementFilterConditions({ concept: "x".repeat(121) }, 1)).toThrow(DomainError);
  });
});
