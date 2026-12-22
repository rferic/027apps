import { describe, expect, it } from "vitest";
import { EventsDomainError } from "./errors";
import { SOURCE_DATE_FIELDS, assertSourceDateUnchanged } from "./source";

function codeOf(fn: () => void): string | null {
  try {
    fn();
    return null;
  } catch (error) {
    expect(error).toBeInstanceOf(EventsDomainError);
    return (error as EventsDomainError).code;
  }
}

describe("source projection date ownership", () => {
  it("allows any date field on a non-source event", () => {
    for (const field of SOURCE_DATE_FIELDS) {
      expect(codeOf(() => assertSourceDateUnchanged({ kind: "reminder" }, { [field]: null }))).toBeNull();
    }
  });

  it("allows local title and reminder edits on a source event", () => {
    expect(
      codeOf(() =>
        assertSourceDateUnchanged(
          { kind: "source" },
          { title: "New title", reminders: [{ value: 1, unit: "days" }] },
        ),
      ),
    ).toBeNull();
  });

  it("rejects any date field on a source event with source_managed", () => {
    for (const field of SOURCE_DATE_FIELDS) {
      expect(
        codeOf(() => assertSourceDateUnchanged({ kind: "source" }, { title: "ok", [field]: "2030-01-01" })),
        field,
      ).toBe("source_managed");
    }
  });

  it("reports every touched date field in the error details", () => {
    try {
      assertSourceDateUnchanged(
        { kind: "source" },
        { allDay: true, startsOn: "2030-01-01", endsOn: null, startsAt: undefined },
      );
      throw new Error("expected source_managed");
    } catch (error) {
      expect(error).toBeInstanceOf(EventsDomainError);
      expect((error as EventsDomainError).code).toBe("source_managed");
      expect((error as EventsDomainError).details).toEqual({
        fields: ["allDay", "startsOn", "endsOn"],
      });
    }
  });
});
