import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requirePanel: vi.fn(),
  loadModuleDetail: vi.fn(),
  reveal: vi.fn(),
  documentsDeps: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`REDIRECT:${url}`);
  }),
  revalidatePath: vi.fn(),
  panelLocale: vi.fn(),
  db: { query: vi.fn(async () => ({ rows: [] })) },
  withTransaction: vi.fn(async (fn: (db: unknown) => Promise<unknown>) => fn(mocks.db)),
}));

const service = vi.hoisted(() => ({
  createDocument: vi.fn(),
  updateDocument: vi.fn(),
  deleteDocument: vi.fn(),
  applyRenewalAction: vi.fn(),
  archiveDocument: vi.fn(),
  enableDocumentAlerts: vi.fn(),
  disableDocumentAlerts: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => mocks.redirect(url),
}));
vi.mock("next/cache", () => ({
  revalidatePath: (path: string) => mocks.revalidatePath(path),
}));
vi.mock("@/lib/panel-guard", () => ({ requirePanel: mocks.requirePanel }));
vi.mock("@/lib/panel-modules", () => ({ loadModuleDetail: mocks.loadModuleDetail }));
vi.mock("@/lib/panel-locale", () => ({ panelLocale: mocks.panelLocale }));
vi.mock("@/lib/papers", () => ({
  revealDocumentNumberForUser: mocks.reveal,
  documentsDeps: mocks.documentsDeps,
}));
vi.mock("@027apps/papers/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/papers/service.js")>()),
  ...service,
}));
import { DocumentsDomainError } from "@027apps/papers/errors.js";
import {
  archiveDocumentAction,
  createDocumentAction,
  deleteDocumentAction,
  renewDocumentAction,
  revealPanelDocumentNumberAction,
  setDocumentAlertsAction,
  updateDocumentAction,
} from "./actions";

const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const USER = { id: "33333333-3333-4333-8333-333333333333" };
const ACTIVE = { ok: true, module: { state: "active" } };

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function documentSummary(id = DOCUMENT) {
  return {
    id,
    category_key: "personal.dni",
    subject: null,
    issuer: null,
    number_last4: null,
    issued_on: null,
    expires_on: null,
    state: "pending",
    archived_at: null,
    renewed_at: null,
    alerts_enabled: false,
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requirePanel.mockResolvedValue({ user: { ...USER, role: "admin" } });
  mocks.loadModuleDetail.mockResolvedValue(ACTIVE);
  mocks.reveal.mockResolvedValue({ ok: true, number: "12345678Z" });
  mocks.documentsDeps.mockResolvedValue({
    documents: { db: mocks.db, withTransaction: mocks.withTransaction },
  });
  mocks.panelLocale.mockReturnValue("es");
  service.createDocument.mockResolvedValue({
    document: documentSummary(),
    event_link: null,
  });
  service.updateDocument.mockResolvedValue({
    document: documentSummary(),
    event_link: null,
  });
  service.deleteDocument.mockResolvedValue({ id: DOCUMENT, pending_removal: false });
  service.applyRenewalAction.mockResolvedValue({
    document: { id: DOCUMENT, state: "in_progress", expires_on: "2026-12-31", renewed_at: null, archived_at: null },
    cycle: { id: "cycle-1" },
  });
  service.archiveDocument.mockResolvedValue({
    id: DOCUMENT,
    state: "pending",
    expires_on: null,
    renewed_at: null,
    archived_at: "2026-12-20T00:00:00.000Z",
    archived: true,
  });
  service.enableDocumentAlerts.mockResolvedValue({
    document: { ...documentSummary(), alerts_enabled: true },
    event_link: { status: "linked" },
  });
  service.disableDocumentAlerts.mockResolvedValue({
    document: documentSummary(),
    event_link: { status: "offered" },
  });
});

describe("panel reveal number action", () => {
  it("refuses a denied panel role and an inactive module without revealing", async () => {
    mocks.requirePanel.mockResolvedValueOnce({ denied: true, user: USER });
    await expect(revealPanelDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    mocks.loadModuleDetail.mockResolvedValueOnce({ ok: true, module: { state: "disabled" } });
    await expect(revealPanelDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    mocks.loadModuleDetail.mockResolvedValueOnce({ ok: false });
    await expect(revealPanelDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    expect(mocks.reveal).not.toHaveBeenCalled();
  });

  it("rejects malformed ids and reveals valid ones for the panel user", async () => {
    await expect(revealPanelDocumentNumberAction("bad")).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    expect(mocks.reveal).not.toHaveBeenCalled();

    await expect(revealPanelDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: true,
      number: "12345678Z",
    });
    expect(mocks.reveal).toHaveBeenCalledWith(USER.id, DOCUMENT);
  });
});

describe("panel document actions", () => {
  it("creates a document with the mandatory category and redirects to its detail", async () => {
    await expect(
      createDocumentAction(
        form({
          category_key: "personal.dni",
          title: " Pasaporte de Ana ",
          subject: " Ana ",
          expires_on: "2027-03-01",
          alerts_enabled: "true",
        }),
      ),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=created`);

    expect(service.createDocument).toHaveBeenCalledWith(
      expect.objectContaining({
        db: mocks.db,
        caller: { kind: "session", userId: USER.id, role: "admin" },
        locale: "es",
      }),
      USER.id,
      expect.objectContaining({
        category_key: "personal.dni",
        title: "Pasaporte de Ana",
        subject: "Ana",
        expires_on: "2027-03-01",
        alerts_enabled: true,
        locale: "es",
      }),
    );
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/panel/papers/papers");
    expect(mocks.revalidatePath).toHaveBeenCalledWith("/panel/papers");
  });

  it("sends false alerts when the create checkbox is absent and maps domain errors", async () => {
    await expect(
      createDocumentAction(form({ category_key: "personal.dni" })),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=created`);
    expect(service.createDocument).toHaveBeenCalledWith(
      expect.anything(),
      USER.id,
      expect.objectContaining({ alerts_enabled: false, subject: null, expires_on: null }),
    );

    mocks.revalidatePath.mockClear();
    service.createDocument.mockRejectedValueOnce(
      new DocumentsDomainError("alerts_require_expiry", "alerts require an expiry date"),
    );
    await expect(
      createDocumentAction(
        form({ category_key: "personal.dni", alerts_enabled: "true" }),
      ),
    ).rejects.toThrow("REDIRECT:/panel/papers/papers?new=1&error=alerts_require_expiry");
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });

  it("refuses a denied or inactive panel before calling the service", async () => {
    mocks.requirePanel.mockResolvedValueOnce({ denied: true, user: USER });
    await expect(
      createDocumentAction(form({ category_key: "personal.dni" })),
    ).rejects.toThrow("REDIRECT:/panel/papers/papers?new=1&error=forbidden");
    mocks.loadModuleDetail.mockResolvedValueOnce({ ok: true, module: { state: "disabled" } });
    await expect(
      createDocumentAction(form({ category_key: "personal.dni" })),
    ).rejects.toThrow("REDIRECT:/panel/papers/papers?new=1&error=unavailable");
    expect(service.createDocument).not.toHaveBeenCalled();
  });

  it("updates fields, only sends alerts when the switch is offered, and keeps a blank number", async () => {
    await expect(
      updateDocumentAction(
        form({
          document: DOCUMENT,
          category_key: "personal.passport",
          title: "Pasaporte",
          subject: "Ana",
          expires_on: "2027-03-01",
          number: "",
          alerts_field: "1",
          alerts_enabled: "true",
        }),
      ),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=updated`);
    expect(service.updateDocument).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "es" }),
      USER.id,
      DOCUMENT,
      expect.objectContaining({
        category_key: "personal.passport",
        title: "Pasaporte",
        subject: "Ana",
        expires_on: "2027-03-01",
        alerts_enabled: true,
      }),
    );
    const input = service.updateDocument.mock.calls[0]![3] as Record<string, unknown>;
    expect(input).not.toHaveProperty("number");

    service.updateDocument.mockClear();
    await expect(
      updateDocumentAction(
        form({
          document: DOCUMENT,
          subject: "Sin cambios",
          alerts_field: "1",
        }),
      ),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=updated`);
    const hidden = service.updateDocument.mock.calls[0]![3] as Record<string, unknown>;
    expect(hidden.alerts_enabled).toBe(false);

    service.updateDocument.mockClear();
    await expect(
      updateDocumentAction(form({ document: DOCUMENT, subject: "Sin aviso" })),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=updated`);
    expect(service.updateDocument.mock.calls[0]![3]).not.toHaveProperty("alerts_enabled");
  });

  it("passes alert_days on create, update and the alerts switch; malformed lists fail validation", async () => {
    await expect(
      createDocumentAction(
        form({ category_key: "personal.dni", alert_days: "90,14" }),
      ),
    ).rejects.toThrow("REDIRECT:");
    expect(service.createDocument).toHaveBeenLastCalledWith(
      expect.anything(),
      USER.id,
      expect.objectContaining({ alert_days: [90, 14] }),
    );

    service.updateDocument.mockClear();
    await expect(
      updateDocumentAction(form({ document: DOCUMENT, alert_days: "60,30,7" })),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=updated`);
    expect(service.updateDocument).toHaveBeenLastCalledWith(
      expect.anything(),
      USER.id,
      DOCUMENT,
      expect.objectContaining({ alert_days: [60, 30, 7] }),
    );

    service.enableDocumentAlerts.mockClear();
    await expect(
      setDocumentAlertsAction(
        form({ document: DOCUMENT, alerts_field: "1", alerts_enabled: "true", alert_days: "14,7" }),
      ),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=alerts_on`);
    expect(service.enableDocumentAlerts).toHaveBeenLastCalledWith(
      expect.anything(),
      USER.id,
      DOCUMENT,
      expect.objectContaining({ alert_days: [14, 7] }),
    );

    service.createDocument.mockClear();
    await expect(
      createDocumentAction(form({ category_key: "personal.dni", alert_days: "abc" })),
    ).rejects.toThrow("REDIRECT:/panel/papers/papers?new=1&error=validation_failed");
    expect(service.createDocument).not.toHaveBeenCalled();
  });

  it("maps update errors back to the edit form", async () => {
    service.updateDocument.mockRejectedValueOnce(
      new DocumentsDomainError("event_link_unavailable", "no events"),
    );
    await expect(updateDocumentAction(form({ document: DOCUMENT, subject: "X" }))).rejects.toThrow(
      `REDIRECT:/panel/papers/papers?edit=${DOCUMENT}&error=event_link_unavailable`,
    );
  });

  it("deletes a document and returns to the list or detail on failure", async () => {
    await expect(deleteDocumentAction(form({ document: DOCUMENT }))).rejects.toThrow(
      "REDIRECT:/panel/papers/papers?ok=deleted",
    );
    expect(service.deleteDocument).toHaveBeenCalledWith(
      expect.objectContaining({ db: mocks.db }),
      USER.id,
      DOCUMENT,
    );

    service.deleteDocument.mockRejectedValueOnce(
      new DocumentsDomainError("event_link_sync_failed", "could not remove"),
    );
    await expect(deleteDocumentAction(form({ document: DOCUMENT }))).rejects.toThrow(
      `REDIRECT:/panel/papers/papers?document=${DOCUMENT}&error=event_link_sync_failed`,
    );
  });

  it("applies renewal and archive actions to the detail page", async () => {
    await expect(
      renewDocumentAction(
        form({ document: DOCUMENT, action: "finish", expires_on: "2028-01-01" }),
      ),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=renewal`);
    expect(service.applyRenewalAction).toHaveBeenCalledWith(
      expect.anything(),
      USER.id,
      DOCUMENT,
      { action: "finish", expires_on: "2028-01-01" },
    );

    service.applyRenewalAction.mockClear();
    await expect(
      renewDocumentAction(
        form({
          document: DOCUMENT,
          action: "finish",
          expires_on: "2028-01-01",
          number_mode: "change",
          number: " 4111 2222 ",
        }),
      ),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=renewal`);
    expect(service.applyRenewalAction).toHaveBeenCalledWith(
      expect.anything(),
      USER.id,
      DOCUMENT,
      { action: "finish", expires_on: "2028-01-01", number: "4111 2222" },
    );

    service.applyRenewalAction.mockClear();
    await expect(
      renewDocumentAction(
        form({
          document: DOCUMENT,
          action: "finish",
          expires_on: "2028-01-01",
          number_mode: "change",
          number: "  ",
        }),
      ),
    ).rejects.toThrow(
      `REDIRECT:/panel/papers/papers?document=${DOCUMENT}&error=validation_failed`,
    );
    expect(service.applyRenewalAction).not.toHaveBeenCalled();

    await expect(
      archiveDocumentAction(form({ document: DOCUMENT, archived: "true" })),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=archived`);
    expect(service.archiveDocument).toHaveBeenCalledWith(expect.anything(), USER.id, DOCUMENT, true);

    service.applyRenewalAction.mockRejectedValueOnce(
      new DocumentsDomainError("expiry_not_advanced", "date must advance"),
    );
    await expect(
      renewDocumentAction(form({ document: DOCUMENT, action: "finish", expires_on: "2020-01-01" })),
    ).rejects.toThrow(
      `REDIRECT:/panel/papers/papers?document=${DOCUMENT}&error=expiry_not_advanced`,
    );
  });

  it("turns alerts on and off through the shared service", async () => {
    await expect(
      setDocumentAlertsAction(
        form({ document: DOCUMENT, alerts_field: "1", alerts_enabled: "true" }),
      ),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=alerts_on`);
    expect(service.enableDocumentAlerts).toHaveBeenCalledWith(
      expect.objectContaining({ locale: "es" }),
      USER.id,
      DOCUMENT,
      { locale: "es" },
    );

    await expect(
      setDocumentAlertsAction(form({ document: DOCUMENT, alerts_field: "1" })),
    ).rejects.toThrow(`REDIRECT:/panel/papers/papers?document=${DOCUMENT}&ok=alerts_off`);
    expect(service.disableDocumentAlerts).toHaveBeenCalledWith(
      expect.objectContaining({ db: mocks.db }),
      USER.id,
      DOCUMENT,
    );
  });
});
