import { describe, expect, it } from "vitest";
import { DocumentsDomainError } from "./errors";
import {
  DOCUMENT_NUMBER_MAX_LENGTH,
  DOCUMENT_NUMBER_REVEAL_LIMIT,
  DOCUMENT_NUMBER_REVEAL_WINDOW_SECONDS,
  DOCUMENT_NUMBER_RETENTION_DAYS,
  maskedDocumentNumber,
  normalizeDocumentNumber,
  numberLast4,
} from "./numbers";

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    if (error instanceof DocumentsDomainError) return error.code;
    throw error;
  }
}

describe("document number domain", () => {
  it("stores the number uppercase, trimmed and without extra whitespace", () => {
    expect(normalizeDocumentNumber("  12345678z  ")).toBe("12345678Z");
    expect(normalizeDocumentNumber(" ab\t123  45 ")).toBe("AB 123 45");
    expect(normalizeDocumentNumber("")).toBeNull();
    expect(normalizeDocumentNumber("   ")).toBeNull();
  });

  it("rejects numbers longer than 40 characters and non-string values", () => {
    const exact = "x".repeat(DOCUMENT_NUMBER_MAX_LENGTH);
    expect(normalizeDocumentNumber(exact)).toBe("X".repeat(DOCUMENT_NUMBER_MAX_LENGTH));
    expect(codeOf(() => normalizeDocumentNumber("x".repeat(DOCUMENT_NUMBER_MAX_LENGTH + 1)))).toBe(
      "validation_failed",
    );
    expect(codeOf(() => normalizeDocumentNumber(42 as unknown as string))).toBe("validation_failed");
  });

  it("keeps only the last four characters for listings", () => {
    expect(numberLast4(normalizeDocumentNumber("12345678z")!)).toBe("678Z");
    expect(numberLast4(normalizeDocumentNumber("AB-12")!)).toBe("B-12");
    expect(numberLast4(normalizeDocumentNumber("7")!)).toBe("7");
  });

  it("masks the last four characters for display and never reveals the rest", () => {
    expect(maskedDocumentNumber("678Z")).toBe("•••• 678Z");
    expect(maskedDocumentNumber(null)).toBeNull();
    expect(maskedDocumentNumber(undefined)).toBeNull();
    expect(maskedDocumentNumber("")).toBeNull();
  });

  it("pins the reveal budget to 60 per hour", () => {
    expect(DOCUMENT_NUMBER_REVEAL_LIMIT).toBe(60);
    expect(DOCUMENT_NUMBER_REVEAL_WINDOW_SECONDS).toBe(3600);
  });

  it("pins the archived number retention window to 30 days", () => {
    expect(DOCUMENT_NUMBER_RETENTION_DAYS).toBe(30);
  });
});
