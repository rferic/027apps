import { beforeEach, describe, expect, it, vi } from "vitest";
import { DocumentsDomainError } from "@027apps/papers/errors.js";

const mocks = vi.hoisted(() => ({
  refresh: vi.fn(),
  redirect: vi.fn((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  }),
  requireAppSession: vi.fn(),
  appWriteBlock: vi.fn(),
  requestLocale: vi.fn(),
  reveal: vi.fn(),
  createPaper: vi.fn(),
  updatePaper: vi.fn(),
  deletePaper: vi.fn(),
  renewPaper: vi.fn(),
  archivePaper: vi.fn(),
  setPaperAlerts: vi.fn(),
}));

vi.mock("next/cache", () => ({ refresh: mocks.refresh }));
vi.mock("next/navigation", () => ({ redirect: (url: string) => mocks.redirect(url) }));
vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: mocks.requestLocale }));
vi.mock("@/lib/papers", () => ({ revealDocumentNumberForUser: mocks.reveal }));
vi.mock("@/lib/app/papers", () => ({
  createPaper: mocks.createPaper,
  updatePaper: mocks.updatePaper,
  deletePaper: mocks.deletePaper,
  renewPaper: mocks.renewPaper,
  archivePaper: mocks.archivePaper,
  setPaperAlerts: mocks.setPaperAlerts,
}));

import {
  archiveDocumentAction,
  createDocumentAction,
  deleteDocumentAction,
  renewDocumentAction,
  revealDocumentNumberAction,
  setPaperAlertsAction,
  updateDocumentAction,
  type PaperActionState,
} from "./actions";

const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const USER = { id: "33333333-3333-4333-8333-333333333333" };
const INITIAL: PaperActionState = { status: "idle" };

function form(fields: Record<string, string>, checks: string[] = []): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  for (const key of checks) data.set(key, "true");
  return data;
}

function createForm(overrides: Record<string, string> = {}, checks: string[] = []): FormData {
  return form(
    {
      category_key: "personal.dni",
      subject: "",
      issuer: "",
      number: "",
      issued_on: "",
      expires_on: "",
      visibility: "household",
      ...overrides,
    },
    checks,
  );
}

function updateForm(overrides: Record<string, string> = {}, checks: string[] = []): FormData {
  return form(
    {
      document: DOCUMENT,
      category_key: "personal.dni",
      title: "",
      subject: "Pasaporte",
      issuer: "Gobierno",
      number: "",
      issued_on: "2026-01-01",
      expires_on: "2030-01-01",
      visibility: "household",
      ...overrides,
    },
    checks,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.redirect.mockImplementation((url: string) => {
    throw new Error(`NEXT_REDIRECT:${url}`);
  });
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.requestLocale.mockResolvedValue("es");
  mocks.reveal.mockResolvedValue({ ok: true, number: "12345678Z" });
  mocks.createPaper.mockResolvedValue({ id: DOCUMENT });
  mocks.updatePaper.mockResolvedValue({ id: DOCUMENT });
  mocks.deletePaper.mockResolvedValue(undefined);
  mocks.renewPaper.mockResolvedValue(undefined);
  mocks.archivePaper.mockResolvedValue(undefined);
  mocks.setPaperAlerts.mockResolvedValue(undefined);
});

describe("PWA reveal number action", () => {
  it("requires the session and rejects malformed ids before revealing", async () => {
    await expect(revealDocumentNumberAction("not-a-uuid")).resolves.toEqual({
      ok: false,
      code: "not_found",
    });
    expect(mocks.requireAppSession).toHaveBeenCalledTimes(1);
    expect(mocks.reveal).not.toHaveBeenCalled();
  });

  it("reveals for the session user through the shared helper", async () => {
    await expect(revealDocumentNumberAction(DOCUMENT)).resolves.toEqual({
      ok: true,
      number: "12345678Z",
    });
    expect(mocks.reveal).toHaveBeenCalledWith(USER.id, DOCUMENT);
  });
});

describe("createDocumentAction", () => {
  it("does not write while the instance is in maintenance or the budget is spent", async () => {
    mocks.appWriteBlock.mockResolvedValueOnce("maintenance");
    await expect(createDocumentAction(INITIAL, createForm())).resolves.toEqual({
      status: "error",
      failure: "maintenance",
    });
    mocks.appWriteBlock.mockResolvedValueOnce("rate_limited");
    await expect(createDocumentAction(INITIAL, createForm())).resolves.toEqual({
      status: "error",
      failure: "rate_limited",
    });
    expect(mocks.createPaper).not.toHaveBeenCalled();
  });

  it("requires a category and calendar dates before calling the service", async () => {
    await expect(
      createDocumentAction(INITIAL, createForm({ category_key: "" })),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });
    await expect(
      createDocumentAction(INITIAL, createForm({ expires_on: "2026-02-31" })),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.createPaper).not.toHaveBeenCalled();
  });

  it("creates with empty fields as null, optional alerts, and opens the new detail", async () => {
    await expect(
      createDocumentAction(
        INITIAL,
        form(
          {
            category_key: "personal.passport",
            title: "Pasaporte de Ana",
            subject: "Pasaporte",
            issuer: " ",
            number: " 12345678Z ",
            issued_on: "2026-01-01",
            expires_on: "2036-01-01",
            visibility: "private",
          },
          ["alerts_field", "alerts_enabled"],
        ),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/papers/${DOCUMENT}`);

    expect(mocks.createPaper).toHaveBeenCalledWith(USER, "es", {
      category_key: "personal.passport",
      title: "Pasaporte de Ana",
      subject: "Pasaporte",
      issuer: null,
      number: "12345678Z",
      issued_on: "2026-01-01",
      expires_on: "2036-01-01",
      alerts_enabled: true,
    });
  });

  it("sends alert_days parsed from the hidden field and rejects malformed lists", async () => {
    await expect(
      createDocumentAction(
        INITIAL,
        form({ ...createFormBody(), alert_days: "14, 60, 30" }, ["alerts_field", "alerts_enabled"]),
      ),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/papers/${DOCUMENT}`);
    expect(mocks.createPaper).toHaveBeenLastCalledWith(
      USER,
      "es",
      expect.objectContaining({ alert_days: [14, 60, 30], alerts_enabled: true }),
    );

    mocks.createPaper.mockClear();
    await expect(
      createDocumentAction(INITIAL, form({ ...createFormBody(), alert_days: "60,x" })),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.createPaper).not.toHaveBeenCalled();
  });

  it("omits alerts_enabled when the switch was not offered and maps domain errors", async () => {
    await expect(createDocumentAction(INITIAL, createForm())).rejects.toThrow("NEXT_REDIRECT");
    const input = mocks.createPaper.mock.calls[0]?.[2] as Record<string, unknown>;
    expect(input).not.toHaveProperty("alerts_enabled");
    expect(input.issued_on).toBeNull();
    expect(input.expires_on).toBeNull();
    expect(input.number).toBeNull();

    mocks.createPaper.mockRejectedValueOnce(
      new DocumentsDomainError("alerts_require_expiry", "no expiry"),
    );
    await expect(
      createDocumentAction(INITIAL, form(createFormBody(), ["alerts_field", "alerts_enabled"])),
    ).resolves.toEqual({ status: "error", failure: "alerts_require_expiry" });

    mocks.createPaper.mockRejectedValueOnce(new Error("boom"));
    await expect(createDocumentAction(INITIAL, createForm())).resolves.toEqual({
      status: "error",
      failure: "failed",
    });
  });
});

function createFormBody(): Record<string, string> {
  return {
    category_key: "personal.dni",
    title: "",
    subject: "",
    issuer: "",
    number: "",
    issued_on: "",
    expires_on: "",
    visibility: "household",
  };
}

describe("updateDocumentAction", () => {
  it("keeps the number when empty, clears dates with empty strings and redirects to the detail", async () => {
    await expect(
      updateDocumentAction(INITIAL, updateForm({ expires_on: "", subject: " " })),
    ).rejects.toThrow(`NEXT_REDIRECT:/app/papers/${DOCUMENT}`);

    expect(mocks.updatePaper).toHaveBeenCalledWith(USER, "es", DOCUMENT, {
      category_key: "personal.dni",
      title: null,
      subject: null,
      issuer: "Gobierno",
      issued_on: "2026-01-01",
      expires_on: null,
    });
  });

  it("removes the number and sends the alerts switch only when the form offered it", async () => {
    await expect(
      updateDocumentAction(
        INITIAL,
        updateForm({ number: "ignored" }, ["remove_number", "alerts_field"]),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.updatePaper).toHaveBeenLastCalledWith(
      USER,
      "es",
      DOCUMENT,
      expect.objectContaining({ number: null, alerts_enabled: false }),
    );

    await expect(
      updateDocumentAction(INITIAL, updateForm({ number: " 999 " }, ["alerts_field", "alerts_enabled"])),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.updatePaper).toHaveBeenLastCalledWith(
      USER,
      "es",
      DOCUMENT,
      expect.objectContaining({ number: "999", alerts_enabled: true }),
    );
  });

  it("sends alert_days on edit only when the form carries it", async () => {
    await expect(
      updateDocumentAction(
        INITIAL,
        updateForm({ alert_days: "90,7" }, ["alerts_field", "alerts_enabled"]),
      ),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.updatePaper).toHaveBeenLastCalledWith(
      USER,
      "es",
      DOCUMENT,
      expect.objectContaining({ alert_days: [90, 7] }),
    );

    mocks.updatePaper.mockClear();
    await expect(updateDocumentAction(INITIAL, updateForm())).rejects.toThrow("NEXT_REDIRECT");
    const input = mocks.updatePaper.mock.calls[0]?.[3] as Record<string, unknown>;
    expect(input).not.toHaveProperty("alert_days");
  });

  it("refuses a malformed id and ignores any legacy visibility field", async () => {
    await expect(
      updateDocumentAction(INITIAL, updateForm({ document: "bad" })),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });
    mocks.updatePaper.mockClear();
    await expect(
      updateDocumentAction(INITIAL, updateForm({ visibility: "household" })),
    ).rejects.toThrow("NEXT_REDIRECT");
    expect(mocks.updatePaper).toHaveBeenCalledWith(
      USER,
      "es",
      DOCUMENT,
      expect.not.objectContaining({ visibility: expect.anything() }),
    );
    mocks.updatePaper.mockClear();
    mocks.updatePaper.mockRejectedValueOnce(
      new DocumentsDomainError("event_link_sync_failed", "remove failed"),
    );
    await expect(updateDocumentAction(INITIAL, updateForm())).resolves.toEqual({
      status: "error",
      failure: "event_link_sync_failed",
    });
    expect(mocks.updatePaper).toHaveBeenCalledTimes(1);
  });
});

describe("deleteDocumentAction", () => {
  it("deletes through the use case and returns to the list", async () => {
    await expect(
      deleteDocumentAction(INITIAL, form({ document: DOCUMENT })),
    ).rejects.toThrow("NEXT_REDIRECT:/app/papers");
    expect(mocks.deletePaper).toHaveBeenCalledWith(USER, DOCUMENT);
  });

  it("does not delete without a session or with a malformed id", async () => {
    mocks.requireAppSession.mockRejectedValueOnce(new Error("NEXT_REDIRECT:/login"));
    await expect(deleteDocumentAction(INITIAL, form({ document: DOCUMENT }))).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.deletePaper).not.toHaveBeenCalled();

    await expect(deleteDocumentAction(INITIAL, form({ document: "nope" }))).resolves.toEqual({
      status: "error",
      failure: "validation_failed",
    });
  });
});

describe("renewDocumentAction", () => {
  it("starts, finishes and cancels through the renewal machine", async () => {
    await expect(
      renewDocumentAction(INITIAL, form({ document: DOCUMENT, action: "start" })),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.renewPaper).toHaveBeenLastCalledWith(USER, DOCUMENT, { action: "start" });

    await expect(
      renewDocumentAction(
        INITIAL,
        form({ document: DOCUMENT, action: "finish", expires_on: "2036-01-01" }),
      ),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.renewPaper).toHaveBeenLastCalledWith(USER, DOCUMENT, {
      action: "finish",
      expires_on: "2036-01-01",
    });

    await expect(
      renewDocumentAction(INITIAL, form({ document: DOCUMENT, action: "cancel" })),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.renewPaper).toHaveBeenLastCalledWith(USER, DOCUMENT, { action: "cancel" });
    expect(mocks.refresh).toHaveBeenCalledTimes(3);
  });

  it("passes a replacement number only when change mode is selected", async () => {
    await expect(
      renewDocumentAction(
        INITIAL,
        form({
          document: DOCUMENT,
          action: "finish",
          expires_on: "2036-01-01",
          number_mode: "change",
          number: " 4111 2222 ",
        }),
      ),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.renewPaper).toHaveBeenLastCalledWith(USER, DOCUMENT, {
      action: "finish",
      expires_on: "2036-01-01",
      number: "4111 2222",
    });

    await expect(
      renewDocumentAction(
        INITIAL,
        form({
          document: DOCUMENT,
          action: "finish",
          expires_on: "2036-01-01",
          number_mode: "change",
          number: "  ",
        }),
      ),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });

    await expect(
      renewDocumentAction(
        INITIAL,
        form({
          document: DOCUMENT,
          action: "finish",
          expires_on: "2036-01-01",
          number_mode: "keep",
          number: "ignored",
        }),
      ),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.renewPaper).toHaveBeenLastCalledWith(USER, DOCUMENT, {
      action: "finish",
      expires_on: "2036-01-01",
    });
  });

  it("requires a date to finish and maps the domain refusal", async () => {
    await expect(
      renewDocumentAction(INITIAL, form({ document: DOCUMENT, action: "finish" })),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });
    await expect(
      renewDocumentAction(INITIAL, form({ document: DOCUMENT, action: "other" })),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.renewPaper).not.toHaveBeenCalled();

    mocks.renewPaper.mockRejectedValueOnce(
      new DocumentsDomainError("expiry_not_advanced", "earlier"),
    );
    await expect(
      renewDocumentAction(
        INITIAL,
        form({ document: DOCUMENT, action: "finish", expires_on: "2026-01-01" }),
      ),
    ).resolves.toEqual({ status: "error", failure: "expiry_not_advanced" });
    expect(mocks.refresh).not.toHaveBeenCalled();
  });
});

describe("archiveDocumentAction", () => {
  it("archives and unarchives without changing state and refreshes", async () => {
    await expect(
      archiveDocumentAction(INITIAL, form({ document: DOCUMENT, archived: "true" })),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.archivePaper).toHaveBeenLastCalledWith(USER, DOCUMENT, true);

    await expect(
      archiveDocumentAction(INITIAL, form({ document: DOCUMENT, archived: "false" })),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.archivePaper).toHaveBeenLastCalledWith(USER, DOCUMENT, false);

    await expect(
      archiveDocumentAction(INITIAL, form({ document: DOCUMENT, archived: "maybe" })),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
  });
});

describe("setPaperAlertsAction", () => {
  it("turns alerts on and off with the request locale and refreshes", async () => {
    await expect(
      setPaperAlertsAction(
        INITIAL,
        form({ document: DOCUMENT }, ["alerts_field", "alerts_enabled"]),
      ),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.setPaperAlerts).toHaveBeenLastCalledWith(USER, "es", DOCUMENT, { enabled: true });

    await expect(
      setPaperAlertsAction(INITIAL, form({ document: DOCUMENT }, ["alerts_field"])),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.setPaperAlerts).toHaveBeenLastCalledWith(USER, "es", DOCUMENT, { enabled: false });
    expect(mocks.refresh).toHaveBeenCalledTimes(2);
  });

  it("forwards alert_days from the detail alerts form and rejects malformed lists", async () => {
    await expect(
      setPaperAlertsAction(
        INITIAL,
        form({ document: DOCUMENT, alert_days: "60,30" }, ["alerts_field", "alerts_enabled"]),
      ),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.setPaperAlerts).toHaveBeenLastCalledWith(USER, "es", DOCUMENT, { enabled: true, alertDays: [60, 30] });

    await expect(
      setPaperAlertsAction(
        INITIAL,
        form({ document: DOCUMENT, alert_days: "" }, ["alerts_field", "alerts_enabled"]),
      ),
    ).resolves.toEqual({ status: "success" });
    expect(mocks.setPaperAlerts).toHaveBeenLastCalledWith(USER, "es", DOCUMENT, { enabled: true, alertDays: [] });

    mocks.setPaperAlerts.mockClear();
    await expect(
      setPaperAlertsAction(
        INITIAL,
        form({ document: DOCUMENT, alert_days: "abc" }, ["alerts_field", "alerts_enabled"]),
      ),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.setPaperAlerts).not.toHaveBeenCalled();
  });

  it("requires the alerts field and reports bridge errors", async () => {
    await expect(
      setPaperAlertsAction(INITIAL, form({ document: DOCUMENT }, ["alerts_enabled"])),
    ).resolves.toEqual({ status: "error", failure: "validation_failed" });
    expect(mocks.setPaperAlerts).not.toHaveBeenCalled();

    mocks.setPaperAlerts.mockRejectedValueOnce(
      new DocumentsDomainError("event_link_sync_failed", "remove failed"),
    );
    await expect(
      setPaperAlertsAction(
        INITIAL,
        form({ document: DOCUMENT }, ["alerts_field", "alerts_enabled"]),
      ),
    ).resolves.toEqual({ status: "error", failure: "event_link_sync_failed" });
  });
});
