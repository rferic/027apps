import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { projectExpiry } from "@027apps/papers/expiry.js";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadAppModules: vi.fn(),
  loadPaperList: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/papers", () => ({ loadPaperList: mocks.loadPaperList }));
vi.mock("@/lib/app/icons", () => ({
  loadModuleIcon: async () => ({ color: "cyan", svg: null }),
}));
vi.mock("@/components/app/todo/focus-refresh", () => ({ FocusRefresh: () => null }));
vi.mock("next/navigation", () => ({
  notFound: () => mocks.notFound(),
}));

import PapersPage from "./page";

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

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: DOCUMENT,
    categoryKey: "vehicle.insurance",
    categoryLabel: "Vehicle insurance",
    categoryColor: "rose",
    categoryIcon: "shield",
    groupLabel: "Vehicle",
    groupColor: "indigo",
    groupIcon: "car",
    subject: "Family car",
    holderName: "Ana",
    state: "pending" as const,
    numberLast4: "1234",
    archived: false,
    alertsEnabled: true,
    expiry: projectExpiry("2026-12-25", TODAY),
    ...overrides,
  };
}

function data(overrides: Record<string, unknown> = {}) {
  return {
    today: TODAY,
    rows: [row()],
    dueSoon: [
      {
        id: DOCUMENT,
        categoryLabel: "Vehicle insurance",
        categoryColor: "rose",
        categoryIcon: "shield",
        subject: "Family car",
        holderLabel: "Ana",
        expiry: projectExpiry("2026-12-25", TODAY),
      },
    ],
    holders: [],
    available: false,
    filterError: null,
    ...overrides,
  };
}

function visible(html: string): string {
  return html.replace(/<[^>]*>/g, " ");
}

async function render(
  query: Record<string, string | string[] | undefined> = {},
): Promise<string> {
  return renderToStaticMarkup(
    await PapersPage({ searchParams: Promise.resolve(query) }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadPaperList.mockResolvedValue(data());
});

describe("/app/papers", () => {
  it("renders filters, the due-soon block, bands, days_left and masked numbers without files or alerts", async () => {
    const html = await render();

    expect(html).toContain('action="/app/papers"');
    expect(html).toContain('name="category_key"');
    expect(html).toContain('name="group_key"');
    expect(html).toContain('name="state"');
    expect(html).toContain('name="expiry_status"');
    expect(html).toContain('name="sort"');
    expect(html).toContain("Category order");
    expect(html).toContain('href="/app/papers/new"');
    expect(html).toContain('href="/app/papers/' + DOCUMENT + '"');
    expect(html).toContain("New document");
    expect(html).toContain("Papers");
    expect(html).toContain('data-due-soon="true"');
    expect(html).toContain("Expiring soon");
    expect(html).toContain("Vehicle insurance");
    expect(html).toContain('data-category-color="rose"');
    expect(html).toContain('data-category-icon="shield"');
    expect(html).toContain('data-category-color="indigo"');
    expect(html).toContain('data-category-icon="car"');
    expect(html).toContain('data-filter-chip="group"');
    expect(html).toContain('data-filter-chip="category"');
    expect(html).toContain('data-filter-value="work"');
    expect(html).toContain("Work");
    expect(html).toContain("Payslip");
    expect(html).toContain("Family car");
    expect(html).toContain("Ana");
    expect(html).toContain("Pending");
    expect(html).toContain("•••• 1234");
    expect(html).not.toContain("12345678Z");
    expect(html).toContain("Expires in 5 days");
    expect(html).toContain('data-days-left="5"');
    expect(html).toContain("≤ 7 days");
    expect(html).toContain("Files are stored only on the Android app");
    expect(html).not.toContain("Alerts on");
    expect(html).not.toContain("type=\"file\"");
    expect(visible(html)).not.toMatch(FORBIDDEN);
    expect(html).not.toMatch(FORBIDDEN);
  });

  it("shows the alerts chip only when the event port is available and alerts are on", async () => {
    mocks.loadPaperList.mockResolvedValue(data({ available: true }));
    const html = await render();
    expect(html).toContain('data-event-chip="true"');
    expect(html).toContain("Alerts on");
  });

  it("paints the name the instance gave the module and forwards validated filters", async () => {
    mocks.loadAppModules.mockResolvedValue([
      { key: "papers", name: "Papeles", version: "1.3.0", state: "active", actions: [] },
    ]);

    const html = await render({
      q: " seguro ",
      category_key: "vehicle.insurance",
      group_key: "vehicle",
      state: "in_progress",
      expiry_status: "due_30",
      sort: "category",
      include_archived: "1",
    });

    expect(html).toContain('class="app-page-title">Papeles<');
    expect(mocks.loadPaperList).toHaveBeenCalledWith(USER, "en", {
      q: "seguro",
      category_key: "vehicle.insurance",
      group_key: "vehicle",
      state: "in_progress",
      expiry_status: "due_30",
      sort: "category",
      include_archived: true,
    });
    expect(html).toContain('value="seguro"');
    expect(html).toContain('<option value="category" selected="">Category order</option>');
  });

  it("reports an unknown category filter instead of listing rows", async () => {
    mocks.loadPaperList.mockResolvedValue(
      data({ rows: [], filterError: "category_not_found" }),
    );
    const html = await render({ category_key: "personal.nope" });
    expect(html).toContain('role="alert"');
    expect(html).toContain("That category does not exist.");
    expect(html).not.toContain('data-document-row="');
  });

  it("shows the empty state when nothing matches", async () => {
    mocks.loadPaperList.mockResolvedValue(data({ rows: [], dueSoon: [] }));
    const html = await render();
    expect(html).toContain("No documents match these filters.");
  });

  it("does not load anything without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(PapersPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_REDIRECT:/login",
    );
    expect(mocks.loadPaperList).not.toHaveBeenCalled();
  });

  it("answers 404 when the member has no access to the module", async () => {
    mocks.loadPaperList.mockResolvedValue(null);
    await expect(PapersPage({ searchParams: Promise.resolve({}) })).rejects.toThrow(
      "NEXT_NOT_FOUND",
    );
    expect(mocks.notFound).toHaveBeenCalledTimes(1);
  });
});
