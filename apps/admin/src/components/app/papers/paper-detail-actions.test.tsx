import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { paperLabels } from "@/lib/app/papers-labels";
import { PaperAlertsSummary } from "./paper-alerts-summary";
import { PaperDetailActions } from "./paper-detail-actions";

vi.mock("@/app/app/papers/actions", () => ({
  archiveDocumentAction: vi.fn(),
  deleteDocumentAction: vi.fn(),
  renewDocumentAction: vi.fn(),
}));

const LABELS = paperLabels((text) => text);
const DOCUMENT = "11111111-1111-4111-8111-111111111111";

describe("PWA PaperAlertsSummary", () => {
  it("shows the state, configured reminder chips and link status without an editor", () => {
    const html = renderToStaticMarkup(
      <PaperAlertsSummary
        enabled
        alertDays={[60, 30, 7]}
        status="linked"
        statusLabel="Linked to an event"
        labels={LABELS}
      />,
    );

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
    expect(html).not.toContain("<form");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("<button");
    expect(html).not.toContain('type="file"');
  });

  it("shows alerts off without reminder chips or editor controls", () => {
    const html = renderToStaticMarkup(
      <PaperAlertsSummary
        enabled={false}
        alertDays={[60, 30, 7]}
        status="offered"
        statusLabel="Alerts are off"
        labels={LABELS}
      />,
    );
    expect(html).toContain('data-alerts-summary="true"');
    expect(html).toContain('data-alerts-state="off"');
    expect(html).toContain("Alerts are off");
    expect(html).not.toContain("data-alert-reminders");
    expect(html).not.toContain("data-alert-reminder");
    expect(html).not.toContain("data-link-status");
    expect(html).not.toContain("<input");
  });

  it("shows a dismissed link with an informational hint and no regenerate button", () => {
    const html = renderToStaticMarkup(
      <PaperAlertsSummary
        enabled
        alertDays={[60, 30, 7]}
        status="dismissed"
        statusLabel="Event dismissed"
        labels={LABELS}
      />,
    );
    expect(html).toContain('data-link-status="dismissed"');
    expect(html).toContain("Event dismissed");
    expect(html).toContain('data-dismissed-hint="true"');
    expect(html).toContain("Edit the document to generate it again.");
    expect(html).not.toContain("<button");
    expect(html).not.toContain("<input");
    expect(html).not.toContain("Regenerate");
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
    expect(html).toContain('data-action-dock="true"');
    expect(html.indexOf("Delete")).toBeLessThan(html.indexOf("Start renewal"));
  });

  it("offers finish with a new date and cancel while in progress", () => {
    const html = renderActions({ state: "in_progress" });
    expect(html).toContain("New expiry date");
    expect(html).toContain('name="expires_on"');
    expect(html).toContain("Finish renewal");
    expect(html).toContain("Cancel renewal");
    expect(html).not.toContain("Start renewal");
    expect(html).toContain("action-overflow");
    expect(html).toContain(">More</summary>");
    expect(html).toContain('form="paper-renew-' + DOCUMENT + '"');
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
