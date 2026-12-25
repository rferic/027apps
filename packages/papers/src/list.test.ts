import { describe, expect, it } from "vitest";
import { CategoryNotFoundError } from "./catalogue";
import { DocumentsDomainError } from "./errors";
import { listDocuments, type DocumentListDocument } from "./list";

const TODAY = "2026-12-20";

function doc(overrides: Partial<DocumentListDocument> & { id: string }): DocumentListDocument {
  return {
    category_key: "personal.dni",
    title: null,
    subject: null,
    state: "pending",
    expires_on: null,
    archived_at: null,
    ...overrides,
  };
}

const DOCUMENTS: DocumentListDocument[] = [
  doc({ id: "no-expiry", category_key: "other.other", subject: "Papeles" }),
  doc({
    id: "dni-ok",
    category_key: "personal.dni",
    expires_on: "2027-06-01",
  }),
  doc({
    id: "car-insurance",
    category_key: "vehicle.insurance",
    subject: "Coche de Ana",
    expires_on: "2027-01-15",
  }),
  doc({
    id: "car-itv",
    category_key: "vehicle.inspection",
    subject: "Coche de Luis",
    expires_on: "2026-12-05",
  }),
  doc({
    id: "home-insurance",
    category_key: "home.insurance",
    expires_on: "2026-12-20",
  }),
  doc({
    id: "archived",
    category_key: "personal.passport",
    expires_on: "2026-12-25",
    archived_at: "2026-12-01T00:00:00.000Z",
  }),
  doc({
    id: "dni-due",
    category_key: "personal.dni",
    expires_on: "2026-12-25",
  }),
];

function codes(): string | null {
  try {
    listDocuments(
      [doc({ id: "x", category_key: "nope.nope" })],
      { today: TODAY },
    );
    return null;
  } catch (error) {
    if (error instanceof CategoryNotFoundError) return error.code;
    if (error instanceof DocumentsDomainError) return error.code;
    throw error;
  }
}

function codeOf(run: () => unknown): string | null {
  try {
    run();
    return null;
  } catch (error) {
    if (error instanceof CategoryNotFoundError) return error.code;
    if (error instanceof DocumentsDomainError) return error.code;
    throw error;
  }
}

describe("documents list projection", () => {
  it("orders by expiry ascending, expired first and no-expiry last, hiding archived by default", () => {
    const result = listDocuments(DOCUMENTS, { today: TODAY, locale: "en" });
    expect(result.map((item) => item.document.id)).toEqual([
      "car-itv",
      "home-insurance",
      "dni-due",
      "car-insurance",
      "dni-ok",
      "no-expiry",
    ]);
    expect(result.find((item) => item.document.id === "home-insurance")?.expiry).toEqual({
      expires_on: "2026-12-20",
      days_left: 0,
      expiry_status: "due_7",
      band_days: 7,
    });
    expect(result.find((item) => item.document.id === "car-itv")?.expiry.expiry_status).toBe(
      "expired",
    );
    expect(result.find((item) => item.document.id === "no-expiry")?.expiry.expiry_status).toBe(
      "none",
    );
  });

  it("includes archived documents only when asked", () => {
    const result = listDocuments(DOCUMENTS, {
      today: TODAY,
      include_archived: true,
      category_key: "personal.passport",
    });
    expect(result.map((item) => item.document.id)).toEqual(["archived"]);
  });

  it("sorts by category: group order, then category sort_order, then expiry", () => {
    const result = listDocuments(DOCUMENTS, {
      today: TODAY,
      locale: "en",
      sort: "category",
    });
    expect(result.map((item) => item.document.id)).toEqual([
      "dni-due",
      "dni-ok",
      "home-insurance",
      "car-itv",
      "car-insurance",
      "no-expiry",
    ]);
    expect(result.map((item) => item.category.label)).toEqual([
      "Identity card",
      "Identity card",
      "Home insurance",
      "Vehicle inspection",
      "Vehicle insurance",
      "Other",
    ]);
  });

  it("projects translated category, group and expiry labels", () => {
    const result = listDocuments(DOCUMENTS, {
      today: TODAY,
      locale: "es-ES",
      category_key: "vehicle.insurance",
    });
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({
      document: { id: "car-insurance" },
      category: { key: "vehicle.insurance", group_key: "vehicle", label: "Seguro de vehículo" },
      group: { key: "vehicle", label: "Vehículo" },
      expiry: {
        expires_on: "2027-01-15",
        days_left: 26,
        expiry_status: "due_30",
        band_days: 30,
      },
      expiry_label: "Caduca en 26 días",
      band_label: "≤ 30 días",
    });
  });

  it("filters by category and rejects an unknown category", () => {
    const result = listDocuments(DOCUMENTS, {
      today: TODAY,
      category_key: "vehicle.insurance",
    });
    expect(result.map((item) => item.document.id)).toEqual(["car-insurance"]);
    expect(codeOf(() => listDocuments(DOCUMENTS, { today: TODAY, category_key: "nope.nope" }))).toBe(
      "category_not_found",
    );
    expect(codes()).toBe("category_not_found");
  });

  it("filters by group key or by the list of its categories", () => {
    const byGroup = listDocuments(DOCUMENTS, { today: TODAY, group_key: "vehicle" });
    expect(byGroup.map((item) => item.document.id)).toEqual(["car-itv", "car-insurance"]);
    const byCategories = listDocuments(DOCUMENTS, {
      today: TODAY,
      group_key: ["vehicle.inspection", "vehicle.insurance"],
    });
    expect(byCategories.map((item) => item.document.id)).toEqual(["car-itv", "car-insurance"]);
    const empty = listDocuments(DOCUMENTS, { today: TODAY, group_key: "home", q: "pasaporte" });
    expect(empty).toEqual([]);
  });

  it("searches title, subject and the translated category name, case and accents aside", () => {
    const withTitle = [
      ...DOCUMENTS,
      doc({
        id: "title-doc",
        category_key: "personal.passport",
        title: "Pasaporte de verano",
        subject: "Marta",
        expires_on: "2028-01-01",
      }),
    ];
    const byTitle = listDocuments(withTitle, { today: TODAY, q: "pasaporte de verano" });
    expect(byTitle.map((item) => item.document.id)).toEqual(["title-doc"]);
    const bySubjectName = listDocuments(withTitle, { today: TODAY, q: "marta" });
    expect(bySubjectName.map((item) => item.document.id)).toEqual(["title-doc"]);
    const bySubject = listDocuments(DOCUMENTS, { today: TODAY, q: "coche de ana" });
    expect(bySubject.map((item) => item.document.id)).toEqual(["car-insurance"]);
    const byCategoryEs = listDocuments(DOCUMENTS, {
      today: TODAY,
      locale: "es",
      q: "SEGURO DE VEHICULO",
    });
    expect(byCategoryEs.map((item) => item.document.id)).toEqual(["car-insurance"]);
    const byCategoryItv = listDocuments(DOCUMENTS, {
      today: TODAY,
      locale: "es",
      q: "itv",
    });
    expect(byCategoryItv.map((item) => item.document.id)).toEqual(["car-itv"]);
    const byCategoryEn = listDocuments(DOCUMENTS, {
      today: TODAY,
      locale: "en",
      q: "identity card",
    });
    expect(byCategoryEn.map((item) => item.document.id)).toEqual(["dni-due", "dni-ok"]);
  });

  it("filters by state and expiry status including the visual bands", () => {
    expect(
      listDocuments(DOCUMENTS, { today: TODAY, state: "in_progress" }),
    ).toEqual([]);
    const due30 = listDocuments(DOCUMENTS, { today: TODAY, expiry_status: "due_30" });
    expect(due30.map((item) => item.document.id)).toEqual(["car-insurance"]);
    const multi = listDocuments(DOCUMENTS, {
      today: TODAY,
      expiry_status: ["expired", "due_7"],
    });
    expect(multi.map((item) => item.document.id)).toEqual(["car-itv", "home-insurance", "dni-due"]);
  });
});
