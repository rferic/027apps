import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadAppModules: vi.fn(),
  loadPaperCreateForm: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/papers", () => ({ loadPaperCreateForm: mocks.loadPaperCreateForm }));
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

import NewPaperPage from "./page";

const USER = {
  id: "33333333-3333-4333-8333-333333333333",
  email: "ana@example.com",
  displayName: "Ana",
  role: "user" as const,
  locale: "en" as const,
  theme: "system" as const,
};
const FORBIDDEN = /event|aviso|alert|notific|recordator|reminder/i;

function visible(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ");
}

async function render(): Promise<string> {
  return renderToStaticMarkup(await NewPaperPage());
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadPaperCreateForm.mockResolvedValue({
    holders: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        display_name: "Ana",
        user_id: USER.id,
        archived_at: null,
        document_count: 0,
      },
      {
        id: "55555555-5555-4555-8555-555555555555",
        display_name: "Old",
        user_id: null,
        archived_at: "2026-01-01T00:00:00.000Z",
        document_count: 0,
      },
    ],
    available: false,
    defaultVisibility: "household",
  });
});

describe("/app/papers/new", () => {
  it("asks for a holder and a category from the seeded catalogue without files or event copy", async () => {
    const html = await render();

    expect(html).toContain('data-document-form="create"');
    expect(html).toContain("New document");
    expect(html).toMatch(/<select[^>]*name="holder_id"[^>]*required/);
    expect(html).toMatch(/<input(?=[^>]*type="radio")(?=[^>]*name="category_key")[^>]*required/);
    expect(html).toContain("Choose a holder");
    expect(html).toContain("Ana");
    expect(html).not.toContain("Old</option>");
    expect(html).toContain("Identity card");
    expect(html).toContain("Passport");
    expect(html).toContain('data-category-icon="id-card"');
    expect(html).toContain('data-category-icon="passport"');
    expect(html).toContain('data-category-group="vehicle"');
    expect(html).toContain('data-category-group="work"');
    expect(html).toContain("Family and children");
    expect(html).toContain("Work");
    expect(html).toContain("Payslip");
    expect(html).toContain("Pets");
    expect(html).toContain('name="subject"');
    expect(html).toContain('name="issuer"');
    expect(html).toContain('name="number"');
    expect(html).toContain('name="issued_on"');
    expect(html).toContain('name="expires_on"');
    expect(html).toContain('name="visibility"');
    expect(html).toContain("Stored apart from the rest of the document and shown only when you ask.");
    expect(html).toContain("Files are stored only on the Android app");
    expect(html).not.toContain("data-alerts-switch");
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain('type="file"');
    expect(html).toContain("Create document");
    expect(visible(html)).not.toMatch(FORBIDDEN);
    expect(mocks.loadPaperCreateForm).toHaveBeenCalledWith(USER, "en");
  });

  it("keeps the alerts switch hidden until an expiry date exists even when the port is available", async () => {
    mocks.loadPaperCreateForm.mockResolvedValue({
      holders: [],
      available: true,
      defaultVisibility: "household",
    });
    const html = await render();
    expect(html).not.toContain("data-alerts-switch");
    expect(html).toContain("Add a holder first.");
  });

  it("does not load the form without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(NewPaperPage()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.loadPaperCreateForm).not.toHaveBeenCalled();
  });

  it("answers 404 when the member has no access to the module", async () => {
    mocks.loadPaperCreateForm.mockResolvedValue(null);
    await expect(NewPaperPage()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });
});
