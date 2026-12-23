import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { paperLabels } from "@/lib/app/papers-labels";
import { PaperAlertsSwitch } from "./paper-alerts-switch";
import { PaperDetailActions } from "./paper-detail-actions";

vi.mock("@/app/app/papers/actions", () => ({
  setPaperAlertsAction: vi.fn(),
  archiveDocumentAction: vi.fn(),
  deleteDocumentAction: vi.fn(),
  renewDocumentAction: vi.fn(),
}));

const LABELS = paperLabels((text) => text);
const DOCUMENT = "11111111-1111-4111-8111-111111111111";

describe("PWA PaperAlertsSwitch", () => {
  it("renders the switch, link status and save button", () => {
    const html = renderToStaticMarkup(
      <PaperAlertsSwitch
        documentId={DOCUMENT}
        enabled
        alertDays={[60, 30, 7]}
        status="linked"
        statusLabel="Linked to an event"
        labels={LABELS}
      />,
    );

    expect(html).toContain('data-alerts-switch="true"');
    expect(html).toContain(`value="${DOCUMENT}"`);
    expect(html).toContain('name="alerts_field"');
    expect(html).toMatch(/name="alerts_enabled"[^>]*checked/);
    expect(html).toContain('data-link-status="linked"');
    expect(html).toContain("Linked to an event");
    expect(html).toContain("Alerts create an event in Dates with reminders on the days you choose before expiry");
    expect(html).toContain('data-alert-days="true"');
    expect(html).toContain('name="alert_days"');
    expect(html).toContain('value="60,30,7"');
    expect(html).toContain('data-alert-day-remove="7"');
    expect(html).toContain(">Save</button>");
    expect(html).not.toContain('type="file"');
  });

  it("shows the dismissed state without a checked box by default when disabled", () => {
    const html = renderToStaticMarkup(
      <PaperAlertsSwitch
        documentId={DOCUMENT}
        enabled={false}
        alertDays={[60, 30, 7]}
        status="dismissed"
        statusLabel="Event dismissed"
        labels={LABELS}
      />,
    );
    expect(html).not.toMatch(/name="alerts_enabled"[^>]*checked/);
    expect(html).toContain("Event dismissed");
    expect(html).not.toContain('data-alert-days="true"');
  });
});

describe("PWA PaperDetailActions", () => {
  function renderActions(overrides: {
    state?: "pending" | "in_progress" | "renewed";
    expiresOn?: string | null;
    archived?: boolean;
  } = {}): string {
    return renderToStaticMarkup(
      <PaperDetailActions
        documentId={DOCUMENT}
        state={overrides.state ?? "pending"}
        expiresOn={overrides.expiresOn === undefined ? "2030-01-01" : overrides.expiresOn}
        archived={overrides.archived ?? false}
        labels={LABELS}
      />,
    );
  }

  it("offers start renewal on a pending document with an expiry date", () => {
    const html = renderActions();
    expect(html).toContain('data-document-actions="true"');
    expect(html).toContain("Start renewal");
    expect(html).toContain('name="action" value="start"');
    expect(html).toContain("Archive");
    expect(html).toContain("Delete");
    expect(html).not.toContain("Finish renewal");
    expect(html).not.toContain('type="file"');
  });

  it("offers finish with a new date and cancel while in progress", () => {
    const html = renderActions({ state: "in_progress" });
    expect(html).toContain("New expiry date");
    expect(html).toContain('name="expires_on"');
    expect(html).toContain("Finish renewal");
    expect(html).toContain("Cancel renewal");
    expect(html).not.toContain("Start renewal");
  });

  it("offers a new cycle from a renewed document with an expiry", () => {
    const html = renderActions({ state: "renewed" });
    expect(html).toContain("Start renewal");
  });

  it("hides renewal on a document without an expiry date or on an archived one", () => {
    expect(renderActions({ expiresOn: null })).not.toContain("Start renewal");
    const archived = renderActions({ archived: true });
    expect(archived).not.toContain("Start renewal");
    expect(archived).toContain("Unarchive");
  });
});
