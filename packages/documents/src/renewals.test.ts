import { describe, expect, it } from "vitest";
import { DocumentsDomainError } from "./errors";
import {
  RENEWAL_TRANSITIONS,
  assertExpiryAdvances,
  canRenewalTransition,
  isCalendarDate,
  localDate,
  nextDocumentState,
  nextRenewalState,
  type DocumentState,
} from "./renewals";

const STATES: DocumentState[] = ["pending", "in_progress", "renewed"];
const ACTIONS = ["start", "finish", "cancel"] as const;

const VALID = new Map<string, DocumentState>([
  ["pending:start", "in_progress"],
  ["in_progress:finish", "renewed"],
  ["in_progress:cancel", "pending"],
  ["renewed:start", "in_progress"],
]);

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    if (error instanceof DocumentsDomainError) return error.code;
    throw error;
  }
}

describe("documents renewal state machine", () => {
  it("accepts only the four documented renewal transitions and rejects every other pair", () => {
    for (const state of STATES) {
      for (const action of ACTIONS) {
        const expected = VALID.get(`${state}:${action}`);
        if (expected) {
          expect(canRenewalTransition(state, action), `${state}:${action}`).toBe(true);
          expect(nextRenewalState(state, action), `${state}:${action}`).toMatchObject({
            from: state,
            action,
            to: expected,
          });
          expect(nextDocumentState(state, action), `${state}:${action}`).toBe(expected);
        } else {
          expect(canRenewalTransition(state, action), `${state}:${action}`).toBe(false);
          expect(codeOf(() => nextRenewalState(state, action)), `${state}:${action}`).toBe(
            "invalid_renewal_transition",
          );
          expect(codeOf(() => nextDocumentState(state, action)), `${state}:${action}`).toBe(
            "invalid_renewal_transition",
          );
        }
      }
    }
  });

  it("declares no automatic transition: every entry needs an explicit action", () => {
    expect(RENEWAL_TRANSITIONS).toHaveLength(4);
    expect(RENEWAL_TRANSITIONS.map((entry) => `${entry.from}:${entry.action}:${entry.to}`).sort()).toEqual([
      "in_progress:cancel:pending",
      "in_progress:finish:renewed",
      "pending:start:in_progress",
      "renewed:start:in_progress",
    ]);
    expect(RENEWAL_TRANSITIONS.every((entry) => entry.opensCycle || entry.closesCycle)).toBe(true);
  });

  it("archive and unarchive never change the renewal state", () => {
    for (const state of STATES) {
      expect(nextDocumentState(state, "archive")).toBe(state);
      expect(nextDocumentState(state, "unarchive")).toBe(state);
    }
  });

  it("accepts only a later calendar expiry and rejects equal or earlier dates with expiry_not_advanced", () => {
    expect(() => assertExpiryAdvances("2026-03-03", "2036-03-03")).not.toThrow();
    expect(() => assertExpiryAdvances("2026-03-03", "2026-03-04")).not.toThrow();
    expect(codeOf(() => assertExpiryAdvances("2026-03-03", "2026-03-03"))).toBe("expiry_not_advanced");
    expect(codeOf(() => assertExpiryAdvances("2026-03-03", "2026-03-02"))).toBe("expiry_not_advanced");
    expect(codeOf(() => assertExpiryAdvances("2026-03-03", "2025-01-01"))).toBe(
      "expiry_not_advanced",
    );
  });

  it("validates that a date is a real YYYY-MM-DD calendar day", () => {
    expect(isCalendarDate("2026-02-28")).toBe(true);
    expect(isCalendarDate("2024-02-29")).toBe(true);
    expect(isCalendarDate("2026-02-29")).toBe(false);
    expect(isCalendarDate("2026-02-31")).toBe(false);
    expect(isCalendarDate("03/03/2026")).toBe(false);
    expect(codeOf(() => assertExpiryAdvances("2026-03-03", "2026-02-31"))).toBe("validation_failed");
    expect(codeOf(() => assertExpiryAdvances("2026-03-03", "2036-03-03T00:00:00Z"))).toBe(
      "validation_failed",
    );
  });

  it("computes today in the instance timezone", () => {
    const at = new Date("2026-12-15T23:30:00.000Z");
    expect(localDate(at, "UTC")).toBe("2026-12-15");
    expect(localDate(at, "Europe/Madrid")).toBe("2026-12-16");
    const early = new Date("2026-12-16T01:00:00.000Z");
    expect(localDate(early, "America/New_York")).toBe("2026-12-15");
  });
});
