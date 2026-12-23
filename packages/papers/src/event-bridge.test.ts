import { describe, expect, it } from "vitest";
import { DocumentsDomainError } from "./errors";
import {
  ALL_DAY_ANCHOR_HOUR,
  DOCUMENT_EVENT_MODULE_KEY,
  DOCUMENT_EVENT_SOURCE_FIELD,
  RENEWAL_REMINDER_DAYS,
  deriveAllDayAnchor,
  documentEventInput,
  documentEventSource,
  documentEventTitle,
  documentReminderAt,
  futureDocumentReminders,
  isDocumentEventDate,
} from "./event-bridge";

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    if (error instanceof DocumentsDomainError) return error.code;
    if (error instanceof Error && error.name === "CategoryNotFoundError") return "category_not_found";
    throw error;
  }
}

describe("document event bridge domain", () => {
  it("pins the source identity to papers/expires_on", () => {
    expect(DOCUMENT_EVENT_MODULE_KEY).toBe("papers");
    expect(DOCUMENT_EVENT_SOURCE_FIELD).toBe("expires_on");
    expect(RENEWAL_REMINDER_DAYS).toEqual([60, 30, 7]);
    expect(ALL_DAY_ANCHOR_HOUR).toBe(9);
    expect(documentEventSource("doc-1")).toEqual({
      moduleKey: "papers",
      recordId: "doc-1",
      field: "expires_on",
    });
  });

  it("derives the 09:00 all-day anchor in the instance timezone", () => {
    expect(deriveAllDayAnchor("2026-04-12", "Europe/Madrid")).toBe(
      "2026-04-12T07:00:00.000Z",
    );
    expect(deriveAllDayAnchor("2026-01-15", "Europe/Madrid")).toBe(
      "2026-01-15T08:00:00.000Z",
    );
    expect(deriveAllDayAnchor("2026-04-12", "UTC")).toBe("2026-04-12T09:00:00.000Z");
    expect(deriveAllDayAnchor("2026-04-12", "Asia/Kolkata")).toBe(
      "2026-04-12T03:30:00.000Z",
    );
    expect(codeOf(() => deriveAllDayAnchor("2026-02-31", "UTC"))).toBe("validation_failed");
    expect(codeOf(() => deriveAllDayAnchor("2026-04-12", "Mars/Olympus"))).toBe(
      "validation_failed",
    );
  });

  it("computes reminder instants against the derived anchor and keeps 09:00 across DST", () => {
    expect(documentReminderAt("2026-04-12", 7, "Europe/Madrid")).toBe(
      "2026-04-05T07:00:00.000Z",
    );
    expect(documentReminderAt("2026-04-12", 60, "Europe/Madrid")).toBe(
      "2026-02-11T08:00:00.000Z",
    );
    expect(documentReminderAt("2026-04-12", 0, "UTC")).toBe("2026-04-12T09:00:00.000Z");
    expect(documentReminderAt("2026-01-05", 7, "UTC")).toBe("2025-12-29T09:00:00.000Z");
  });

  it("omits reminders whose instant is already past and keeps the rest in order", () => {
    const now = new Date("2026-12-20T10:00:00.000Z");
    // 40 days ahead: 60 days before is already past; 30 and 7 remain.
    expect(futureDocumentReminders("2027-01-29", "UTC", now)).toEqual([
      { value: 30, unit: "days" },
      { value: 7, unit: "days" },
    ]);
    // 100 days ahead: all three reminders are future.
    expect(futureDocumentReminders("2027-03-30", "UTC", now)).toEqual([
      { value: 60, unit: "days" },
      { value: 30, unit: "days" },
      { value: 7, unit: "days" },
    ]);
    // Expiring tomorrow: every reminder is already past, but creation still succeeds.
    expect(futureDocumentReminders("2026-12-21", "UTC", now)).toEqual([]);
    // Exactly at the reminder instant is not future.
    expect(futureDocumentReminders("2026-12-27", "UTC", new Date("2026-12-20T09:00:00.000Z"))).toEqual(
      [],
    );
    expect(futureDocumentReminders("2026-12-27", "UTC", new Date("2026-12-20T08:59:59.999Z"))).toEqual(
      [{ value: 7, unit: "days" }],
    );
    expect(codeOf(() => futureDocumentReminders("2026-13-01", "UTC", now))).toBe(
      "validation_failed",
    );
  });

  it("uses the document's configured alert_days and validates them", () => {
    const now = new Date("2026-12-20T10:00:00.000Z");
    expect(futureDocumentReminders("2027-03-30", "UTC", now, [90, 14, 1])).toEqual([
      { value: 90, unit: "days" },
      { value: 14, unit: "days" },
      { value: 1, unit: "days" },
    ]);
    expect(futureDocumentReminders("2027-01-29", "UTC", now, [90, 14])).toEqual([
      { value: 14, unit: "days" },
    ]);
    expect(codeOf(() => futureDocumentReminders("2027-03-30", "UTC", now, []))).toBe(
      "validation_failed",
    );

    const input = documentEventInput(
      {
        id: "11111111-1111-4111-8111-111111111111",
        category_key: "vehicle.inspection",
        expires_on: "2027-03-30",
        alert_days: [90, 14, 1],
      },
      { locale: "en", timezone: "UTC", now },
    );
    expect(input.reminders).toEqual([
      { value: 90, unit: "days" },
      { value: 14, unit: "days" },
      { value: 1, unit: "days" },
    ]);
  });

  it("builds the event title from the translated category label only", () => {
    expect(documentEventTitle("personal.dni", "en")).toBe("Renew: Identity card");
    expect(documentEventTitle("personal.dni", "es")).toBe("Renovar: DNI");
    expect(documentEventTitle("vehicle.insurance", "es")).toBe("Renovar: Seguro de vehículo");
    expect(documentEventTitle("vehicle.insurance", "eu")).toBe(
      "Berritu: Ibilgailuaren asegurua",
    );
    expect(documentEventTitle("personal.dni", "xx")).toBe("Renew: Identity card");
    expect(codeOf(() => documentEventTitle("personal.unknown", "en"))).toBe(
      "category_not_found",
    );
  });

  it("fills the port input with the date-only expiry and future reminders", () => {
    const input = documentEventInput(
      {
        id: "11111111-1111-4111-8111-111111111111",
        category_key: "vehicle.inspection",
        expires_on: "2027-01-29",
      },
      { locale: "es", timezone: "Europe/Madrid", now: new Date("2026-12-20T10:00:00.000Z") },
    );
    expect(input).toEqual({
      moduleKey: "papers",
      recordId: "11111111-1111-4111-8111-111111111111",
      title: "Renovar: ITV",
      startsAt: "2027-01-29",
      reminders: [
        { value: 30, unit: "days" },
        { value: 7, unit: "days" },
      ],
    });
    // Never an instant or an explicit 09:00 time: the event is all-day.
    expect(input.startsAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(input.title).not.toMatch(/Ana|Coche|12345678Z/);

    expect(
      codeOf(() =>
        documentEventInput(
          { id: "doc", category_key: "personal.dni", expires_on: null },
          { now: new Date("2026-12-20T10:00:00.000Z") },
        ),
      ),
    ).toBe("alerts_require_expiry");
    expect(
      codeOf(() =>
        documentEventInput(
          { id: "doc", category_key: "personal.unknown", expires_on: "2027-01-29" },
          { now: new Date("2026-12-20T10:00:00.000Z") },
        ),
      ),
    ).toBe("category_not_found");
  });

  it("recognises only real date-only startsAt values", () => {
    expect(isDocumentEventDate("2027-01-29")).toBe(true);
    expect(isDocumentEventDate("2026-02-31")).toBe(false);
    expect(isDocumentEventDate("2027-01-29T09:00:00.000Z")).toBe(false);
    expect(isDocumentEventDate(42)).toBe(false);
  });
});
