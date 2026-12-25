import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { presentDocument } from "@027apps/papers/views.js";
import type { DocumentSummary } from "@027apps/papers/service.js";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadAppModules: vi.fn(),
  loadPaperEditForm: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/papers", () => ({ loadPaperEditForm: mocks.loadPaperEditForm }));
vi.mock("@/lib/app/icons", () => ({
  loadModuleIcon: async () => ({ color: "cyan", svg: null }),
}));
vi.mock("@/app/app/papers/actions", () => ({
  createDocumentAction: vi.fn(),
  updateDocumentAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => mocks.notFound(),
}));

import EditPaperPage from "./page";

const USER = {
  id: "33333333-3333-4333-8333-333333333333",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const TODAY = "2026-12-20";
const FORBIDDEN = /event|aviso|alert|notific|recordator|reminder/i;

function editData(
  overrides: { document?: Partial<DocumentSummary>; available?: boolean } = {},
) {
  const summary: DocumentSummary = {
    id: DOCUMENT,
    category_key: "personal.passport",
    title: "My passport",
    subject: "Ana",
    issuer: "Government",
    number_last4: "1234",
    issued_on: "2026-01-01",
    expires_on: "2036-01-01",
    state: "pending",
    archived_at: null,
    renewed_at: null,
    alerts_enabled: true,
    alert_days: [60, 30, 7],
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
    ...overrides.document,
  };
  return {
    view: presentDocument(summary, { locale: "en", today: TODAY }),
    available: overrides.available ?? false,
  };
}

function visible(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ");
}

async function render(id = DOCUMENT): Promise<string> {
  return renderToStaticMarkup(
    await EditPaperPage({ params: Promise.resolve({ id }) }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadPaperEditForm.mockResolvedValue(editData());
});

describe("/app/papers/[id]/edit", () => {
  it("prefills the metadata form without exposing the number or files", async () => {
    const html = await render();

    expect(html).toContain('data-document-form="edit"');
    expect(html).toContain("Edit document");
    expect(html).toContain('name="document"');
    expect(html).toContain(`value="${DOCUMENT}"`);
    expect(html).toContain("Passport");
    expect(html).toContain("My passport");
    expect(html).toContain('value="My passport"');
    expect(html).toContain('value="Ana"');
    expect(html).toContain('data-category-icon="passport"');
    expect(html).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*name="category_key")(?=[^>]*value="personal\.passport")[^>]*checked/);
    expect(html).toContain("Government");
    expect(html).toContain('value="2036-01-01"');
    expect(html).toContain('name="remove_number"');
    expect(html).toContain("Remove number");
    expect(html).toContain("Leave empty to keep the current number.");
    expect(html).toContain("Files are stored only on the Android app");
    expect(html).not.toContain("data-alerts-switch");
    expect(html).not.toContain("12345678Z");
    expect(html).not.toContain('type="file"');
    expect(visible(html)).not.toMatch(FORBIDDEN);
  });

  it("shows the alerts switch when there is an expiry date and the port is available", async () => {
    mocks.loadPaperEditForm.mockResolvedValue(editData({ available: true }));
    const html = await render();
    expect(html).toContain('data-alerts-switch="true"');
    expect(html).toContain('name="alerts_field"');
    expect(html).toContain('name="alerts_enabled"');
    expect(html).toContain(
      "Turn on alerts so Dates reminds you before expiry. Each day in the list is a reminder.",
    );
    expect(html).toContain(
      "Choose the days before expiry for reminders. Dates sends one reminder for each day in the list.",
    );
  });

  it("hides the alerts switch without an expiry date even when the port is available", async () => {
    mocks.loadPaperEditForm.mockResolvedValue(
      editData({ available: true, document: { expires_on: null, alerts_enabled: false } }),
    );
    const html = await render();
    expect(html).not.toContain("data-alerts-switch");
    expect(html).not.toContain('name="alerts_enabled"');
  });

  it("hides the alerts switch on an archived document even with an expiry and a port", async () => {
    mocks.loadPaperEditForm.mockResolvedValue(
      editData({
        available: true,
        document: { archived_at: "2026-12-19T00:00:00.000Z" },
      }),
    );
    const html = await render();
    expect(html).not.toContain("data-alerts-switch");
    expect(html).not.toContain('name="alerts_enabled"');
  });

  it("does not offer remove number when the document has no number", async () => {
    mocks.loadPaperEditForm.mockResolvedValue(
      editData({ document: { number_last4: null } }),
    );
    const html = await render();
    expect(html).not.toContain('name="remove_number"');
  });

  it("answers 404 for a malformed id, a missing document or no access", async () => {
    await expect(render("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadPaperEditForm).not.toHaveBeenCalled();

    mocks.loadPaperEditForm.mockResolvedValueOnce(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadPaperEditForm).toHaveBeenCalledTimes(1);
  });

  it("does not load the form without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.loadPaperEditForm).not.toHaveBeenCalled();
  });
});
