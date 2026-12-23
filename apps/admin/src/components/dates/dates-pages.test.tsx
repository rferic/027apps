import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type { EventView } from "@027apps/dates/service.js";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";
import EventsOverviewPage from "@027apps/dates/admin/overview/page";
import EventsUpcomingPage from "@027apps/dates/admin/upcoming/page";
import { participantCandidatesCase } from "@/lib/dates-cases";

const OWNER = "33333333-3333-4333-8333-333333333333";
const PARTICIPANT = "44444444-4444-4444-8444-444444444444";
const NO_ACCESS = "55555555-5555-4555-8555-555555555555";
const DAY = 24 * 60 * 60 * 1000;

interface Profile {
  id: string;
  displayName: string;
  accessible: boolean;
}

function event(overrides: Partial<EventView> = {}): EventView {
  return {
    id: "10000000-0000-4000-8000-000000000001",
    title: "Cumple",
    kind: "reminder",
    category: categoryStyleFor("reminder"),
    recurrence: "none",
    allDay: true,
    startsOn: "2026-04-12",
    endsOn: null,
    startsAt: "2026-04-12T07:00:00.000Z",
    endsAt: null,
    tz: "Europe/Madrid",
    notes: null,
    reminders: [],
    participants: [],
    source: null,
    created_by: OWNER,
    last_edited_by: OWNER,
    last_edited_at: "2026-12-20T10:00:00.000Z",
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
    ...overrides,
  };
}

function row(view: EventView) {
  return {
    id: view.id,
    title: view.title,
    kind: view.kind,
    recurrence: view.recurrence,
    all_day: view.allDay,
    starts_on_text: view.startsOn,
    ends_on_text: view.endsOn,
    starts_at: view.startsAt,
    ends_at: view.endsAt,
    tz: view.tz,
    notes: view.notes,
    reminder_spec: JSON.stringify(view.reminders),
    created_by: view.created_by,
    last_edited_by: view.last_edited_by,
    last_edited_at: view.last_edited_at,
    source_module_key: view.source?.moduleKey ?? null,
    source_record_id: view.source?.recordId ?? null,
    source_field: view.source?.field ?? null,
    archived_at: null,
    dismissed_at: null,
    created_at: view.created_at,
    updated_at: view.updated_at,
  };
}

class FakeDb {
  readonly events: EventView[];
  readonly settings: Record<string, unknown>;
  readonly profiles: Profile[];
  readonly queries: string[] = [];

  constructor(events: EventView[] = [], settings: Record<string, unknown> = {}) {
    this.events = events;
    this.settings = {
      "localization.timezone": "Europe/Madrid",
      "dates.max_reminders": 5,
      "dates.default_reminder_value": 1,
      "dates.default_reminder_unit": "days",
      ...settings,
    };
    this.profiles = [
      { id: OWNER, displayName: "Ana", accessible: true },
      { id: PARTICIPANT, displayName: "Luis", accessible: true },
      { id: NO_ACCESS, displayName: "Marta", accessible: false },
    ];
  }

  private audience(view: EventView, userId: string): boolean {
    return (
      view.created_by === userId ||
      view.participants.some((participant) => participant.userId === userId)
    );
  }

  private participantRows(events: EventView[]) {
    const rows: Array<Record<string, unknown>> = [];
    for (const view of events) {
      for (const participant of view.participants) {
        rows.push({
          id: participant.id,
          event_id: view.id,
          display_name: participant.displayName,
          user_id: participant.userId,
          sort_order: participant.sortOrder,
        });
      }
    }
    return rows;
  }

  async query(sql: string, params: unknown[] = []): Promise<{ rows: Record<string, unknown>[] }> {
    const s = sql.replace(/\s+/g, " ").trim();
    this.queries.push(s);
    const handlers = [
      this.settingsByKeys,
      this.settingByKey,
      this.profileNames,
      this.participantCandidates,
      this.eventById,
      this.upcoming,
      this.list,
      this.participantRowsForEvents,
    ];
    for (const handler of handlers) {
      const result = await handler.call(this, s, params);
      if (result) return result;
    }
    throw new Error(`unexpected query: ${s}`);
  }

  private settingsByKeys(
    s: string,
    params: unknown[],
  ): { rows: Record<string, unknown>[] } | null {
    if (!s.includes("from public.settings where key = any($1::text[])")) return null;
    const keys = new Set((params[0] as string[]) ?? []);
    return {
      rows: Object.entries(this.settings)
        .filter(([key]) => keys.has(key))
        .map(([key, value]) => ({ key, value })),
    };
  }

  private settingByKey(s: string, params: unknown[]): { rows: Record<string, unknown>[] } | null {
    if (!s.includes("from public.settings where key = $1")) return null;
    const key = String(params[0]);
    return { rows: key in this.settings ? [{ value: this.settings[key] }] : [] };
  }

  private profileNames(s: string, params: unknown[]): { rows: Record<string, unknown>[] } | null {
    if (!s.includes("from public.profiles where id = any($1::uuid[])")) return null;
    const ids = new Set((params[0] as string[]) ?? []);
    return {
      rows: this.profiles
        .filter((profile) => ids.has(profile.id))
        .map((profile) => ({ id: profile.id, display_name: profile.displayName })),
    };
  }

  private participantCandidates(
    s: string,
    params: unknown[],
  ): { rows: Record<string, unknown>[] } | null {
    if (!s.includes("from public.profiles p") || !s.includes("where p.deactivated_at is null")) {
      return null;
    }
    const pattern = typeof params[1] === "string" ? params[1] : null;
    const needle = pattern ? pattern.replace(/%/g, "").toLowerCase() : null;
    return {
      rows: this.profiles
        .filter((profile) => profile.accessible)
        .filter((profile) => needle === null || profile.displayName.toLowerCase().includes(needle))
        .sort((a, b) => a.displayName.localeCompare(b.displayName))
        .map((profile) => ({ id: profile.id, display_name: profile.displayName })),
    };
  }

  private participantRowsForEvents(
    s: string,
    params: unknown[],
  ): { rows: Record<string, unknown>[] } | null {
    if (
      !s.includes("from module_dates.dates_event_participants") ||
      !s.includes("where event_id = any($1::uuid[])")
    ) {
      return null;
    }
    const ids = new Set((params[0] as string[]) ?? []);
    return { rows: this.participantRows(this.events.filter((view) => ids.has(view.id))) };
  }

  private eventById(s: string, params: unknown[]): { rows: Record<string, unknown>[] } | null {
    if (!s.includes("from module_dates.dates_events e") || !s.includes("where e.id = $1")) return null;
    const id = String(params[0]);
    const userId = String(params[1]);
    const found = this.events.find((view) => view.id === id && this.audience(view, userId));
    return { rows: found ? [row(found)] : [] };
  }

  private upcoming(s: string, params: unknown[]): { rows: Record<string, unknown>[] } | null {
    if (!s.includes("from module_dates.dates_events e") || !s.includes("e.starts_at >= $2")) return null;
    const userId = String(params[0]);
    const from = String(params[1]);
    const rawUntil = params[2];
    const until = rawUntil === null || rawUntil === undefined ? null : String(rawUntil);
    const limit = Number(s.match(/limit (\d+)/)?.[1] ?? Number.POSITIVE_INFINITY);
    const found = this.events
      .filter((view) => this.audience(view, userId))
      .filter((view) => view.startsAt >= from && (until === null || view.startsAt <= until))
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt))
      .slice(0, limit);
    return { rows: found.map(row) };
  }

  private list(s: string, params: unknown[]): { rows: Record<string, unknown>[] } | null {
    if (!s.includes("from module_dates.dates_events e") || !s.includes("where e.archived_at is null")) {
      return null;
    }
    const userId = String(params[0]);
    const kind = typeof params[1] === "string" ? params[1] : null;
    const found = this.events
      .filter((view) => this.audience(view, userId))
      .filter((view) => kind === null || view.kind === kind);
    return { rows: found.map(row) };
  }
}

const noop = async () => {};
const actions = { create: noop, update: noop, remove: noop, leave: noop };

function context(
  db: FakeDb,
  searchParams: Record<string, string> = {},
  caller: string = OWNER,
  locale: string = "en",
): ModulePageContext {
  return {
    moduleKey: "dates",
    caller: { kind: "session", userId: caller, role: "admin" },
    db,
    locale,
    messages: {},
    searchParams,
  };
}

function cell(html: string, date: string): string {
  const marker = `data-date="${date}"`;
  const start = html.indexOf(marker);
  if (start < 0) throw new Error(`calendar day ${date} not rendered`);
  const end = html.indexOf("</td>", start);
  return html.slice(start, end);
}

describe("Events panel calendar", () => {
  it("renders the month grid, navigation and create link with a session", async () => {
    const db = new FakeDb([event()]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { month: "2026-04" }), actions }),
    );
    expect(html).toContain("Calendar");
    expect(html).toContain('href="/panel/dates?new=1"');
    expect(html).toContain("New event");
    expect(html).toContain('href="/panel/dates?month=2026-03"');
    expect(html).toContain('href="/panel/dates?month=2026-05"');
    expect(html).toContain('data-date="2026-04-12"');
    expect(cell(html, "2026-04-12")).toContain("Cumple");
    expect(cell(html, "2026-04-12")).toContain('data-event-kind="reminder"');
    expect(cell(html, "2026-04-12")).toContain("Reminder");
    expect(html).toContain('data-calendar-legend="true"');
    expect(html).toContain('data-category-chip="true"');
    expect(html).toContain('data-category-color="graphite"');
    expect(html).toContain('data-category-icon="bell"');
  });

  it("occupies every day of an all-day range and paints a timed range from start to end", async () => {
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000001",
        title: "Family trip",
        allDay: true,
        startsOn: "2026-04-29",
        endsOn: "2026-05-02",
        startsAt: "2026-04-29T07:00:00.000Z",
      }),
      event({
        id: "10000000-0000-4000-8000-000000000002",
        title: "Work shift",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-20T22:00:00.000Z",
        endsAt: "2026-04-21T01:00:00.000Z",
        tz: "UTC",
      }),
    ]);
    const april = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { month: "2026-04" }), actions }),
    );
    expect(cell(april, "2026-04-29")).toContain("Family trip");
    expect(cell(april, "2026-04-30")).toContain("Family trip");
    expect(cell(april, "2026-04-28")).not.toContain("Family trip");
    expect(cell(april, "2026-04-20")).toContain("Work shift");
    expect(cell(april, "2026-04-21")).toContain("Work shift");
    expect(cell(april, "2026-04-22")).not.toContain("Work shift");

    const may = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { month: "2026-05" }), actions }),
    );
    expect(cell(may, "2026-05-01")).toContain("Family trip");
    expect(cell(may, "2026-05-02")).toContain("Family trip");
    expect(cell(may, "2026-05-03")).not.toContain("Family trip");
  });

  it("shows a yearly birthday projected to the month and year", async () => {
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000003",
        title: "Ana's birthday",
        kind: "birthday",
        recurrence: "yearly",
        startsOn: "1985-04-12",
      }),
    ]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { month: "2026-04" }), actions }),
    );
    expect(cell(html, "2026-04-12")).toContain("Ana&#x27;s birthday");
  });

  it("renders a Monday-first weekday header, localized day numbers and the today marker", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    const db = new FakeDb([
      event({ startsOn: today, startsAt: `${today}T07:00:00.000Z` }),
    ]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { month }), actions }),
    );
    const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    for (const weekday of weekdays) {
      expect(html, weekday).toContain(`>${weekday}</th>`);
    }
    expect(html).toContain('scope="col"');
    expect(html).toContain("<thead>");
    expect(html.indexOf(">Mon</th>")).toBeLessThan(html.indexOf(">Sun</th>"));
    const todayCell = cell(html, today);
    const dayNumber = Number(today.slice(8, 10));
    expect(todayCell).toContain('aria-current="date"');
    expect(todayCell).toContain('data-today="true"');
    expect(todayCell).toContain(`>${dayNumber}</time>`);
    expect(todayCell).not.toContain(`>${today}<`);
    const otherDate = `${month}-${today.endsWith("-01") ? "02" : "01"}`;
    const otherNumber = Number(otherDate.slice(8, 10));
    const other = cell(html, otherDate);
    expect(other).toContain(`>${otherNumber}</time>`);
    expect(other).not.toContain('data-today="true"');
  });

  it("localizes the weekday header and capitalizes the month title in Spanish", async () => {
    const db = new FakeDb([]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(db, { month: "2026-04" }, OWNER, "es"),
        actions,
      }),
    );
    expect(html).toContain(">lun</th>");
    expect(html).toContain(">dom</th>");
    expect(html).toContain(">Abril de 2026</h2>");
    expect(html).toContain("No events this month.");
  });

  it("links to the current month with a Today action and keeps the month navigation", async () => {
    const todayMonth = new Date().toISOString().slice(0, 7);
    const db = new FakeDb([]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { month: "2026-04" }), actions }),
    );
    expect(html).toContain(`href="/panel/dates?month=${todayMonth}"`);
    expect(html).toContain(">Today</a>");
    expect(html).toContain('aria-label="Previous month"');
    expect(html).toContain('aria-label="Next month"');
    expect(html).toContain('href="/panel/dates/upcoming"');
    expect(html).toContain(">April 2026</h2>");
    expect(html).toContain("No events this month.");
  });

  it("renders timed events as coloured chips with time, title and tooltip", async () => {
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000006",
        title: "Shared dinner",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-12T17:30:00.000Z",
        endsAt: null,
      }),
    ]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { month: "2026-04" }), actions }),
    );
    const day = cell(html, "2026-04-12");
    expect(day).toContain('href="/panel/dates?event=10000000-0000-4000-8000-000000000006"');
    expect(day).toContain("dates-calendar-event");
    expect(day).toContain("dates-tone-");
    expect(day).toContain("19:30");
    expect(day).toContain("dates-calendar-event-title");
    expect(day).toContain("Shared dinner");
    expect(day).toContain('data-event-kind="reminder"');
    expect(day).toMatch(/title="Reminder · 19:30 · Shared dinner"/);
  });

  it("renders a mobile agenda with weekday, day number, today marker and events", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    const db = new FakeDb([
      event({ startsOn: today, startsAt: `${today}T07:00:00.000Z` }),
    ]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { month }), actions }),
    );
    const agendaStart = html.indexOf('data-calendar-agenda="true"');
    expect(agendaStart).toBeGreaterThan(-1);
    const agenda = html.slice(agendaStart);
    expect(agenda).toContain(`data-agenda-date="${today}"`);
    expect(agenda).toContain('data-today="true"');
    expect(agenda).toContain("href=\"/panel/dates?event=10000000-0000-4000-8000-000000000001\"");
    expect(agenda).toContain("Cumple");
    expect(agenda).toContain("Today");
    const weekday = new Intl.DateTimeFormat("en", {
      timeZone: "UTC",
      weekday: "short",
    }).format(new Date(`${today}T12:00:00.000Z`));
    expect(agenda).toContain(`>${weekday}</span>`);
    expect(agenda).toContain(`>${Number(today.slice(8, 10))}</time>`);
  });
});

describe("Events panel upcoming list", () => {
  it("orders by start and shows the time or All day", async () => {
    const soon = new Date(Date.now() + 2 * DAY);
    const day = soon.toISOString().slice(0, 10);
    const later = new Date(Date.now() + 3 * DAY);
    const laterDay = later.toISOString().slice(0, 10);
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000004",
        title: "Family trip",
        allDay: true,
        startsOn: laterDay,
        startsAt: `${laterDay}T09:00:00.000Z`,
        tz: "UTC",
      }),
      event({
        id: "10000000-0000-4000-8000-000000000005",
        title: "Dinner",
        allDay: false,
        startsOn: null,
        startsAt: `${day}T09:00:00.000Z`,
        tz: "UTC",
      }),
    ]);
    const html = renderToStaticMarkup(
      await EventsUpcomingPage({ context: context(db), actions: { remove: noop, leave: noop, update: noop, create: noop } }),
    );
    expect(html).toContain("Upcoming");
    expect(html).toContain("Dinner");
    expect(html).toContain("09:00");
    expect(html).toContain("Family trip");
    expect(html).toContain("All day");
    expect(html.indexOf("Dinner")).toBeLessThan(html.indexOf("Family trip"));
    expect(html).toContain(`href="/panel/dates?event=10000000-0000-4000-8000-000000000005"`);
    expect(html).toContain(`href="/panel/dates?edit=10000000-0000-4000-8000-000000000005"`);
    expect(html).toContain('data-category-chip="true"');
    // The type filter offers the grouped catalogue plus reserved source.
    expect(html).toContain('<optgroup label="Family">');
    expect(html).toContain('<optgroup label="Home and life">');
    expect(html).toContain('<option value="trip">Trip</option>');
    expect(html).toContain('<option value="paperwork">Paperwork</option>');
    expect(html).toContain('<option value="source">Linked event</option>');
  });

  it("shows a future event further than 30 days away", async () => {
    const later = new Date(Date.now() + 45 * DAY);
    const day = later.toISOString().slice(0, 10);
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000006",
        title: "Renovar seguro",
        allDay: true,
        startsOn: day,
        startsAt: `${day}T09:00:00.000Z`,
        tz: "UTC",
      }),
    ]);
    const html = renderToStaticMarkup(
      await EventsUpcomingPage({ context: context(db), actions: { remove: noop, leave: noop, update: noop, create: noop } }),
    );
    expect(html).toContain("Renovar seguro");
    expect(html).toContain("All day");
    expect(html).not.toContain("No upcoming events.");
  });
});

describe("Events panel detail", () => {
  it("shows the event, participants, reminders, notes and last edit with actions", async () => {
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000010",
        title: "Cumple de Luis",
        kind: "birthday",
        recurrence: "yearly",
        participants: [
          { id: "p1", displayName: "Luis", userId: PARTICIPANT, sortOrder: 0 },
          { id: "p2", displayName: "Abuela", userId: null, sortOrder: 1 },
        ],
        reminders: [
          { value: 1, unit: "days" },
          { value: 3, unit: "hours" },
        ],
        notes: "Bring cake",
        last_edited_by: PARTICIPANT,
        last_edited_at: "2026-04-01T10:00:00.000Z",
      }),
    ]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(db, { event: "10000000-0000-4000-8000-000000000010" }),
        actions,
      }),
    );
    expect(html).toContain("Cumple de Luis");
    expect(html).toContain("Birthday");
    expect(html).toContain("Luis");
    expect(html).toContain("Abuela");
    expect(html).toContain("1 day before");
    expect(html).toContain("3 hours before");
    expect(html).toContain("Bring cake");
    expect(html).toContain("Last edited by Luis");
    expect(html).toContain("2026");
    expect(html).toContain('href="/panel/dates?edit=10000000-0000-4000-8000-000000000010"');
    expect(html).toContain('name="event"');
    expect(html).toContain("Delete event");
    // The owner cannot leave: the action is disabled and carries the domain error.
    expect(html).toContain('data-code="owner_cannot_leave"');
    expect(html).toContain("The event owner cannot leave.");
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Leave event<\/button>|<button[^>]*disabled=""[^>]*>Leave event<\/button>/);
  });

  it("lets a participant edit, delete and leave the event", async () => {
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000011",
        title: "Shared dinner",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-12T17:30:00.000Z",
        endsAt: null,
        participants: [{ id: "p1", displayName: "Luis", userId: PARTICIPANT, sortOrder: 0 }],
      }),
    ]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(
          db,
          { event: "10000000-0000-4000-8000-000000000011" },
          PARTICIPANT,
        ),
        actions,
      }),
    );
    expect(html).toContain("Shared dinner");
    expect(html).toContain("19:30");
    expect(html).toContain('href="/panel/dates?edit=10000000-0000-4000-8000-000000000011"');
    expect(html).toContain("Delete event");
    expect(html).toContain("Leave event");
    expect(html).not.toContain('data-code="owner_cannot_leave"');
    expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Leave event<\/button>/);
  });

  it("shows a linked source event with its date locked and a read-only link to the origin", async () => {
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000012",
        title: "Passport",
        kind: "source",
        source: { moduleKey: "papers", recordId: "doc-42", field: "expires_on" },
      }),
    ]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(db, { event: "10000000-0000-4000-8000-000000000012" }),
        actions,
      }),
    );
    expect(html).toContain("Passport");
    expect(html).toContain("Managed by Papers");
    expect(html).toContain("doc-42");
    expect(html).toContain("expires_on");
    expect(html).toContain('href="/panel/papers"');
    expect(html).toContain("Delete event");
  });

  it("shows the domain error and confirmation messages from the URL", async () => {
    const db = new FakeDb([
      event({ id: "10000000-0000-4000-8000-000000000013", title: "Cumple" }),
    ]);
    const failed = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(db, {
          event: "10000000-0000-4000-8000-000000000013",
          error: "owner_cannot_leave",
        }),
        actions,
      }),
    );
    expect(failed).toContain("The event owner cannot leave.");
    const deleted = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { ok: "deleted" }), actions }),
    );
    expect(deleted).toContain("Event deleted.");
  });
});

describe("Events panel participant selector (endpoint 08)", () => {
  it("offers only people with access through the participant-candidates use case", async () => {
    const db = new FakeDb([]);
    const result = await participantCandidatesCase({ events: { db } }, {});
    expect(result.candidates).toEqual([
      { id: OWNER, displayName: "Ana" },
      { id: PARTICIPANT, displayName: "Luis" },
    ]);
    expect(result.candidates.some((candidate) => candidate.id === NO_ACCESS)).toBe(false);
    const query = db.queries.find((sql) => sql.includes("from public.profiles p"));
    expect(query).toBeDefined();
    expect(query).toContain("public.module_registry");
    expect(query).toContain("public.user_modules");
    expect(query).toContain("m.state = 'active'");
    expect(query).toContain("u.revoked_at is null");
  });
});

describe("Events panel create and edit form", () => {
  it("offers the three time shapes, reminder editor and only participants with access", async () => {
    const db = new FakeDb([]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({ context: context(db, { new: "1" }), actions }),
    );
    expect(html).toContain("New event");
    expect(html).toContain('name="title"');
    expect(html).toContain('name="kind"');
    // Grouped category selector: 6 groups, all 18 categories, source not selectable.
    for (const group of ["family", "school", "health", "leisure_travel", "home_life", "other"]) {
      expect(html, group).toContain(`data-category-group="${group}"`);
    }
    for (const category of [
      "birthday",
      "anniversary",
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
      "reminder",
      "work",
      "other",
    ]) {
      expect(html, category).toContain(`value="${category}"`);
    }
    expect(html).not.toContain('name="kind" required="" value="source"');
    expect(html).toContain("Leisure and travel");
    expect(html).toContain("Home and life");
    expect(html).toContain("Bill / payment");
    expect(html).toContain("Extracurricular");
    expect(html).toContain('name="timeShape"');
    expect(html).toContain('value="all_day"');
    expect(html).toContain('value="timed"');
    expect(html).toContain('value="range"');
    // The time select uses the shared select shape with a decorative chevron.
    expect(html).toContain("appearance-none");
    expect(html).toContain('class="pointer-events-none absolute inset-y-0 right-3 flex items-center text-muted-foreground"');
    // Only the selected time shape's fields are mounted: all-day by default.
    expect(html).toContain('name="startsOn"');
    expect(html).toContain('name="endsOn"');
    expect(html).not.toContain('name="startsDate"');
    expect(html).not.toContain('name="startsTime"');
    expect(html).not.toContain('name="endsDate"');
    expect(html).not.toContain('name="endsTime"');
    // No empty placeholder reminder rows: a new event starts with none and
    // offers an add button.
    expect(html).not.toContain('name="reminder_value"');
    expect(html).not.toContain('name="reminder_unit"');
    expect(html).toContain("No reminders.");
    expect(html).toContain("Add reminder");
    expect(html).toContain("At most 5 reminders.");
    expect(html).not.toContain("Leave a value empty");
    expect(html).toContain('role="combobox"');
    expect(html).toContain('placeholder="Search people…"');
    expect(html).toContain("People with access");
    expect(html).not.toContain("Marta");
    expect(html).not.toContain(NO_ACCESS);
    expect(html).toContain("Guests");
    expect(html).toContain("Guest without an account");
    expect(html).toContain("Add guest");
    expect(html).toContain("Guests without an account: only their name is saved.");
    expect(html).not.toContain("Free-text participants");
    expect(html).toContain("Create event");
  });

  it("renders only the timed fields for a timed event and the end fields for a range", async () => {
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000030",
        title: "Dinner",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-12T17:30:00.000Z",
        endsAt: null,
        reminders: [{ value: 2, unit: "hours" }],
      }),
      event({
        id: "10000000-0000-4000-8000-000000000031",
        title: "Shift",
        allDay: false,
        startsOn: null,
        startsAt: "2026-04-12T17:30:00.000Z",
        endsAt: "2026-04-12T20:00:00.000Z",
      }),
    ]);
    const timed = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(db, { edit: "10000000-0000-4000-8000-000000000030" }),
        actions,
      }),
    );
    expect(timed).toContain('name="startsDate"');
    expect(timed).toContain('value="2026-04-12"');
    expect(timed).toContain('name="startsTime"');
    expect(timed).toContain('value="19:30"');
    expect(timed).not.toContain('name="endsDate"');
    expect(timed).not.toContain('name="endsTime"');
    expect(timed).not.toContain('name="startsOn"');
    expect(timed).not.toContain('name="endsOn"');
    // The existing reminder is shown with its value and unit.
    expect(timed).toContain('name="reminder_value"');
    expect(timed).toContain('name="reminder_unit"');
    expect(timed).toContain('value="2"');

    const range = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(db, { edit: "10000000-0000-4000-8000-000000000031" }),
        actions,
      }),
    );
    expect(range).toContain('name="startsDate"');
    expect(range).toContain('name="startsTime"');
    expect(range).toContain('name="endsDate"');
    expect(range).toContain('value="2026-04-12"');
    expect(range).toContain('name="endsTime"');
    expect(range).toContain('value="22:00"');
    expect(range).not.toContain('name="startsOn"');
    expect(range).not.toContain('name="endsOn"');
  });

  it("prefills the edit form and hides date controls for a linked source event", async () => {
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000020",
        title: "Family trip",
        allDay: true,
        startsOn: "2026-04-29",
        endsOn: "2026-05-02",
        reminders: [{ value: 2, unit: "days" }],
        notes: "Pack",
      }),
      event({
        id: "10000000-0000-4000-8000-000000000021",
        title: "Passport",
        kind: "source",
        source: { moduleKey: "papers", recordId: "doc-42", field: "expires_on" },
        notes: "Linked",
        reminders: [{ value: 1, unit: "days" }],
      }),
    ]);
    const local = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(db, { edit: "10000000-0000-4000-8000-000000000020" }),
        actions,
      }),
    );
    expect(local).toContain("Edit event");
    expect(local).toContain('value="Family trip"');
    expect(local).toContain('value="2026-04-29"');
    expect(local).toContain('value="2026-05-02"');
    expect(local).toContain('value="2"');
    expect(local).toContain("Pack");
    expect(local).toContain('name="timeShape"');
    expect(local).toContain("Save event");
    expect(local).toContain('name="kind"');
    expect(local).toMatch(/name="kind" checked="" value="reminder"/);
    expect(local).toContain('value="trip"');
    expect(local).toContain('value="paperwork"');

    const source = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(db, { edit: "10000000-0000-4000-8000-000000000021" }),
        actions,
      }),
    );
    expect(source).toContain("Edit event");
    expect(source).toContain("Passport");
    expect(source).toContain("All day on");
    expect(source).toContain("Managed by Papers");
    expect(source).toContain('href="/panel/papers"');
    expect(source).not.toContain('name="timeShape"');
    expect(source).not.toContain('name="startsOn"');
    expect(source).not.toContain('name="startsDate"');
    expect(source).not.toContain('name="kind"');
    expect(source).toContain('name="title"');
    expect(source).toContain('name="reminder_value"');
    expect(source).toContain('value="1"');
    expect(source).toContain('name="reminder_unit"');
    expect(source).toContain("Save event");
  });

  it("hides the participant controls from a non-creator editor and shows the read-only list", async () => {
    const db = new FakeDb([
      event({
        id: "10000000-0000-4000-8000-000000000022",
        title: "Shared dinner",
        participants: [{ id: "p1", displayName: "Luis", userId: PARTICIPANT, sortOrder: 0 }],
      }),
    ]);
    const html = renderToStaticMarkup(
      await EventsOverviewPage({
        context: context(
          db,
          { edit: "10000000-0000-4000-8000-000000000022" },
          PARTICIPANT,
        ),
        actions,
      }),
    );
    expect(html).toContain("Luis");
    expect(html).not.toContain('name="participant_user"');
    expect(html).toContain("Only the creator can manage participants.");
  });
});
