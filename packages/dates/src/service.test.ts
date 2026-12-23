import { describe, expect, it } from "vitest";
import { EventsDomainError } from "./domain/errors";
import {
  createEvent,
  deleteEvent,
  getEvent,
  leaveEvent,
  listEvents,
  participantCandidates,
  upcomingEvents,
  updateEvent,
  type EventsDb,
  type EventsDeps,
  type EventView,
} from "./service";

const NOW = "2026-12-20T10:00:00.000Z";
const OWNER = "33333333-3333-4333-8333-333333333333";
const OTHER = "44444444-4444-4444-8444-444444444444";
const THIRD = "55555555-5555-4555-8555-555555555555";

type Statement = { sql: string; params: unknown[] };

interface FakeProfile {
  id: string;
  displayName: string;
  accessible: boolean;
}

interface StoredEvent {
  id: string;
  title: string;
  kind: string;
  recurrence: string;
  all_day: boolean;
  starts_on_text: string | null;
  ends_on_text: string | null;
  starts_at: string;
  ends_at: string | null;
  tz: string;
  notes: string | null;
  reminder_spec: unknown;
  created_by: string | null;
  last_edited_by: string | null;
  last_edited_at: string | null;
  source_module_key: string | null;
  source_record_id: string | null;
  source_field: string | null;
  archived_at: string | null;
  dismissed_at: string | null;
  dismissed_by?: string | null;
  created_at: string;
  updated_at: string;
}

interface StoredParticipant {
  id: string;
  event_id: string;
  display_name: string;
  user_id: string | null;
  sort_order: number;
  created_at: string;
}

interface StoredReminder {
  id: string;
  event_id: string;
  value: number;
  unit: string;
  occurrence_at: string;
  remind_at: string;
  state: string;
  reason_code: string | null;
  sent_at: string | null;
  updated_at?: string;
}

class FakeEventsDb {
  readonly statements: Statement[] = [];
  readonly events = new Map<string, StoredEvent>();
  readonly participants: StoredParticipant[] = [];
  readonly reminders: StoredReminder[] = [];
  readonly profiles = new Map<string, FakeProfile>();
  settings: Record<string, unknown>;
  private counter = 0;

  constructor(options: { settings?: Record<string, unknown> } = {}) {
    this.settings = {
      "localization.timezone": "UTC",
      "dates.max_reminders": 5,
      ...options.settings,
    };
    for (const profile of [
      { id: OWNER, displayName: "Ana", accessible: true },
      { id: OTHER, displayName: "Luis", accessible: true },
      { id: THIRD, displayName: "Marta", accessible: false },
    ]) {
      this.profiles.set(profile.id, profile);
    }
  }

  nextId(): string {
    this.counter += 1;
    return `10000000-0000-4000-8000-${String(this.counter).padStart(12, "0")}`;
  }

  seedEvent(overrides: Partial<StoredEvent> = {}): StoredEvent {
    const id = overrides.id ?? this.nextId();
    const row: StoredEvent = {
      id,
      title: "Cumple",
      kind: "reminder",
      recurrence: "none",
      all_day: false,
      starts_on_text: null,
      ends_on_text: null,
      starts_at: "2026-12-25T09:00:00.000Z",
      ends_at: null,
      tz: "UTC",
      notes: null,
      reminder_spec: [],
      created_by: OWNER,
      last_edited_by: OWNER,
      last_edited_at: NOW,
      source_module_key: null,
      source_record_id: null,
      source_field: null,
      archived_at: null,
      dismissed_at: null,
      created_at: NOW,
      updated_at: NOW,
      ...overrides,
    };
    this.events.set(id, row);
    return row;
  }

  seedParticipant(eventId: string, userId: string, displayName = "Luis"): StoredParticipant {
    const row: StoredParticipant = {
      id: this.nextId(),
      event_id: eventId,
      display_name: displayName,
      user_id: userId,
      sort_order: this.participants.filter((p) => p.event_id === eventId).length,
      created_at: NOW,
    };
    this.participants.push(row);
    return row;
  }

  private isAudience(event: StoredEvent, userId: string): boolean {
    return (
      event.created_by === userId ||
      this.participants.some((p) => p.event_id === event.id && p.user_id === userId)
    );
  }

  private async queryHandler(sql: string, params: unknown[]): Promise<{ rows: Record<string, unknown>[] }> {
    const s = sql.replace(/\s+/g, " ").trim();

    if (s.includes("from public.settings where key = $1")) {
      const key = String(params[0]);
      return key in this.settings ? { rows: [{ value: this.settings[key] }] } : { rows: [] };
    }

    if (s.includes("from public.profiles p") && s.includes("where p.id = $1")) {
      const profile = this.profiles.get(String(params[0]));
      if (!profile || !profile.accessible) return { rows: [] };
      return { rows: [{ id: profile.id, display_name: profile.displayName }] };
    }

    if (s.includes("from public.profiles p") && s.includes("where p.deactivated_at is null")) {
      const pattern = params[1];
      const query =
        typeof pattern === "string"
          ? pattern.replace(/%/g, "").replace(/\\([\\%_])/g, "$1").toLowerCase()
          : null;
      return {
        rows: [...this.profiles.values()]
          .filter((profile) => profile.accessible)
          .filter((profile) => query === null || profile.displayName.toLowerCase().includes(query))
          .sort((a, b) => a.displayName.localeCompare(b.displayName) || a.id.localeCompare(b.id))
          .map((profile) => ({ id: profile.id, display_name: profile.displayName })),
      };
    }

    if (s.startsWith("insert into module_dates.dates_events")) {
      const id = this.nextId();
      const row: StoredEvent = {
        id,
        title: String(params[0]),
        kind: String(params[1]),
        recurrence: String(params[2]),
        all_day: params[3] === true,
        starts_on_text: (params[4] as string | null) ?? null,
        ends_on_text: (params[5] as string | null) ?? null,
        starts_at: String(params[6]),
        ends_at: (params[7] as string | null) ?? null,
        tz: String(params[8]),
        notes: (params[9] as string | null) ?? null,
        reminder_spec: JSON.parse(String(params[10])) as unknown,
        created_by: params[11] === null ? null : String(params[11]),
        last_edited_by: params[11] === null ? null : String(params[11]),
        last_edited_at: String(params[12]),
        source_module_key: null,
        source_record_id: null,
        source_field: null,
        archived_at: null,
        dismissed_at: null,
        created_at: String(params[12]),
        updated_at: String(params[12]),
      };
      this.events.set(id, row);
      return { rows: [{ id }] };
    }

    if (s.startsWith("insert into module_dates.dates_event_participants")) {
      this.participants.push({
        id: this.nextId(),
        event_id: String(params[0]),
        display_name: String(params[1]),
        user_id: params[2] === null ? null : String(params[2]),
        sort_order: Number(params[3]),
        created_at: NOW,
      });
      return { rows: [] };
    }

    if (s.startsWith("insert into module_dates.dates_event_reminders")) {
      const eventId = String(params[0]);
      const value = Number(params[1]);
      const unit = String(params[2]);
      const occurrenceAt = String(params[3]);
      const exists = this.reminders.some(
        (row) =>
          row.event_id === eventId &&
          row.value === value &&
          row.unit === unit &&
          row.occurrence_at === occurrenceAt &&
          row.state !== "cancelled",
      );
      if (!exists) {
        this.reminders.push({
          id: this.nextId(),
          event_id: eventId,
          value,
          unit,
          occurrence_at: occurrenceAt,
          remind_at: String(params[4]),
          state: "scheduled",
          reason_code: null,
          sent_at: null,
        });
      }
      return { rows: [] };
    }

    if (s.startsWith("select e.id, e.title") && s.includes("from module_dates.dates_events e")) {
      let rows = [...this.events.values()];
      if (s.includes("and e.starts_at >= $2")) {
        const userId = String(params[0]);
        const from = String(params[1]);
        const until = params[2] === null || params[2] === undefined ? null : String(params[2]);
        const limit = Number(s.match(/limit (\d+)/)?.[1] ?? Number.POSITIVE_INFINITY);
        rows = rows
          .filter((event) => event.archived_at === null && event.dismissed_at === null)
          .filter((event) => this.isAudience(event, userId))
          .filter(
            (event) =>
              event.starts_at >= from && (until === null || event.starts_at <= until),
          )
          .sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.id.localeCompare(b.id))
          .slice(0, limit);
      } else if (s.includes("and ($2::text is null or e.kind = $2)")) {
        const userId = String(params[0]);
        const kind = params[1] === null ? null : String(params[1]);
        rows = rows
          .filter((event) => event.archived_at === null && event.dismissed_at === null)
          .filter((event) => this.isAudience(event, userId))
          .filter((event) => kind === null || event.kind === kind)
          .sort((a, b) => a.starts_at.localeCompare(b.starts_at) || a.id.localeCompare(b.id));
      } else if (s.includes("e.created_by = $2")) {
        const id = String(params[0]);
        const userId = String(params[1]);
        rows = rows.filter(
          (event) =>
            event.id === id &&
            event.archived_at === null &&
            event.dismissed_at === null &&
            this.isAudience(event, userId),
        );
      } else if (s.includes("where e.id = $1 limit 1")) {
        const id = String(params[0]);
        rows = rows.filter((event) => event.id === id);
      }
      return { rows: rows as unknown as Record<string, unknown>[] };
    }

    if (s.startsWith("select id, event_id, display_name, user_id, sort_order")) {
      const ids = params[0] as string[];
      const rows = this.participants
        .filter((p) => ids.includes(p.event_id))
        .sort(
          (a, b) =>
            a.event_id.localeCompare(b.event_id) ||
            a.sort_order - b.sort_order ||
            a.created_at.localeCompare(b.created_at) ||
            a.id.localeCompare(b.id),
        );
      return { rows: rows as unknown as Record<string, unknown>[] };
    }

    if (s.startsWith("select id, value, unit, occurrence_at, remind_at, state")) {
      const eventId = String(params[0]);
      return {
        rows: this.reminders
          .filter((reminder) => reminder.event_id === eventId)
          .map((reminder) => ({ ...reminder })) as unknown as Record<string, unknown>[],
      };
    }

    if (s.startsWith("update module_dates.dates_event_reminders")) {
      if (s.includes("reason_code = $2") && s.includes("where id = $1")) {
        for (const reminder of this.reminders) {
          if (reminder.id === String(params[0]) && reminder.state === "scheduled") {
            reminder.state = "cancelled";
            reminder.reason_code = String(params[1]);
            reminder.updated_at = String(params[2]);
          }
        }
        return { rows: [] };
      }
      const eventId = String(params[0]);
      const reason = s.includes("'dismissed'") ? "dismissed" : "archived";
      for (const reminder of this.reminders) {
        if (reminder.event_id === eventId && reminder.state === "scheduled") {
          reminder.state = "cancelled";
          reminder.reason_code = reason;
          reminder.updated_at = String(params[1]);
        }
      }
      return { rows: [] };
    }

    if (s.startsWith("update module_dates.dates_events set title = $2")) {
      const event = this.events.get(String(params[0]));
      if (event) {
        event.title = String(params[1]);
        event.notes = (params[2] as string | null) ?? null;
        event.kind = String(params[3]);
        event.recurrence = String(params[4]);
        event.all_day = params[5] === true;
        event.starts_on_text = (params[6] as string | null) ?? null;
        event.ends_on_text = (params[7] as string | null) ?? null;
        event.starts_at = String(params[8]);
        event.ends_at = (params[9] as string | null) ?? null;
        event.reminder_spec = JSON.parse(String(params[10])) as unknown;
        event.last_edited_by = String(params[11]);
        event.last_edited_at = String(params[12]);
        event.updated_at = String(params[12]);
      }
      return { rows: [] };
    }

    if (s.startsWith("update module_dates.dates_events set dismissed_at = $2")) {
      const event = this.events.get(String(params[0]));
      if (event) {
        event.dismissed_at = String(params[1]);
        event.dismissed_by = String(params[2]);
        if (s.includes("reminder_spec = '[]'::jsonb")) event.reminder_spec = [];
        event.last_edited_by = String(params[2]);
        event.last_edited_at = String(params[1]);
        event.updated_at = String(params[1]);
      }
      return { rows: [] };
    }

    if (s.startsWith("update module_dates.dates_events set archived_at = $2")) {
      const event = this.events.get(String(params[0]));
      if (event) {
        event.archived_at = String(params[1]);
        event.last_edited_by = String(params[2]);
        event.last_edited_at = String(params[1]);
        event.updated_at = String(params[1]);
      }
      return { rows: [] };
    }

    if (s.startsWith("update module_dates.dates_events set last_edited_by = $2")) {
      const event = this.events.get(String(params[0]));
      if (event) {
        event.last_edited_by = String(params[1]);
        event.last_edited_at = String(params[2]);
        event.updated_at = String(params[2]);
      }
      return { rows: [] };
    }

    if (s.startsWith("delete from module_dates.dates_event_participants")) {
      if (s.includes("and user_id = $2")) {
        const eventId = String(params[0]);
        const userId = String(params[1]);
        for (let index = this.participants.length - 1; index >= 0; index -= 1) {
          const participant = this.participants[index]!;
          if (participant.event_id === eventId && participant.user_id === userId) {
            this.participants.splice(index, 1);
          }
        }
      } else {
        const eventId = String(params[0]);
        for (let index = this.participants.length - 1; index >= 0; index -= 1) {
          if (this.participants[index]!.event_id === eventId) this.participants.splice(index, 1);
        }
      }
      return { rows: [] };
    }

    if (s.startsWith("select id, created_by from module_dates.dates_events e")) {
      const event = this.events.get(String(params[0]));
      if (!event || event.archived_at !== null || event.dismissed_at !== null) return { rows: [] };
      return { rows: [{ id: event.id, created_by: event.created_by }] };
    }

    if (s.startsWith("select id from module_dates.dates_event_participants")) {
      const eventId = String(params[0]);
      const userId = String(params[1]);
      const rows = this.participants
        .filter((p) => p.event_id === eventId && p.user_id === userId)
        .map((p) => ({ id: p.id }));
      return { rows };
    }

    throw new Error(`unexpected query: ${s}`);
  }

  asDb(): EventsDb {
    return {
      query: (sql: string, params: unknown[] = []) => {
        this.statements.push({ sql, params });
        return this.queryHandler(sql, params);
      },
    };
  }
}

function depsWith(db: FakeEventsDb, options: { now?: string } = {}): EventsDeps {
  const fixed = new Date(options.now ?? NOW);
  return { db: db.asDb(), now: () => new Date(fixed.getTime()) };
}

async function rejected(run: () => Promise<unknown>): Promise<EventsDomainError> {
  return run().then(
    () => {
      throw new Error("expected an EventsDomainError");
    },
    (error: unknown) => {
      expect(error).toBeInstanceOf(EventsDomainError);
      return error as EventsDomainError;
    },
  );
}

describe("createEvent", () => {
  it("creates an all-day event with allDay and startsOn and derives its tz anchor", async () => {
    const db = new FakeEventsDb({ settings: { "localization.timezone": "Europe/Madrid" } });
    const event = await createEvent(depsWith(db), OWNER, {
      title: "  Cumple de Ana  ",
      kind: "birthday",
      allDay: true,
      startsOn: "2027-04-12",
    });
    expect(event).toMatchObject({
      title: "Cumple de Ana",
      kind: "birthday",
      recurrence: "yearly",
      allDay: true,
      startsOn: "2027-04-12",
      endsOn: null,
      startsAt: "2027-04-12T07:00:00.000Z",
      endsAt: null,
      tz: "Europe/Madrid",
      created_by: OWNER,
      last_edited_by: OWNER,
      last_edited_at: NOW,
    });
    const insert = db.statements.find((entry) => entry.sql.includes("insert into module_dates.dates_events"));
    expect(insert?.params.slice(0, 9)).toEqual([
      "Cumple de Ana",
      "birthday",
      "yearly",
      true,
      "2027-04-12",
      null,
      "2027-04-12T07:00:00.000Z",
      null,
      "Europe/Madrid",
    ]);
  });

  it("creates a timed instant and a timed range", async () => {
    const db = new FakeEventsDb();
    const instant = await createEvent(depsWith(db), OWNER, {
      title: "Dentista",
      kind: "reminder",
      startsAt: "2027-01-05T17:00:00Z",
    });
    expect(instant).toMatchObject({
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: "2027-01-05T17:00:00.000Z",
      endsAt: null,
      recurrence: "none",
    });
    const range = await createEvent(depsWith(db), OWNER, {
      title: "Viaje",
      kind: "reminder",
      allDay: false,
      startsAt: "2027-01-05T17:00:00Z",
      endsAt: "2027-01-06T08:00:00Z",
    });
    expect(range.endsAt).toBe("2027-01-06T08:00:00.000Z");
  });

  it("rejects incoherent time shapes including startsAt with allDay and endsAt <= startsAt", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    await expect(
      rejected(() =>
        createEvent(deps, OWNER, {
          title: "Bad",
          kind: "reminder",
          allDay: true,
          startsOn: "2027-04-12",
          startsAt: "2027-04-12T09:00:00Z",
        }),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });
    await expect(
      rejected(() =>
        createEvent(deps, OWNER, {
          title: "Bad",
          kind: "reminder",
          startsAt: "2027-04-12T09:00:00Z",
          endsAt: "2027-04-12T09:00:00Z",
        }),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });
    await expect(
      rejected(() =>
        createEvent(deps, OWNER, {
          title: "Bad",
          kind: "reminder",
          allDay: false,
          startsAt: "2027-04-12T09:00:00Z",
          endsOn: "2027-04-12",
        }),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });
    await expect(
      rejected(() =>
        createEvent(deps, OWNER, { title: "Bad", kind: "birthday", allDay: false, startsAt: "2027-04-12T09:00:00Z" }),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });
    expect(db.events.size).toBe(0);
  });

  it("refuses a source event and derives the next yearly occurrence from a past date", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    await expect(
      rejected(() =>
        createEvent(deps, OWNER, {
          title: "Doc",
          kind: "source" as unknown as "reminder",
          allDay: true,
          startsOn: "2027-04-12",
        }),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });

    const birthday = await createEvent(deps, OWNER, {
      title: "Cumple",
      kind: "birthday",
      allDay: true,
      startsOn: "1985-12-25",
    });
    expect(birthday.startsOn).toBe("1985-12-25");
    expect(birthday.startsAt).toBe("2026-12-25T09:00:00.000Z");
  });

  it("creates a new catalogue category with its style and changes category coherently", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    const bill = await createEvent(deps, OWNER, {
      title: "Luz",
      kind: "bill",
      allDay: true,
      startsOn: "2027-01-05",
    });
    expect(bill).toMatchObject({
      kind: "bill",
      recurrence: "none",
      category: {
        key: "bill",
        group_key: "home_life",
        color: "amber",
        icon: "receipt",
        group_color: "amber",
        group_icon: "home",
      },
    });

    const moved = await updateEvent(deps, OWNER, bill.id, { kind: "trip" });
    expect(moved).toMatchObject({
      kind: "trip",
      recurrence: "none",
      startsOn: "2027-01-05",
      category: { key: "trip", color: "sky", icon: "plane" },
    });

    const birthday = await updateEvent(deps, OWNER, bill.id, {
      kind: "birthday",
      allDay: true,
      startsOn: "1985-04-12",
    });
    expect(birthday).toMatchObject({
      kind: "birthday",
      recurrence: "yearly",
      allDay: true,
      startsOn: "1985-04-12",
      startsAt: "2027-04-12T09:00:00.000Z",
      category: { key: "birthday", group_key: "family", color: "rose", icon: "cake" },
    });

    // Turning a yearly birthday into a normal category keeps its next
    // occurrence instead of jumping back to the birth year.
    const reminder = await updateEvent(deps, OWNER, birthday.id, { kind: "reminder" });
    expect(reminder).toMatchObject({
      kind: "reminder",
      recurrence: "none",
      startsOn: "1985-04-12",
      startsAt: "2027-04-12T09:00:00.000Z",
    });

    // A non-annual timed event cannot become a yearly birthday directly.
    const timed = await createEvent(deps, OWNER, {
      title: "Cena",
      kind: "reminder",
      startsAt: "2027-01-05T17:00:00Z",
    });
    await expect(
      rejected(() => updateEvent(deps, OWNER, timed.id, { kind: "birthday" })),
    ).resolves.toMatchObject({ code: "validation_failed" });
  });

  it("validates reminders (max setting and past offsets) and materializes scheduled rows", async () => {
    const db = new FakeEventsDb({
      settings: { "dates.max_reminders": 2, "localization.timezone": "UTC" },
    });
    const deps = depsWith(db);
    const event = await createEvent(deps, OWNER, {
      title: "Cena",
      kind: "reminder",
      startsAt: "2026-12-22T20:00:00Z",
      reminders: [{ value: 1, unit: "days" }, { value: 2, unit: "hours" }],
    });
    expect(event.reminders).toEqual([
      { value: 1, unit: "days" },
      { value: 2, unit: "hours" },
    ]);
    expect(db.reminders).toHaveLength(2);
    expect(db.reminders.map((r) => r.remind_at).sort()).toEqual([
      "2026-12-21T20:00:00.000Z",
      "2026-12-22T18:00:00.000Z",
    ]);
    expect(db.reminders.every((r) => r.state === "scheduled")).toBe(true);

    await expect(
      rejected(() =>
        createEvent(deps, OWNER, {
          title: "Cena",
          kind: "reminder",
          startsAt: "2026-12-25T20:00:00Z",
          reminders: [
            { value: 1, unit: "days" },
            { value: 2, unit: "days" },
            { value: 3, unit: "days" },
          ],
        }),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });

    await expect(
      rejected(() =>
        createEvent(deps, OWNER, {
          title: "Tarde",
          kind: "reminder",
          startsAt: "2026-12-20T12:00:00Z",
          reminders: [{ value: 1, unit: "days" }],
        }),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });
  });

  it("only allows participants with access to the dates module", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    const event = await createEvent(deps, OWNER, {
      title: "Comida",
      kind: "reminder",
      startsAt: "2026-12-25T14:00:00Z",
      participants: [{ user_id: OTHER }, { display_name: "Abuela" }],
    });
    expect(event.participants).toEqual([
      expect.objectContaining({ displayName: "Luis", userId: OTHER, sortOrder: 0 }),
      expect.objectContaining({ displayName: "Abuela", userId: null, sortOrder: 1 }),
    ]);

    await expect(
      rejected(() =>
        createEvent(deps, OWNER, {
          title: "Comida",
          kind: "reminder",
          startsAt: "2026-12-25T14:00:00Z",
          participants: [{ user_id: THIRD }],
        }),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });
  });
});

describe("read and write audience", () => {
  it("lets any audience member edit and records last_edited_by/at", async () => {
    const db = new FakeEventsDb();
    const created = await createEvent(depsWith(db), OWNER, {
      title: "Cena",
      kind: "reminder",
      startsAt: "2026-12-22T20:00:00Z",
    });
    const original = created.id;
    db.seedParticipant(original, OTHER);
    const deps = depsWith(db, { now: "2026-12-21T08:00:00.000Z" });

    const edited = await updateEvent(deps, OTHER, original, { title: "Cena de Navidad" });
    expect(edited.title).toBe("Cena de Navidad");
    expect(edited.last_edited_by).toBe(OTHER);
    expect(edited.last_edited_at).toBe("2026-12-21T08:00:00.000Z");

    const forbidden = await rejected(() =>
      updateEvent(deps, OTHER, original, { participants: [{ display_name: "Marta" }] }),
    );
    expect(forbidden.code).toBe("forbidden");

    const creatorEdit = await updateEvent(depsWith(db), OWNER, original, {
      participants: [{ user_id: OTHER }, { display_name: "Ana" }],
    });
    expect(creatorEdit.participants).toHaveLength(2);
  });

  it("refuses local date edits of a source event with source_managed", async () => {
    const db = new FakeEventsDb();
    const source = db.seedEvent({
      kind: "source",
      all_day: true,
      starts_on_text: "2027-01-10",
      starts_at: "2027-01-10T09:00:00.000Z",
      recurrence: "none",
      source_module_key: "fixture",
      source_record_id: "doc-1",
      source_field: "expires_on",
    });
    const deps = depsWith(db);
    for (const patch of [
      { allDay: true },
      { startsOn: "2027-01-11" },
      { endsOn: "2027-01-12" },
      { startsAt: "2027-01-11T09:00:00Z" },
      { endsAt: "2027-01-11T10:00:00Z" },
      { startsOn: null },
      { kind: "trip" },
    ]) {
      const error = await rejected(() => updateEvent(deps, OWNER, source.id, patch as never));
      expect(error.code).toBe("source_managed");
    }

    const updated = await updateEvent(deps, OWNER, source.id, {
      title: "Título local",
      reminders: [{ value: 1, unit: "days" }],
    });
    expect(updated).toMatchObject({
      title: "Título local",
      source: { moduleKey: "fixture", recordId: "doc-1", field: "expires_on" },
      reminders: [{ value: 1, unit: "days" }],
    });
  });

  it("hides an event from someone outside the audience and from archived/dismissed reads", async () => {
    const db = new FakeEventsDb();
    const event = db.seedEvent();
    const deps = depsWith(db);
    await expect(rejected(() => getEvent(deps, OTHER, event.id))).resolves.toMatchObject({
      code: "not_found",
    });
    db.seedParticipant(event.id, OTHER);
    await expect(getEvent(deps, OTHER, event.id)).resolves.toMatchObject({ id: event.id });

    await updateEvent(deps, OWNER, event.id, { title: "Mía" });
    await expect(rejected(() => getEvent(deps, THIRD, event.id))).resolves.toMatchObject({
      code: "not_found",
    });
  });

  it("refuses a non-audience write as not found", async () => {
    const db = new FakeEventsDb();
    const event = db.seedEvent();
    const deps = depsWith(db);
    await expect(rejected(() => updateEvent(deps, OTHER, event.id, { title: "x" }))).resolves.toMatchObject({
      code: "not_found",
    });
    await expect(rejected(() => deleteEvent(deps, OTHER, event.id))).resolves.toMatchObject({
      code: "not_found",
    });
  });

  it("changes shape coherently, recomputes the anchor on a yearly event and re-arms reminders", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    const birthday = await createEvent(deps, OWNER, {
      title: "Cumple",
      kind: "birthday",
      allDay: true,
      startsOn: "1985-12-25",
      reminders: [{ value: 1, unit: "days" }],
    });
    const moved = await updateEvent(deps, OWNER, birthday.id, {
      allDay: true,
      startsOn: "1985-12-26",
      endsOn: "1985-12-27",
    });
    expect(moved).toMatchObject({
      allDay: true,
      startsOn: "1985-12-26",
      endsOn: "1985-12-27",
      startsAt: "2026-12-26T09:00:00.000Z",
      reminders: [{ value: 1, unit: "days" }],
    });
    expect(db.reminders.some((r) => r.state === "cancelled" && r.reason_code === "date_changed")).toBe(true);
    expect(db.reminders.some((r) => r.state === "scheduled" && r.occurrence_at === "2026-12-26T09:00:00.000Z")).toBe(
      true,
    );

    // A yearly event cannot stop being all-day.
    await expect(
      rejected(() =>
        updateEvent(deps, OWNER, birthday.id, {
          allDay: false,
          startsAt: "2027-01-02T10:00:00Z",
          endsAt: "2027-01-02T12:00:00Z",
        }),
      ),
    ).resolves.toMatchObject({ code: "validation_failed" });

    const reminder = await createEvent(deps, OWNER, {
      title: "Viaje",
      kind: "reminder",
      allDay: true,
      startsOn: "2026-12-25",
      endsOn: "2026-12-27",
      reminders: [{ value: 1, unit: "days" }],
    });
    const timed = await updateEvent(deps, OWNER, reminder.id, {
      allDay: false,
      startsAt: "2026-12-25T10:00:00Z",
      endsAt: "2026-12-25T12:00:00Z",
    });
    expect(timed).toMatchObject({
      allDay: false,
      startsOn: null,
      endsOn: null,
      startsAt: "2026-12-25T10:00:00.000Z",
      endsAt: "2026-12-25T12:00:00.000Z",
      reminders: [{ value: 1, unit: "days" }],
    });
  });
});

describe("delete, leave and detail", () => {
  it("archives a local event and cancels scheduled reminders; any audience can delete", async () => {
    const db = new FakeEventsDb();
    const event = db.seedEvent({ starts_at: "2026-12-25T09:00:00.000Z" });
    db.seedParticipant(event.id, OTHER);
    db.reminders.push({
      id: db.nextId(),
      event_id: event.id,
      value: 1,
      unit: "days",
      occurrence_at: "2026-12-25T09:00:00.000Z",
      remind_at: "2026-12-24T09:00:00.000Z",
      state: "scheduled",
      reason_code: null,
      sent_at: null,
    });
    await deleteEvent(depsWith(db), OTHER, event.id);
    const stored = db.events.get(event.id)!;
    expect(stored.archived_at).toBe(NOW);
    expect(stored.last_edited_by).toBe(OTHER);
    expect(db.reminders[0]).toMatchObject({ state: "cancelled", reason_code: "archived" });
  });

  it("dismisses a source projection without deleting the row", async () => {
    const db = new FakeEventsDb();
    const source = db.seedEvent({
      kind: "source",
      all_day: true,
      starts_on_text: "2027-01-10",
      starts_at: "2027-01-10T09:00:00.000Z",
      reminder_spec: [{ value: 1, unit: "days" }],
      source_module_key: "fixture",
      source_record_id: "doc-1",
      source_field: "expires_on",
    });
    db.seedParticipant(source.id, OTHER);
    db.reminders.push({
      id: db.nextId(),
      event_id: source.id,
      value: 1,
      unit: "days",
      occurrence_at: "2027-01-10T09:00:00.000Z",
      remind_at: "2027-01-09T09:00:00.000Z",
      state: "scheduled",
      reason_code: null,
      sent_at: null,
    });
    await deleteEvent(depsWith(db), OTHER, source.id);
    const stored = db.events.get(source.id)!;
    expect(stored.dismissed_at).toBe(NOW);
    expect(stored.dismissed_by).toBe(OTHER);
    expect(stored.reminder_spec).toEqual([]);
    expect(db.events.has(source.id)).toBe(true);
    expect(db.reminders[0]).toMatchObject({ state: "cancelled", reason_code: "dismissed" });
  });

  it("rejects leaving as the creator and as a non-participant, and deletes the row on leave", async () => {
    const db = new FakeEventsDb();
    const event = db.seedEvent();
    const deps = depsWith(db);
    await expect(rejected(() => leaveEvent(deps, OWNER, event.id))).resolves.toMatchObject({
      code: "owner_cannot_leave",
    });
    await expect(rejected(() => leaveEvent(deps, OTHER, event.id))).resolves.toMatchObject({
      code: "not_found",
    });
    db.seedParticipant(event.id, OTHER);
    await leaveEvent(deps, OTHER, event.id);
    expect(db.participants.filter((p) => p.event_id === event.id)).toEqual([]);
    expect(db.events.get(event.id)?.last_edited_by).toBe(OTHER);
    await expect(rejected(() => getEvent(deps, OTHER, event.id))).resolves.toMatchObject({
      code: "not_found",
    });
  });

  it("returns the detail with participants, source and last edit", async () => {
    const db = new FakeEventsDb();
    const source = db.seedEvent({
      kind: "source",
      all_day: true,
      starts_on_text: "2027-01-10",
      starts_at: "2027-01-10T09:00:00.000Z",
      source_module_key: "fixture",
      source_record_id: "doc-1",
      source_field: "expires_on",
      last_edited_by: OTHER,
      last_edited_at: "2026-12-19T00:00:00.000Z",
    });
    db.seedParticipant(source.id, OTHER);
    const detail = await getEvent(depsWith(db), OTHER, source.id);
    expect(detail).toMatchObject({
      id: source.id,
      source: { moduleKey: "fixture", recordId: "doc-1", field: "expires_on" },
      last_edited_by: OTHER,
      last_edited_at: "2026-12-19T00:00:00.000Z",
      participants: [{ displayName: "Luis", userId: OTHER }],
    });
  });
});

describe("lists, upcoming and candidates", () => {
  it("filters GET by all-day day ranges, timed range overlap and yearly projection", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    db.seedEvent({
      title: "Día",
      all_day: true,
      starts_on_text: "2026-04-12",
      starts_at: "2026-04-12T07:00:00.000Z",
      tz: "Europe/Madrid",
    });
    db.seedEvent({
      title: "Rango días",
      all_day: true,
      starts_on_text: "2026-04-10",
      ends_on_text: "2026-04-15",
      starts_at: "2026-04-10T07:00:00.000Z",
      tz: "Europe/Madrid",
    });
    db.seedEvent({
      title: "Rango horas",
      starts_at: "2026-04-11T22:00:00.000Z",
      ends_at: "2026-04-12T08:00:00.000Z",
    });
    db.seedEvent({
      title: "Cumple",
      kind: "birthday",
      recurrence: "yearly",
      all_day: true,
      starts_on_text: "1985-04-12",
      starts_at: "2027-04-12T09:00:00.000Z",
    });
    db.seedEvent({
      title: "Fuera",
      all_day: true,
      starts_on_text: "2026-05-01",
      starts_at: "2026-05-01T09:00:00.000Z",
    });
    db.seedEvent({
      title: "Ajeno",
      created_by: THIRD,
      all_day: true,
      starts_on_text: "2026-04-12",
      starts_at: "2026-04-12T09:00:00.000Z",
    });

    const events = await listEvents(deps, OWNER, { from: "2026-04-12", to: "2026-04-12" });
    expect(events.map((event) => event.title).sort()).toEqual([
      "Cumple",
      "Día",
      "Rango días",
      "Rango horas",
    ]);

    const shared = db.seedEvent({
      title: "Compartido",
      all_day: true,
      starts_on_text: "2026-04-12",
      starts_at: "2026-04-12T09:00:00.000Z",
    });
    db.seedParticipant(shared.id, OTHER);
    const forOther = await listEvents(deps, OTHER, { from: "2026-04-12", to: "2026-04-12" });
    expect(forOther.map((event) => event.title)).toEqual(["Compartido"]);

    const birthdays = await listEvents(deps, OWNER, {
      from: "2026-04-01",
      to: "2026-04-30",
      kind: "birthday",
    });
    expect(birthdays.map((event) => event.title)).toEqual(["Cumple"]);
  });

  it("lists upcoming events inside the day window ordered by start", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    db.seedEvent({ title: "Luego", starts_at: "2027-01-10T09:00:00.000Z" });
    db.seedEvent({ title: "Antes", starts_at: "2026-12-25T09:00:00.000Z" });
    db.seedEvent({ title: "Pasado", starts_at: "2026-12-19T09:00:00.000Z" });
    db.seedEvent({ title: "Lejano", starts_at: "2027-03-01T09:00:00.000Z" });

    const upcoming: EventView[] = await upcomingEvents(deps, OWNER, { days: 30 });
    expect(upcoming.map((event) => event.title)).toEqual(["Antes", "Luego"]);

    const week = await upcomingEvents(deps, OWNER, { days: 7 });
    expect(week.map((event) => event.title)).toEqual(["Antes"]);

    await expect(rejected(() => upcomingEvents(deps, OWNER, { days: 366 }))).resolves.toMatchObject({
      code: "validation_failed",
    });
    await expect(rejected(() => upcomingEvents(deps, OWNER, { days: 0 }))).resolves.toMatchObject({
      code: "validation_failed",
    });
  });

  it("lists upcoming events months ahead when days is omitted, still filtering audience and dismissal", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    db.seedEvent({ title: "Febrero", starts_at: "2027-02-05T09:00:00.000Z" });
    db.seedEvent({ title: "Antes", starts_at: "2026-12-25T09:00:00.000Z" });
    db.seedEvent({ title: "Pasado", starts_at: "2026-12-19T09:00:00.000Z" });
    db.seedEvent({ title: "Lejano", starts_at: "2027-03-01T09:00:00.000Z" });
    const shared = db.seedEvent({ title: "Compartido", starts_at: "2027-01-05T09:00:00.000Z" });
    db.seedParticipant(shared.id, OTHER);
    db.seedEvent({ title: "Archivado", starts_at: "2027-02-10T09:00:00.000Z", archived_at: NOW });
    db.seedEvent({ title: "Descartado", starts_at: "2027-02-11T09:00:00.000Z", dismissed_at: NOW });
    db.seedEvent({ title: "Ajeno", created_by: THIRD, starts_at: "2027-02-12T09:00:00.000Z" });

    const upcoming = await upcomingEvents(deps, OWNER);
    expect(upcoming.map((event) => event.title)).toEqual(["Antes", "Compartido", "Febrero", "Lejano"]);

    const sharedByOther = await upcomingEvents(deps, OTHER);
    expect(sharedByOther.map((event) => event.title)).toEqual(["Compartido"]);

    const bounded = await upcomingEvents(deps, OWNER, { days: 30 });
    expect(bounded.map((event) => event.title)).toEqual(["Antes", "Compartido"]);
  });

  it("caps an unbounded upcoming list at 50 events ordered by start", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    for (let index = 0; index < 55; index += 1) {
      const day = String((index % 28) + 1).padStart(2, "0");
      const month = index < 28 ? "01" : "02";
      db.seedEvent({
        title: `Evento ${String(index).padStart(2, "0")}`,
        starts_at: `2027-${month}-${day}T09:00:${String(index % 60).padStart(2, "0")}.000Z`,
      });
    }
    const upcoming = await upcomingEvents(deps, OWNER);
    expect(upcoming).toHaveLength(50);
    const starts = upcoming.map((event) => event.startsAt);
    expect(starts).toEqual([...starts].sort());
  });

  it("offers only people with access as participant candidates", async () => {
    const db = new FakeEventsDb();
    const deps = depsWith(db);
    const all = await participantCandidates(deps);
    expect(all).toEqual([
      { id: OWNER, displayName: "Ana" },
      { id: OTHER, displayName: "Luis" },
    ]);
    expect(db.profiles.get(THIRD)?.accessible).toBe(false);
    const filtered = await participantCandidates(deps, { q: "lu" });
    expect(filtered).toEqual([{ id: OTHER, displayName: "Luis" }]);
    const query = db.statements.find((entry) => entry.sql.includes("from public.profiles p"));
    expect(query?.sql).toContain("public.user_modules");
    expect(query?.sql).toContain("revoked_at is null");
    expect(query?.sql).toContain("m.state = 'active'");
    expect(query?.params[0]).toBe("dates");
  });
});
