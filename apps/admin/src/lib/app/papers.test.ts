import { beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentsDomainError } from "@027apps/papers/errors.js";
import type { DocumentSummary } from "@027apps/papers/service.js";
import type { PanelUser } from "@/lib/panel-guard";

const mocks = vi.hoisted(() => ({
  documentsDeps: vi.fn(),
  moduleScopes: vi.fn(),
  listDocumentSummaries: vi.fn(),
  listHolders: vi.fn(),
  isDocumentEventLinkAvailable: vi.fn(),
  instanceToday: vi.fn(),
  getDefaultDocumentVisibility: vi.fn(),
  getDocumentDetail: vi.fn(),
  listRenewalHistory: vi.fn(),
  createDocument: vi.fn(),
  updateDocument: vi.fn(),
  deleteDocument: vi.fn(),
  applyRenewalAction: vi.fn(),
  archiveDocument: vi.fn(),
  enableDocumentAlerts: vi.fn(),
  disableDocumentAlerts: vi.fn(),
  db: { query: vi.fn() },
  withTransaction: vi.fn(),
}));

vi.mock("@/lib/papers", () => ({
  documentsDeps: mocks.documentsDeps,
  revealDocumentNumberForUser: vi.fn(),
}));

vi.mock("@027apps/papers/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/papers/service.js")>()),
  listDocumentSummaries: mocks.listDocumentSummaries,
  getDocumentDetail: mocks.getDocumentDetail,
  listRenewalHistory: mocks.listRenewalHistory,
  instanceToday: mocks.instanceToday,
  isDocumentEventLinkAvailable: mocks.isDocumentEventLinkAvailable,
  getDefaultDocumentVisibility: mocks.getDefaultDocumentVisibility,
  createDocument: mocks.createDocument,
  updateDocument: mocks.updateDocument,
  deleteDocument: mocks.deleteDocument,
  applyRenewalAction: mocks.applyRenewalAction,
  archiveDocument: mocks.archiveDocument,
  enableDocumentAlerts: mocks.enableDocumentAlerts,
  disableDocumentAlerts: mocks.disableDocumentAlerts,
}));

vi.mock("@027apps/papers/holders.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/papers/holders.js")>()),
  listHolders: mocks.listHolders,
}));

import {
  archivePaper,
  createPaper,
  deletePaper,
  loadPaperCreateForm,
  loadPaperDetail,
  loadPaperEditForm,
  loadPaperList,
  renewPaper,
  setPaperAlerts,
  updatePaper,
} from "./papers";

const USER: PanelUser = {
  id: "33333333-3333-4333-8333-333333333333",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user",
  locale: "es",
  theme: "system",
};
const CALLER = { kind: "session", userId: USER.id, role: "user" };
const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const OTHER = "22222222-2222-4222-8222-222222222222";
const TODAY = "2026-12-20";
const SCOPES = ["papers:read", "papers:read_write"];

function summary(overrides: Partial<DocumentSummary> & { id: string }): DocumentSummary {
  return {
    holder_id: "44444444-4444-4444-8444-444444444444",
    holder_name: "Ana",
    category_key: "personal.dni",
    subject: null,
    issuer: null,
    number_last4: null,
    issued_on: null,
    expires_on: null,
    state: "pending",
    visibility: "household",
    archived_at: null,
    renewed_at: null,
    alerts_enabled: false,
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

const DUE_SOON = summary({
  id: DOCUMENT,
  category_key: "vehicle.insurance",
  subject: "Coche",
  expires_on: "2026-12-25",
  number_last4: "1234",
  alerts_enabled: true,
  state: "in_progress",
});
const PERSONAL = summary({
  id: OTHER,
  category_key: "personal.dni",
  expires_on: "2027-03-01",
});
const NO_EXPIRY = summary({
  id: "55555555-5555-4555-8555-555555555555",
  category_key: "other.other",
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.moduleScopes.mockResolvedValue(SCOPES);
  mocks.documentsDeps.mockResolvedValue({
    door: { moduleScopes: mocks.moduleScopes },
    documents: { db: mocks.db, withTransaction: mocks.withTransaction },
    auth: vi.fn(),
    userId: vi.fn(),
  });
  mocks.listDocumentSummaries.mockResolvedValue([DUE_SOON, PERSONAL, NO_EXPIRY]);
  mocks.listHolders.mockResolvedValue([
    {
      id: "44444444-4444-4444-8444-444444444444",
      display_name: "Ana",
      user_id: USER.id,
      archived_at: null,
      document_count: 2,
    },
  ]);
  mocks.isDocumentEventLinkAvailable.mockResolvedValue(false);
  mocks.instanceToday.mockResolvedValue(TODAY);
  mocks.getDefaultDocumentVisibility.mockResolvedValue("household");
  mocks.listRenewalHistory.mockResolvedValue([]);
  mocks.createDocument.mockResolvedValue({ document: DUE_SOON, event_link: null });
  mocks.updateDocument.mockResolvedValue({ document: DUE_SOON, event_link: null });
  mocks.enableDocumentAlerts.mockResolvedValue({ document: DUE_SOON, event_link: null });
  mocks.disableDocumentAlerts.mockResolvedValue({ document: DUE_SOON, event_link: null });
});

describe("papers module gate in the PWA", () => {
  it("denies every loader and write when the member has no papers grant", async () => {
    mocks.moduleScopes.mockResolvedValue(null);
    await expect(loadPaperList(USER, "es", { sort: "expiry", include_archived: false })).resolves.toBeNull();
    await expect(loadPaperDetail(USER, "es", DOCUMENT)).resolves.toBeNull();
    await expect(loadPaperCreateForm(USER, "es")).resolves.toBeNull();
    await expect(loadPaperEditForm(USER, "es", DOCUMENT)).resolves.toBeNull();
    await expect(createPaper(USER, "es", { holder_id: "h", category_key: "personal.dni" })).rejects.toMatchObject({
      code: "forbidden",
    });
    expect(mocks.listDocumentSummaries).not.toHaveBeenCalled();
    expect(mocks.createDocument).not.toHaveBeenCalled();
  });

  it("denies writes with a read-only scope", async () => {
    mocks.moduleScopes.mockResolvedValue(["papers:read"]);
    await expect(
      createPaper(USER, "es", { holder_id: "h", category_key: "personal.dni" }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(updatePaper(USER, "es", DOCUMENT, { subject: "x" })).rejects.toMatchObject({
      code: "forbidden",
    });
    expect(mocks.moduleScopes).toHaveBeenCalledWith(CALLER, "papers");
    expect(mocks.updateDocument).not.toHaveBeenCalled();
  });
});

describe("loadPaperList", () => {
  it("lists rows ordered by expiry, computes the due-soon window and never leaks the full number", async () => {
    const data = await loadPaperList(USER, "es", {
      sort: "expiry",
      include_archived: false,
    });

    expect(data).not.toBeNull();
    expect(mocks.listDocumentSummaries).toHaveBeenCalledWith(
      expect.objectContaining({ caller: CALLER, locale: "es" }),
      USER.id,
    );
    expect(data!.today).toBe(TODAY);
    expect(data!.rows.map((row) => row.id)).toEqual([
      DOCUMENT,
      OTHER,
      NO_EXPIRY.id,
    ]);
    expect(data!.rows[0]).toMatchObject({
      categoryLabel: "Seguro de vehículo",
      categoryColor: "rose",
      categoryIcon: "shield",
      groupLabel: "Vehículo",
      groupColor: "indigo",
      groupIcon: "car",
      subject: "Coche",
      holderName: "Ana",
      state: "in_progress",
      numberLast4: "1234",
      alertsEnabled: true,
      expiry: { days_left: 5, expiry_status: "due_7" },
    });
    expect(data!.rows[0]?.numberLast4).not.toContain("12345678Z");
    expect(data!.dueSoon).toHaveLength(1);
    expect(data!.dueSoon[0]).toMatchObject({
      id: DOCUMENT,
      categoryLabel: "Seguro de vehículo",
      categoryColor: "rose",
      categoryIcon: "shield",
      expiry: { days_left: 5 },
    });
    expect(data!.available).toBe(false);
  });

  it("sorts by the closed category order and applies category, group, state and expiry filters", async () => {
    const sorted = await loadPaperList(USER, "es", {
      sort: "category",
      include_archived: false,
    });
    expect(sorted!.rows.map((row) => row.id)).toEqual([
      OTHER,
      DOCUMENT,
      NO_EXPIRY.id,
    ]);

    const filtered = await loadPaperList(USER, "es", {
      sort: "expiry",
      include_archived: false,
      category_key: "vehicle.insurance",
      group_key: "vehicle",
      state: "in_progress",
      expiry_status: "due_7",
      q: "seguro",
    });
    expect(filtered!.rows.map((row) => row.id)).toEqual([DOCUMENT]);
    // The due-soon block is computed from every visible document, not the filter.
    expect(filtered!.dueSoon).toHaveLength(1);
  });

  it("reports an unknown category or group as a filter error without listing", async () => {
    const badCategory = await loadPaperList(USER, "es", {
      sort: "expiry",
      include_archived: false,
      category_key: "personal.nope",
    });
    expect(badCategory).toMatchObject({
      rows: [],
      filterError: "category_not_found",
    });

    const badGroup = await loadPaperList(USER, "es", {
      sort: "expiry",
      include_archived: false,
      group_key: "nope",
    });
    expect(badGroup).toMatchObject({ rows: [], filterError: "category_not_found" });
  });

  it("falls back to no holders and no event port when those probes fail", async () => {
    mocks.listHolders.mockRejectedValue(new Error("no holders"));
    mocks.isDocumentEventLinkAvailable.mockRejectedValue(new Error("no bridge"));
    const data = await loadPaperList(USER, "es", { sort: "expiry", include_archived: false });
    expect(data!.holders).toEqual([]);
    expect(data!.available).toBe(false);
  });
});

describe("loadPaperDetail", () => {
  it("rejects malformed and missing documents without calling the service", async () => {
    await expect(loadPaperDetail(USER, "es", "not-a-uuid")).resolves.toBeNull();
    expect(mocks.getDocumentDetail).not.toHaveBeenCalled();

    mocks.getDocumentDetail.mockRejectedValueOnce(
      new DocumentsDomainError("not_found", "Document not found"),
    );
    await expect(loadPaperDetail(USER, "es", DOCUMENT)).resolves.toBeNull();
  });

  it("returns the presented document, the link view and the renewal history", async () => {
    const cycles = [
      {
        id: "cycle-1",
        document_id: DOCUMENT,
        expires_before: "2026-12-25",
        expires_after: null,
        started_on: "2026-12-01",
        finished_on: null,
        actor_id: USER.id,
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ];
    mocks.listRenewalHistory.mockResolvedValue(cycles);
    mocks.getDocumentDetail.mockResolvedValue({
      document: DUE_SOON,
      event_link: {
        status: "linked",
        synced_expires_on: "2026-12-25",
        last_error: null,
        dismissed_at: null,
        removal_requested_at: null,
      },
    });

    const data = await loadPaperDetail(USER, "es", DOCUMENT);

    expect(data).toMatchObject({
      view: {
        id: DOCUMENT,
        category_label: "Seguro de vehículo",
        group_label: "Vehículo",
        days_left: 5,
        expiry_status: "due_7",
        number_last4: "1234",
      },
      link: { status: "linked" },
      cycles,
      today: TODAY,
    });
    expect(JSON.stringify(data)).not.toContain("12345678Z");
  });
});

describe("loadPaperCreateForm and loadPaperEditForm", () => {
  it("returns holders, default visibility and availability for the create form", async () => {
    mocks.isDocumentEventLinkAvailable.mockResolvedValue(true);
    mocks.getDefaultDocumentVisibility.mockResolvedValue("private");
    const data = await loadPaperCreateForm(USER, "es");
    expect(data).toEqual({
      holders: [expect.objectContaining({ display_name: "Ana" })],
      available: true,
      defaultVisibility: "private",
    });
  });

  it("falls back to household visibility when the setting cannot be read", async () => {
    mocks.getDefaultDocumentVisibility.mockRejectedValue(new Error("boom"));
    const data = await loadPaperCreateForm(USER, "es");
    expect(data!.defaultVisibility).toBe("household");
  });

  it("returns the edited document and event availability, or null when missing", async () => {
    mocks.isDocumentEventLinkAvailable.mockResolvedValue(true);
    mocks.getDocumentDetail.mockResolvedValue({ document: DUE_SOON, event_link: null });
    const data = await loadPaperEditForm(USER, "es", DOCUMENT);
    expect(data).toMatchObject({
      available: true,
      view: { id: DOCUMENT, category_label: "Seguro de vehículo" },
    });

    mocks.getDocumentDetail.mockRejectedValueOnce(
      new DocumentsDomainError("not_found", "Document not found"),
    );
    await expect(loadPaperEditForm(USER, "es", DOCUMENT)).resolves.toBeNull();
    await expect(loadPaperEditForm(USER, "es", "not-a-uuid")).resolves.toBeNull();
  });
});

describe("paper writes in the PWA", () => {
  it("forwards the caller and locale to the same module use cases", async () => {
    const created = await createPaper(USER, "es", {
      holder_id: "44444444-4444-4444-8444-444444444444",
      category_key: "personal.dni",
      alerts_enabled: true,
    });
    expect(created).toEqual({ id: DOCUMENT });
    expect(mocks.createDocument).toHaveBeenCalledWith(
      expect.objectContaining({ caller: CALLER, locale: "es" }),
      USER.id,
      expect.objectContaining({
        category_key: "personal.dni",
        alerts_enabled: true,
        locale: "es",
      }),
    );

    await updatePaper(USER, "es", DOCUMENT, { subject: "nuevo" });
    expect(mocks.updateDocument).toHaveBeenCalledWith(
      expect.objectContaining({ caller: CALLER, locale: "es" }),
      USER.id,
      DOCUMENT,
      expect.objectContaining({ subject: "nuevo", locale: "es" }),
    );

    await deletePaper(USER, DOCUMENT);
    expect(mocks.deleteDocument).toHaveBeenCalledWith(
      expect.objectContaining({ caller: CALLER }),
      USER.id,
      DOCUMENT,
    );

    await renewPaper(USER, DOCUMENT, { action: "finish", expires_on: "2036-12-25" });
    expect(mocks.applyRenewalAction).toHaveBeenCalledWith(
      expect.objectContaining({ caller: CALLER }),
      USER.id,
      DOCUMENT,
      { action: "finish", expires_on: "2036-12-25" },
    );

    await archivePaper(USER, DOCUMENT, true);
    expect(mocks.archiveDocument).toHaveBeenCalledWith(
      expect.objectContaining({ caller: CALLER }),
      USER.id,
      DOCUMENT,
      true,
    );
  });

  it("enables and disables alerts through the bridge with the request locale", async () => {
    await setPaperAlerts(USER, "es", DOCUMENT, true);
    expect(mocks.enableDocumentAlerts).toHaveBeenCalledWith(
      expect.objectContaining({ caller: CALLER, locale: "es" }),
      USER.id,
      DOCUMENT,
      { locale: "es" },
    );

    await setPaperAlerts(USER, "es", DOCUMENT, false);
    expect(mocks.disableDocumentAlerts).toHaveBeenCalledWith(
      expect.objectContaining({ caller: CALLER, locale: "es" }),
      USER.id,
      DOCUMENT,
    );
  });
});
