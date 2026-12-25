import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { presentDocument } from "@027apps/papers/views.js";
import type { DocumentSummary } from "@027apps/papers/service.js";

const mocks = vi.hoisted(() => ({
  requireAppSession: vi.fn(),
  loadAppModules: vi.fn(),
  loadPaperDetail: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NEXT_NOT_FOUND");
  }),
}));

vi.mock("@/lib/app/session", () => ({ requireAppSession: mocks.requireAppSession }));
vi.mock("@/lib/request-locale", () => ({ requestLocale: async () => "en" }));
vi.mock("@/lib/app/modules", () => ({ loadAppModules: mocks.loadAppModules }));
vi.mock("@/lib/app/papers", () => ({ loadPaperDetail: mocks.loadPaperDetail }));
vi.mock("@/lib/app/icons", () => ({
  loadModuleIcon: async () => ({ color: "cyan", svg: null }),
}));
vi.mock("@/app/app/papers/actions", () => ({
  revealDocumentNumberAction: vi.fn(),
  archiveDocumentAction: vi.fn(),
  deleteDocumentAction: vi.fn(),
  renewDocumentAction: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  notFound: () => mocks.notFound(),
}));

import PaperDetailPage from "./page";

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

function summary(overrides: Partial<DocumentSummary> = {}): DocumentSummary {
  return {
    id: DOCUMENT,
    category_key: "personal.passport",
    title: "My passport",
    subject: "Ana",
    issuer: "Government",
    number_last4: "1234",
    issued_on: "2026-01-01",
    expires_on: "2026-12-25",
    state: "pending",
    archived_at: null,
    renewed_at: null,
    alerts_enabled: false,
    alert_days: [60, 30, 7],
    created_at: "2026-12-20T00:00:00.000Z",
    updated_at: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

function detail(overrides: {
  document?: Partial<DocumentSummary>;
  link?: Record<string, unknown> | null;
  cycles?: Array<Record<string, unknown>>;
} = {}) {
  return {
    view: presentDocument(summary(overrides.document), { locale: "en", today: TODAY }),
    link:
      overrides.link === undefined
        ? null
        : overrides.link,
    cycles: overrides.cycles ?? [],
    today: TODAY,
  };
}

const LINK = {
  status: "linked",
  synced_expires_on: "2026-12-25",
  last_error: null,
  dismissed_at: null,
  removal_requested_at: null,
};

function visible(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ");
}

async function render(id = DOCUMENT): Promise<string> {
  return renderToStaticMarkup(
    await PaperDetailPage({ params: Promise.resolve({ id }) }),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAppSession.mockResolvedValue(USER);
  mocks.loadAppModules.mockResolvedValue([]);
  mocks.loadPaperDetail.mockResolvedValue(defaultDetail());
});

function defaultDetail() {
  return detail({
    cycles: [
      {
        id: "cycle-1",
        document_id: DOCUMENT,
        expires_before: "2016-12-20",
        expires_after: "2026-12-20",
        started_on: "2026-12-01",
        finished_on: "2026-12-02",
        actor_id: USER.id,
        number_last4: "1234",
        created_at: "2026-12-01T00:00:00.000Z",
      },
    ],
  });
}

describe("/app/papers/[id]", () => {
  it("shows the document facts, expiry band, masked number, history and actions without naming events", async () => {
    const html = await render();

    expect(html).toContain('data-document-detail="true"');
    expect(html).toContain("My passport");
    expect(html).toContain("Passport");
    expect(html).toContain("Ana");
    expect(html).toContain("Personal");
    expect(html).toContain('data-category-color="indigo"');
    expect(html).toContain('data-category-icon="passport"');
    expect(html).toContain('data-category-color="sky"');
    expect(html).toContain('data-category-icon="user"');
    expect(html).toContain("Government");
    expect(html).toContain("Pending");
    expect(html).not.toContain("Household");
    expect(html).not.toContain("Visibility");
    expect(html).toContain("Jan 1, 2026");
    expect(html).toContain("Dec 25, 2026");
    expect(html).toContain("Expires in 5 days");
    expect(html).toContain('data-days-left="5"');
    expect(html).toContain("•••• 1234");
    expect(html).toContain("Reveal number");
    expect(html).not.toContain("12345678Z");
    expect(html).toContain("Renewal history");
    expect(html).toContain("Dec 20, 2016 → Dec 20, 2026");
    expect(html).toContain('data-cycle-number="1234"');
    expect(html).toContain("Number: •••• 1234");
    expect(html).toContain("Started Dec 1, 2026");
    expect(html).toContain("Finished Dec 2, 2026");
    expect(html).toContain('href="/app/papers/' + DOCUMENT + '/edit"');
    expect(html).toContain("Start renewal");
    expect(html).toContain("Archive");
    expect(html).toContain("Delete");
    expect(html).toContain("Files are stored only on the Android app");
    expect(html).not.toContain('type="file"');
    expect(html).not.toContain("data-alerts-switch");
    expect(visible(html)).not.toMatch(FORBIDDEN);
  });

  it("paints the read-only alerts summary and status only with an expiry date and an available port", async () => {
    mocks.loadPaperDetail.mockResolvedValue(
      detail({
        document: { alerts_enabled: true, alert_days: [60, 30, 7] },
        link: LINK,
      }),
    );
    const html = await render();
    expect(html).toContain('data-alerts-summary="true"');
    expect(html).toContain('data-alerts-state="on"');
    expect(html).toContain("Alerts on");
    expect(html).toContain(
      "Turn on alerts so Dates reminds you before expiry. Each day in the list is a reminder.",
    );
    expect(html).toContain('data-alert-reminders="true"');
    expect(html).toContain("Reminders");
    expect(html).toContain('data-alert-reminder="60"');
    expect(html).toContain("60 days before expiry");
    expect(html).toContain('data-alert-reminder="30"');
    expect(html).toContain('data-alert-reminder="7"');
    expect(html).toContain('data-link-status="linked"');
    expect(html).toContain("Linked to an event");
    expect(html).not.toContain('data-alerts-switch="true"');
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain('name="alert_days"');
    expect(html).not.toContain('type="checkbox"');
  });

  it("shows alerts off without reminder chips or editor controls", async () => {
    mocks.loadPaperDetail.mockResolvedValue(
      detail({
        document: { alerts_enabled: false, alert_days: [60, 30, 7] },
        link: { ...LINK, status: "offered" },
      }),
    );
    const html = await render();
    expect(html).toContain('data-alerts-summary="true"');
    expect(html).toContain('data-alerts-state="off"');
    expect(html).toContain("Alerts are off");
    expect(html).not.toContain('data-alert-reminders="true"');
    expect(html).not.toContain('data-alert-reminder="60"');
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain('name="alert_days"');
  });

  it("shows the dismissed state with an informational hint and no regenerate control", async () => {
    mocks.loadPaperDetail.mockResolvedValue(
      detail({
        document: { alerts_enabled: true },
        link: { ...LINK, status: "dismissed", dismissed_at: "2026-12-19T00:00:00.000Z" },
      }),
    );
    const html = await render();
    expect(html).toContain('data-link-status="dismissed"');
    expect(html).toContain("Event dismissed");
    expect(html).toContain('data-dismissed-hint="true"');
    expect(html).toContain("Edit the document to generate it again.");
    expect(html).not.toContain('name="alerts_enabled"');
    expect(html).not.toContain('name="alert_days"');
    expect(html).not.toContain("Regenerate");
  });

  it("never paints the alerts summary without an expiry date or a port", async () => {
    mocks.loadPaperDetail.mockResolvedValue(
      detail({ document: { expires_on: null, alerts_enabled: false }, link: null }),
    );
    const noExpiry = await render();
    expect(noExpiry).toContain("No expiry date");
    expect(noExpiry).not.toContain("data-alerts-switch");
    expect(noExpiry).not.toContain("data-alerts-summary");
    expect(noExpiry).not.toContain("Start renewal");
    expect(visible(noExpiry)).not.toMatch(FORBIDDEN);
  });

  it("offers finish and cancel while a renewal is in progress", async () => {
    mocks.loadPaperDetail.mockResolvedValue(
      detail({ document: { state: "in_progress" } }),
    );
    const html = await render();
    expect(html).toContain("New expiry date");
    expect(html).toContain("Does the number change?");
    expect(html).toContain('name="number_mode"');
    expect(html).toContain("Keep the same number");
    expect(html).toContain("Change the number");
    expect(html).toContain("Keep the same number (•••• 1234)");
    expect(html).toContain("The same number will be used for the new cycle.");
    expect(html).toContain("Finish renewal");
    expect(html).toContain("Cancel renewal");
    expect(html).not.toContain("Start renewal");
  });

  it("hides renewal actions on an archived document and offers unarchive", async () => {
    mocks.loadPaperDetail.mockResolvedValue(
      detail({ document: { archived_at: "2026-12-19T00:00:00.000Z" } }),
    );
    const html = await render();
    expect(html).toContain("Archived");
    expect(html).toContain("Unarchive");
    expect(html).not.toContain("Start renewal");
  });

  it("shows in-progress and open renewal cycles in the history", async () => {
    mocks.loadPaperDetail.mockResolvedValue(
      detail({
        document: { state: "in_progress" },
        cycles: [
          {
            id: "cycle-2",
            document_id: DOCUMENT,
            expires_before: "2026-12-25",
            expires_after: null,
            started_on: "2026-12-01",
            finished_on: null,
            actor_id: USER.id,
            number_last4: "1234",
            created_at: "2026-12-01T00:00:00.000Z",
          },
        ],
      }),
    );
    const html = await render();
    expect(html).toContain("Dec 25, 2026 → In progress");
    expect(html).toContain("Started Dec 1, 2026");
    expect(html).not.toContain("Finished");
  });

  it("shows an empty renewal history message", async () => {
    mocks.loadPaperDetail.mockResolvedValue(detail({ cycles: [] }));
    const html = await render();
    expect(html).toContain("No renewals yet.");
  });

  it("answers 404 for a malformed id, a missing document or no module access", async () => {
    await expect(render("not-a-uuid")).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadPaperDetail).not.toHaveBeenCalled();

    mocks.loadPaperDetail.mockResolvedValueOnce(null);
    await expect(render()).rejects.toThrow("NEXT_NOT_FOUND");
    expect(mocks.loadPaperDetail).toHaveBeenCalledTimes(1);
  });

  it("does not load anything without a session", async () => {
    mocks.requireAppSession.mockRejectedValue(new Error("NEXT_REDIRECT:/login"));
    await expect(render()).rejects.toThrow("NEXT_REDIRECT:/login");
    expect(mocks.loadPaperDetail).not.toHaveBeenCalled();
  });
});
