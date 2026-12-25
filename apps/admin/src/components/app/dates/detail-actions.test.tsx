import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { datesDetailLabels } from "@/lib/app/dates-labels";

vi.mock("@/app/app/dates/actions", () => ({
  deleteEventAction: vi.fn(),
  leaveEventAction: vi.fn(),
}));

import { DatesDetailActions } from "./detail-actions";

const labels = datesDetailLabels(pwaTranslator("en"));
const EVENT = "10000000-0000-4000-8000-000000000001";

function render(isCreator: boolean, isParticipant: boolean): string {
  return renderToStaticMarkup(
    <DatesDetailActions
      eventId={EVENT}
      editHref={`/app/dates/${EVENT}/edit`}
      isCreator={isCreator}
      isParticipant={isParticipant}
      labels={labels}
    />,
  );
}

describe("DatesDetailActions", () => {
  it("lets the creator edit and delete, but disables leaving with the domain error", () => {
    const html = render(true, false);
    expect(html).toContain(`href="/app/dates/${EVENT}/edit"`);
    expect(html).toContain("Edit");
    expect(html).toContain("Delete event");
    expect(html).toContain("Leave event");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Leave event<\/button>/);
    expect(html).toContain('data-code="owner_cannot_leave"');
    expect(html).toContain("The event owner cannot leave.");
    expect(html).toContain('data-action-dock="true"');
    expect(html.indexOf("Delete event")).toBeLessThan(html.indexOf("Edit"));
  });

  it("renders hidden context fields only when provided", () => {
    const withContext = renderToStaticMarkup(
      <DatesDetailActions
        eventId={EVENT}
        editHref={`/app/dates/${EVENT}/edit?tab=calendar&month=2026-04`}
        contextFields={{ return_tab: "calendar", return_month: "2026-04" }}
        isCreator
        isParticipant={false}
        labels={labels}
      />,
    );
    expect(withContext).toContain(
      `href="/app/dates/${EVENT}/edit?tab=calendar&amp;month=2026-04"`,
    );
    expect(withContext).toContain('name="return_tab" value="calendar"');
    expect(withContext).toContain('name="return_month" value="2026-04"');
    const withoutContext = render(true, false);
    expect(withoutContext).not.toContain('name="return_month"');
    expect(withoutContext).not.toContain('name="return_tab"');
  });

  it("lets a participant edit, delete and leave", () => {
    const html = render(false, true);
    expect(html).toContain("Delete event");
    expect(html).toContain("Leave event");
    expect(html).not.toContain('data-code="owner_cannot_leave"');
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Leave event<\/button>/);
  });
});
