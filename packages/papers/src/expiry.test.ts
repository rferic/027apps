import { describe, expect, it } from "vitest";
import { DocumentsDomainError } from "./errors";
import {
  DUE_SOON_WINDOW_DAYS,
  EXPIRY_BANDS_DAYS,
  bandLabel,
  canOfferAlertsSwitch,
  dueSoon,
  expiryLabel,
  expiryText,
  isDueSoon,
  projectExpiry,
  projectExpiryAt,
  type ExpiryProjection,
  type ExpiryStatus,
} from "./expiry";

const TODAY = "2026-12-20";

function projectionFor(expiresOn: string | null, today = TODAY): ExpiryProjection {
  return projectExpiry(expiresOn, today);
}

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    if (error instanceof DocumentsDomainError) return error.code;
    throw error;
  }
}

describe("documents expiry projection", () => {
  it("pins the visual thresholds to 60, 30 and 7 days", () => {
    expect(EXPIRY_BANDS_DAYS).toEqual([60, 30, 7]);
    expect(DUE_SOON_WINDOW_DAYS).toBe(60);
  });

  it("derives days_left and the band from expires_on and today", () => {
    const cases: [string | null, number | null, ExpiryStatus, number | null][] = [
      [null, null, "none", null],
      ["2026-12-19", -1, "expired", null],
      ["2026-12-20", 0, "due_7", 7],
      ["2026-12-26", 6, "due_7", 7],
      ["2026-12-27", 7, "due_7", 7],
      ["2026-12-28", 8, "due_30", 30],
      ["2027-01-19", 30, "due_30", 30],
      ["2027-01-20", 31, "due_60", 60],
      ["2027-02-18", 60, "due_60", 60],
      ["2027-02-19", 61, "ok", null],
      ["2027-03-01", 71, "ok", null],
      ["2026-01-01", -353, "expired", null],
    ];
    for (const [expiresOn, days_left, expiry_status, band_days] of cases) {
      const projected = projectionFor(expiresOn);
      expect(projected.expires_on, String(expiresOn)).toBe(expiresOn);
      expect(projected.days_left, String(expiresOn)).toBe(days_left);
      expect(projected.expiry_status, String(expiresOn)).toBe(expiry_status);
      expect(projected.band_days, String(expiresOn)).toBe(band_days);
    }
  });

  it("rejects an invalid calendar day", () => {
    expect(codeOf(() => projectExpiry("2026-02-31", TODAY))).toBe("validation_failed");
    expect(codeOf(() => projectExpiry("20/12/2026", TODAY))).toBe("validation_failed");
  });

  it("computes today in localization.timezone, not in UTC", () => {
    const now = new Date("2026-12-20T23:30:00.000Z");
    const madrid = projectExpiryAt("2026-12-21", now, "Europe/Madrid");
    expect(madrid.days_left).toBe(0);
    expect(madrid.expiry_status).toBe("due_7");
    const utc = projectExpiryAt("2026-12-21", now, "UTC");
    expect(utc.days_left).toBe(1);
    expect(utc.expiry_status).toBe("due_7");
    expect(projectExpiryAt("2026-12-21", now).days_left).toBe(1);
  });

  it("labels the status and band in the nine locales without inventing a stored column", () => {
    expect(expiryLabel(projectionFor(null), "en")).toBe("No expiry date");
    expect(expiryLabel(projectionFor(null), "es")).toBe("Sin caducidad");
    expect(expiryLabel(projectionFor("2026-12-20"), "en")).toBe("Expires today");
    expect(expiryLabel(projectionFor("2026-12-20"), "es")).toBe("Caduca hoy");
    expect(expiryLabel(projectionFor("2026-12-25"), "en")).toBe("Expires in 5 days");
    expect(expiryLabel(projectionFor("2026-12-25"), "es")).toBe("Caduca en 5 días");
    expect(expiryLabel(projectionFor("2026-12-21"), "en")).toBe("Expires in 1 day");
    expect(expiryLabel(projectionFor("2026-12-21"), "es")).toBe("Caduca en 1 día");
    expect(
      expiryLabel(projectionFor("2026-12-25"), "es", { document: "Pasaporte" }),
    ).toBe("Pasaporte caduca en 5 días");
    expect(
      expiryLabel(projectionFor("2026-12-21"), "es", { document: "Pasaporte" }),
    ).toBe("Pasaporte caduca en 1 día");
    expect(expiryLabel(projectionFor("2026-12-17"), "en")).toBe("Expired 3 days ago");
    expect(expiryLabel(projectionFor("2026-12-17"), "es")).toBe("Caducado hace 3 días");
    expect(expiryLabel(projectionFor("2026-12-19"), "en")).toBe("Expired 1 day ago");
    expect(expiryLabel(projectionFor("2026-12-19"), "es")).toBe("Caducado hace 1 día");
    expect(expiryLabel(projectionFor("2027-06-01"), "en")).toBe("Up to date");
    expect(expiryLabel(projectionFor("2027-06-01"), "es")).toBe("Al día");
    expect(bandLabel(projectionFor("2026-12-25"), "en")).toBe("≤ 7 days");
    expect(bandLabel(projectionFor("2026-12-25"), "es")).toBe("≤ 7 días");
    expect(bandLabel(projectionFor("2027-01-10"), "de")).toBe("≤ 30 Tagen");
    expect(bandLabel(projectionFor("2027-02-10"), "eu")).toBe("≤ 60 egun");
    expect(bandLabel(projectionFor("2027-06-01"), "en")).toBeNull();
    expect(bandLabel(projectionFor(null), "en")).toBeNull();
    expect(expiryText("Expiring soon", "en")).toBe("Expiring soon");
    expect(expiryText("Expiring soon", "es")).toBe("Por vencer");
    expect(expiryText("Expiring soon", "xx")).toBe("Expiring soon");
  });

  it("never persists the label: the schema has no derived column and no job writes it", async () => {
    const { readFileSync, readdirSync } = await import("node:fs");
    const { dirname, resolve } = await import("node:path");
    const { fileURLToPath } = await import("node:url");
    const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
    const sqlDir = resolve(root, "sql");
    const sql = readdirSync(sqlDir)
      .filter((file) => file.endsWith(".sql") && !file.endsWith(".down.sql"))
      .map((file) => readFileSync(resolve(sqlDir, file), "utf8"))
      .join("\n");
    for (const forbidden of ["expiry_status", "expiry_band", "days_left", "due_soon"]) {
      expect(sql, forbidden).not.toContain(forbidden);
    }
    expect(sql).not.toMatch(/trigger\s+\w*expiry/i);
    const manifest = JSON.parse(readFileSync(resolve(root, "manifest.json"), "utf8")) as {
      jobs?: { key: string; fn: string }[];
    };
    expect(manifest.jobs).toEqual([
      { key: "retention", schedule: "30 3 * * *", fn: "job_retention", timeout_seconds: 60 },
    ]);
  });
});

describe("documents due-soon block", () => {
  const rows = [
    { id: "ok", expires_on: "2027-06-01", archived_at: null },
    { id: "overdue", expires_on: "2026-12-01", archived_at: null },
    { id: "today", expires_on: "2026-12-20", archived_at: null },
    { id: "later", expires_on: "2027-01-19", archived_at: null },
    { id: "window", expires_on: "2027-02-18", archived_at: null },
    { id: "past-window", expires_on: "2027-02-19", archived_at: null },
    { id: "none", expires_on: null, archived_at: null },
    { id: "archived", expires_on: "2026-12-25", archived_at: "2026-12-01T00:00:00.000Z" },
  ];

  it("keeps upcoming documents inside the window, in days_left order, without expired or archived", () => {
    const result = dueSoon(rows, TODAY);
    expect(result.map((entry) => entry.document.id)).toEqual(["today", "later", "window"]);
    expect(result.map((entry) => entry.expiry.days_left)).toEqual([0, 30, 60]);
    expect(dueSoon(rows, TODAY, 90).map((entry) => entry.document.id)).toEqual([
      "today",
      "later",
      "window",
      "past-window",
    ]);
    expect(dueSoon([{ id: "only-none", expires_on: null }], TODAY)).toEqual([]);
    expect(isDueSoon(projectionFor("2026-12-20"))).toBe(true);
    expect(isDueSoon(projectionFor("2027-02-18"))).toBe(true);
    expect(isDueSoon(projectionFor("2027-02-19"))).toBe(false);
    expect(isDueSoon(projectionFor("2026-12-19"))).toBe(false);
    expect(isDueSoon(projectionFor(null))).toBe(false);
  });

  it("says only what the data says: no due-soon copy names events or promises alerts", () => {
    const locales = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
    const copies = locales.flatMap((locale) => [
      expiryText("Expiring soon", locale),
      expiryLabel(projectionFor("2026-12-20"), locale),
      expiryLabel(projectionFor("2026-12-25"), locale),
      expiryLabel(projectionFor("2026-12-17"), locale),
      expiryLabel(projectionFor("2027-06-01"), locale),
      expiryLabel(projectionFor(null), locale),
      bandLabel(projectionFor("2026-12-25"), locale) ?? "",
      bandLabel(projectionFor("2027-01-15"), locale) ?? "",
      bandLabel(projectionFor("2027-02-10"), locale) ?? "",
    ]);
    for (const text of copies) {
      expect(text, text).not.toMatch(/event|aviso|alert|notific|recordator|reminder/i);
    }
  });
});

describe("alerts switch visibility", () => {
  it("is shown only with an expiry date, not archived and with the port available", () => {
    expect(canOfferAlertsSwitch({ expires_on: "2027-01-01" }, true)).toBe(true);
    expect(canOfferAlertsSwitch({ expires_on: null }, true)).toBe(false);
    expect(canOfferAlertsSwitch({ expires_on: "2027-01-01" }, false)).toBe(false);
    expect(
      canOfferAlertsSwitch(
        { expires_on: "2027-01-01", archived_at: "2026-12-01T00:00:00.000Z" },
        true,
      ),
    ).toBe(false);
  });
});
