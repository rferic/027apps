import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { datesFormLabels } from "@/lib/app/dates-labels";
import {
  initialEventDraft,
  type EventDraft,
} from "@/lib/app/dates-form";
import { DatesEventForm } from "./event-form";

const action = vi.fn(async () => ({ status: "idle" as const }));
const en = pwaTranslator("en");
const LABELS = datesFormLabels(en, 5);

const CANDIDATES = [
  { id: "u-1", displayName: "Ana" },
  { id: "u-2", displayName: "Luis" },
];

function draft(overrides: Partial<EventDraft> = {}): EventDraft {
  return {
    ...initialEventDraft("Europe/Madrid", { now: new Date("2026-12-20T10:00:00.000Z") }),
    title: "Dentist",
    ...overrides,
  };
}

function render(overrides: Partial<Parameters<typeof DatesEventForm>[0]> = {}): string {
  return renderToStaticMarkup(
    <DatesEventForm
      action={action}
      mode="create"
      initial={draft()}
      tz="Europe/Madrid"
      maxReminders={5}
      candidates={CANDIDATES}
      canManageParticipants
      source={false}
      sourceInfo={null}
      labels={LABELS}
      submitLabel="Create event"
      cancelHref="/app/dates"
      {...overrides}
    />,
  );
}

describe("DatesEventForm (create)", () => {
  it("offers the type, the three time shapes, reminders and people with access", () => {
    const html = render();

    expect(html).toContain('name="kind"');
    expect(html).toContain('data-category-select="true"');
    expect(html).toContain('data-category-select-summary="true"');
    expect(html).toContain('data-category-select-search="true"');
    expect(html).toContain("Search categories");
    expect(html).toContain('value="birthday"');
    expect(html).toContain('value="anniversary"');
    expect(html).toContain('value="reminder"');
    for (const category of [
      "child",
      "wedding",
      "school",
      "extracurricular",
      "medical",
      "vaccine",
      "party",
      "trip",
      "sport",
      "paperwork",
      "bill",
      "car",
      "home",
      "work",
      "other",
    ]) {
      expect(html, category).toContain(`value="${category}"`);
    }
    for (const group of ["Family", "School", "Health", "Leisure and travel", "Home and life", "Other"]) {
      expect(html, group).toContain(group);
    }
    expect(html).toContain("Bill / payment");
    expect(html).not.toContain('name="kind" value="source"');
    expect(html).toContain('name="title"');
    expect(html).toContain('value="Dentist"');
    expect(html).toContain('name="notes"');
    expect(html).toContain('name="timeShape"');
    expect(html).toContain('value="all_day"');
    expect(html).toContain('value="timed"');
    expect(html).toContain('value="range"');
    expect(html).toContain('name="startsOn"');
    expect(html).toContain('name="endsOn"');
    expect(html).not.toContain('name="startsDate"');
    expect(html).toContain('name="reminder_value"');
    expect(html).toContain('name="reminder_unit"');
    expect(html).toContain("Add reminder");
    expect(html).toContain("At most 5 reminders.");
    expect(html).toContain('name="participants_form"');
    expect(html).toContain('role="combobox"');
    expect(html).toContain('placeholder="Search people…"');
    expect(html).toContain('name="participant_free"');
    expect(html).not.toContain('name="participant_user"');
    expect(html).toContain("People with access");
    expect(html).toContain("Guest without an account");
    expect(html).toContain("Add guest");
    expect(html).toContain("Create event");
    expect(html).toContain('href="/app/dates"');
  });

  it("shows the timed start fields only for the timed shape", () => {
    const html = render({
      initial: draft({
        shape: "timed",
        startsOn: "",
        startsDate: "2026-04-12",
        startsTime: "09:30",
      }),
    });

    expect(html).toContain('name="startsDate"');
    expect(html).toContain('value="2026-04-12"');
    expect(html).toContain('name="startsTime"');
    expect(html).toContain('value="09:30"');
    expect(html).not.toContain('name="endsDate"');
    expect(html).not.toContain('name="startsOn"');
  });

  it("shows both start and end fields for a time range", () => {
    const html = render({
      initial: draft({
        shape: "range",
        startsOn: "",
        startsDate: "2026-04-12",
        startsTime: "09:30",
        endsDate: "2026-04-12",
        endsTime: "11:00",
      }),
    });

    expect(html).toContain('name="startsDate"');
    expect(html).toContain('name="endsDate"');
    expect(html).toContain('value="2026-04-12"');
    expect(html).toContain('name="endsTime"');
    expect(html).toContain('value="11:00"');
    expect(html).not.toContain('name="startsOn"');
  });

  it("hides the add-reminder button at the maximum and keeps the all-day shape for annual kinds", () => {
    const atMax = render({
      initial: draft({
        kind: "birthday",
        shape: "timed",
        reminders: [
          { value: "1", unit: "days" },
          { value: "2", unit: "days" },
          { value: "3", unit: "days" },
          { value: "4", unit: "days" },
          { value: "5", unit: "days" },
        ],
      }),
    });
    expect(atMax).not.toContain(">Add reminder<");
    expect(atMax).toContain('name="startsOn"');
    expect(atMax).not.toContain('name="startsDate"');
    expect(atMax).toMatch(/name="timeShape" checked="" value="all_day"/);
  });
});

describe("DatesEventForm (edit)", () => {
  it("prefills an event and lets the creator manage participants", () => {
    const html = render({
      mode: "edit",
      eventId: "10000000-0000-4000-8000-000000000001",
      initial: draft({
        title: "Family trip",
        startsOn: "2026-04-29",
        endsOn: "2026-05-02",
        reminders: [{ value: "2", unit: "days" }],
        participants: [
          { userId: "u-2", displayName: "Luis" },
          { userId: null, displayName: "Abuela" },
        ],
      }),
      submitLabel: "Save event",
      cancelHref: "/app/dates/10000000-0000-4000-8000-000000000001",
    });

    expect(html).toContain('name="event"');
    expect(html).toContain('value="10000000-0000-4000-8000-000000000001"');
    expect(html).toContain('value="Family trip"');
    expect(html).toContain('value="2026-04-29"');
    expect(html).toContain('value="2026-05-02"');
    expect(html).toContain('value="2"');
    expect(html).toContain('name="participant_user"');
    expect(html).toMatch(/name="participant_user" value="u-2"/);
    expect(html).toMatch(/name="participant_free" value="Abuela"/);
    expect(html).toContain("Luis");
    expect(html).toContain("Abuela");
    expect(html).toContain("Guest");
    expect(html).toContain("Selected: 2");
    expect(html).toContain("Save event");
    expect(html).toContain('name="kind"');
    expect(html).toContain('value="reminder"');
    expect(html).toContain('value="trip"');
    expect(html).toContain('value="paperwork"');
  });

  it("locks the date of a source and keeps title and reminders editable", () => {
    const html = render({
      mode: "edit",
      eventId: "10000000-0000-4000-8000-000000000009",
      source: true,
      sourceInfo: {
        summary: "All day on Apr 12, 2026",
        managedBy: "Managed by Papers",
        locked:
          "This event is linked to another module. Its date is read-only here; the title and reminders are edited here.",
        reference: "Reference: papers / doc-42 / expires_on",
        openLabel: "Open Papers",
        href: "/app/papers",
      },
      initial: draft({
        kind: "source",
        title: "Passport",
        reminders: [{ value: "1", unit: "days" }],
      }),
      canManageParticipants: false,
      submitLabel: "Save event",
      cancelHref: "/app/dates/10000000-0000-4000-8000-000000000009",
    });

    expect(html).toContain("Managed by Papers");
    expect(html).toContain("All day on Apr 12, 2026");
    expect(html).toContain("Reference: papers / doc-42 / expires_on");
    expect(html).toContain('href="/app/papers"');
    expect(html).toContain("Passport");
    expect(html).toContain('name="title"');
    expect(html).toContain('name="reminder_value"');
    expect(html).not.toContain('name="kind"');
    expect(html).toContain("Linked event");
    expect(html).not.toContain('name="timeShape"');
    expect(html).not.toContain('name="startsOn"');
    expect(html).not.toContain('name="startsDate"');
    expect(html).not.toContain('name="participant_user"');
    expect(html).toContain("Only the creator can manage participants.");
  });
});
