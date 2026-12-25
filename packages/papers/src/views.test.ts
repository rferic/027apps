import { describe, expect, it } from "vitest";
import { CategoryNotFoundError } from "./catalogue";
import { listDocuments } from "./list";
import type { DocumentSummary } from "./service";
import { documentDisplayTitle, presentDocument, presentProjectedDocument } from "./views";

const TODAY = "2026-12-20";

function summary(overrides: Partial<DocumentSummary> = {}): DocumentSummary {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    category_key: "vehicle.insurance",
    title: "Seguro del coche",
    subject: "Coche de Ana",
    issuer: "Seguros",
    number_last4: "678Z",
    issued_on: "2025-01-15",
    expires_on: "2027-01-15",
    state: "pending",
    archived_at: null,
    renewed_at: null,
    alerts_enabled: true,
    alert_days: [60, 30, 7],
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("document views", () => {
  it("adds localized category, group and expiry projection without a full number", () => {
    const view = presentDocument(summary(), { locale: "es-ES", today: TODAY });
    expect(view).toMatchObject({
      id: "11111111-1111-4111-8111-111111111111",
      category_key: "vehicle.insurance",
      title: "Seguro del coche",
      subject: "Coche de Ana",
      category_label: "Seguro de vehículo",
      category_color: "rose",
      category_icon: "shield",
      group_key: "vehicle",
      group_label: "Vehículo",
      group_color: "indigo",
      group_icon: "car",
      days_left: 26,
      expiry_status: "due_30",
      band_days: 30,
      expiry_label: "Caduca en 26 días",
      band_label: "≤ 30 días",
      alerts_enabled: true,
      number_last4: "678Z",
    });
    expect(view).not.toHaveProperty("number");
    expect(view).not.toHaveProperty("files");
    expect(JSON.stringify(view)).not.toContain("attachments");
  });

  it("projects a document without expiry as none and an expired one as expired", () => {
    const noExpiry = presentDocument(summary({ expires_on: null, alerts_enabled: false }), {
      locale: "en",
      today: TODAY,
    });
    expect(noExpiry).toMatchObject({
      days_left: null,
      expiry_status: "none",
      band_days: null,
      band_label: null,
      expiry_label: "No expiry date",
    });
    const expired = presentDocument(summary({ expires_on: "2026-12-05" }), {
      locale: "en",
      today: TODAY,
    });
    expect(expired).toMatchObject({ days_left: -15, expiry_status: "expired" });
  });

  it("shows the document title with the category label as fallback", () => {
    expect(documentDisplayTitle({ title: "Seguro del coche" }, "Vehicle insurance")).toBe(
      "Seguro del coche",
    );
    expect(documentDisplayTitle({ title: "   " }, "Vehicle insurance")).toBe("Vehicle insurance");
    expect(documentDisplayTitle({ title: null }, "Vehicle insurance")).toBe("Vehicle insurance");
  });

  it("rejects an unknown category with category_not_found", () => {
    let code: string | null = null;
    try {
      presentDocument(summary({ category_key: "nope.nope" }), { today: TODAY });
    } catch (error) {
      code = error instanceof CategoryNotFoundError ? error.code : "unexpected";
    }
    expect(code).toBe("category_not_found");
  });

  it("reuses the list projection to present list items", () => {
    const items = listDocuments([summary()], { today: TODAY, locale: "es" });
    expect(items).toHaveLength(1);
    const view = presentProjectedDocument(items[0]!);
    expect(view).toMatchObject({
      category_label: "Seguro de vehículo",
      category_color: "rose",
      category_icon: "shield",
      group_key: "vehicle",
      group_label: "Vehículo",
      group_color: "indigo",
      group_icon: "car",
      days_left: 26,
      expiry_status: "due_30",
      alerts_enabled: true,
      number_last4: "678Z",
    });
  });
});
