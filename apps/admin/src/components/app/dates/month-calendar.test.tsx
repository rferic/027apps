import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { EventView } from "@027apps/dates/service.js";
import type { Locale } from "@027apps/i18n/types.js";
import { currentMonth } from "@/lib/app/dates-display";
import { DatesMonthCalendar } from "./month-calendar";
import type { Translator } from "@/lib/app/types";

const tr: Translator = (text) => text;

const EVENT = {
  id: "ev-1",
  title: "Dentist",
  kind: "medical",
  category: { key: "medical", label: "Medical", color: "rose", icon: "stethoscope" },
  allDay: true,
  startsOn: "2026-12-15",
  endsOn: null,
  startsAt: "2026-12-15T09:00:00.000Z",
  endsAt: null,
  tz: "Europe/Madrid",
  recurrence: "none",
  reminders: [],
  participants: [],
  source: null,
  createdBy: "u-1",
} as unknown as EventView;

describe("DatesMonthCalendar", () => {
  it("paints the grid and a phone agenda with full-date event labels", () => {
    const html = renderToStaticMarkup(
      <DatesMonthCalendar
        events={[EVENT]}
        month="2026-12"
        locale={"en" as Locale}
        tr={tr}
      />,
    );

    expect(html).toContain('aria-label="Previous month"');
    expect(html).toContain('aria-label="Next month"');
    expect(html).toContain('aria-label="Tue, Dec 15 · Medical · Dentist"');
    expect(html).toContain('data-calendar-agenda="true"');
    expect(html).toContain('data-agenda-date="2026-12-15"');
    expect(html).toContain('class="app-dates-agenda-event');
    expect(html).toContain('href="/app/dates/ev-1?tab=calendar&amp;month=2026-12"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain(`href="/app/dates?tab=calendar&amp;month=${currentMonth()}"`);
    expect(html).toContain(">Today</a>");
    expect(html).not.toContain("No events this month.");
  });

  it("keeps the empty hint only when the month has no events", () => {
    const html = renderToStaticMarkup(
      <DatesMonthCalendar
        events={[]}
        month="2026-12"
        locale={"en" as Locale}
        tr={tr}
      />,
    );

    expect(html).toContain("No events this month.");
    expect(html).not.toContain("data-agenda-date=");
  });
});
