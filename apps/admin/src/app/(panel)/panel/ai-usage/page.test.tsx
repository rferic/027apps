import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const requirePanelMock = vi.fn();
const loadAiUsageReportMock = vi.fn();
const loadPanelTimeZoneMock = vi.fn();

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => "/panel/ai-usage",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));

vi.mock("@/lib/panel-guard", () => ({
  requirePanel: (min: string) => requirePanelMock(min),
}));

vi.mock("@/lib/panel-i18n", () => ({
  loadPanelMessages: async () => ({}),
}));

vi.mock("@/lib/panel-settings", () => ({
  loadPanelTimeZone: () => loadPanelTimeZoneMock(),
}));

vi.mock("@/lib/ai-usage", () => ({
  loadAiUsageReport: (filters: unknown) => loadAiUsageReportMock(filters),
}));

vi.mock("@/app/(auth)/actions", () => ({
  signOutAction: "sign-out",
}));

import AiUsagePage, { instant } from "./page";

const CONNECTOR_ID = "00000000-0000-4000-8000-000000000001";

const REPORT = {
  rows: [
    {
      id: "00000000-0000-4000-8000-000000000010",
      connectorId: CONNECTOR_ID,
      connectorName: "OpenAI",
      connectorProvider: "openai",
      billingCurrency: "EUR",
      model: "gpt-5-mini",
      moduleKey: "finances",
      operation: "extract_statement",
      inputTokens: 1200,
      outputTokens: 300,
      estimatedMicros: 216000,
      costMicros: 150000,
      outcome: "ok" as const,
      createdAt: "2026-12-10T10:00:00.000Z",
    },
    {
      id: "00000000-0000-4000-8000-000000000011",
      connectorId: CONNECTOR_ID,
      connectorName: "OpenAI",
      connectorProvider: "openai",
      billingCurrency: "EUR",
      model: "gpt-5-mini",
      moduleKey: "notnow",
      operation: "suggest",
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros: 216000,
      costMicros: 0,
      outcome: "cap_blocked" as const,
      createdAt: "2026-12-11T10:00:00.000Z",
    },
  ],
  total: 2,
  modules: ["finances", "notnow"],
  connectors: [{ id: CONNECTOR_ID, name: "OpenAI", provider: "openai" }],
  monthly: {
    since: "2026-12-01T00:00:00.000Z",
    byConnector: [
      {
        connectorId: CONNECTOR_ID,
        connectorName: "OpenAI",
        connectorProvider: "openai",
        billingCurrency: "EUR",
        calls: 2,
        inputTokens: 1200,
        outputTokens: 300,
        estimatedMicros: 432000,
        costMicros: 150000,
      },
    ],
    byModule: [
      {
        moduleKey: "finances",
        calls: 1,
        inputTokens: 1200,
        outputTokens: 300,
        estimatedMicros: 216000,
        costMicros: 150000,
      },
    ],
  },
};

function props(searchParams: Record<string, string | string[]> = {}) {
  return { searchParams: Promise.resolve(searchParams) };
}

beforeEach(() => {
  requirePanelMock.mockReset();
  requirePanelMock.mockResolvedValue({
    user: {
      id: "u1",
      email: "admin@example.com",
      displayName: "Admin",
      role: "admin",
      locale: "en",
      theme: "light",
    },
  });
  loadPanelTimeZoneMock.mockReset();
  loadPanelTimeZoneMock.mockResolvedValue("UTC");
  loadAiUsageReportMock.mockReset();
  loadAiUsageReportMock.mockResolvedValue({ ok: true, report: REPORT });
});

describe("AiUsagePage", () => {
  it("opts the segment out of the static shell", () => {
    expect(instant).toBe(false);
  });

  it("renders the Platform · AI usage header, ledger, filters and monthly totals", async () => {
    const html = renderToStaticMarkup(
      await AiUsagePage(
        props({
          module: "finances",
          outcome: "ok",
          from: "2026-12-01",
          to: "2026-12-31",
        }),
      ),
    );

    expect(requirePanelMock).toHaveBeenCalledWith("admin");
    expect(loadAiUsageReportMock).toHaveBeenCalledWith({
      moduleKey: "finances",
      outcome: "ok",
      from: "2026-12-01",
      to: "2026-12-31",
      page: 1,
    });
    expect(html).toContain("Platform · AI usage");
    expect(html).toContain("Blocked calls never reach the provider.");
    expect(html).toContain("This month by connector");
    expect(html).toContain("This month by module");
    expect(html).toContain("Finanzas");
    expect(html).toContain("NotNow");
    expect(html).toContain('data-provider="openai"');
    expect(html).toContain("OpenAI");
    expect(html).toContain("extract_statement");
    expect(html).toContain(">ok</span>");
    expect(html).toContain(">cap_blocked</span>");
    expect(html).not.toContain("apiKeyLast4");
    expect(html).toContain("1,200");
    expect(html).toContain("0.15");
    expect(html).toContain('name="module"');
    expect(html).toContain('name="connector"');
    expect(html).toContain('name="outcome"');
    expect(html).toContain('name="from"');
    expect(html).toContain('name="to"');
    expect(html).toContain("Apply filters");
    expect(html).toContain("Showing 2 of 2");
  });

  it("renders the generic 403 and never loads usage when denied", async () => {
    requirePanelMock.mockResolvedValue({
      denied: true,
      user: { id: "u9", email: "user@example.com", displayName: "User", role: "user" },
    });

    const html = renderToStaticMarkup(await AiUsagePage(props()));

    expect(html).toContain("You do not have access to this page.");
    expect(loadAiUsageReportMock).not.toHaveBeenCalled();
  });

  it("shows an empty state and a load error with a retry link", async () => {
    loadAiUsageReportMock.mockResolvedValue({
      ok: true,
      report: {
        ...REPORT,
        rows: [],
        total: 0,
        monthly: { ...REPORT.monthly, byConnector: [], byModule: [] },
      },
    });
    const empty = renderToStaticMarkup(await AiUsagePage(props()));
    expect(empty).toContain("No AI calls match these filters.");
    expect(empty).toContain("No AI calls this month.");

    loadAiUsageReportMock.mockResolvedValue({ ok: false, code: "internal" });
    const failed = renderToStaticMarkup(await AiUsagePage(props()));
    expect(failed).toContain("We couldn&#x27;t load the AI usage.");
    expect(failed).toContain('href="/panel/ai-usage"');
  });
});
