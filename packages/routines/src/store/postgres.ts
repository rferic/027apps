import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { enqueueEvent } from "@027apps/core/realtime/service.js";
import { EMPTY_PERSON_STATE, type PersonState, type RoutineSettings } from "../types";
import { DEFAULT_ROUTINE_SETTINGS } from "../types";
import { isValidTimeZone } from "../domain/datetime";
import type {
  HistoryCursor,
  HistoryRow,
  NewHistoryRow,
  OutboxNotice,
  ParticipantCandidate,
  RoutinesRepository,
  SnoozePersonStateInput,
  DismissPersonStateInput,
  StoredOccurrence,
  StoredRoutine,
} from "../usecases/ports";
import { ROUTINES_MODULE_KEY } from "../usecases/ports";

export interface PostgresRoutinesRepositoryOptions {
  db: QueryClient;
  withTransaction?: <T>(fn: (db: QueryClient) => Promise<T>) => Promise<T>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function iso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : new Date(String(value)).toISOString();
}

function textOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function intWithin(value: unknown, min: number, max: number, fallback: number): number {
  const parsed = typeof value === "number" ? value : Number(value);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) return fallback;
  return parsed;
}

function toStoredOccurrence(row: Record<string, unknown>): StoredOccurrence {
  return {
    id: String(row.id),
    routineId: String(row.routine_id),
    date: String(row.occurrence_date),
    time: String(row.scheduled_time),
    scheduledAt: iso(row.scheduled_at) ?? new Date(0).toISOString(),
    state: String(row.state) as StoredOccurrence["state"],
    resolvedBy: textOrNull(row.resolved_by),
    resolvedAt: iso(row.resolved_at),
    takeNotifiedAt: iso(row.take_notified_at),
  };
}

function toHistoryRow(row: Record<string, unknown>): HistoryRow {
  return {
    id: String(row.id),
    routineId: String(row.routine_id),
    occurrenceId: textOrNull(row.occurrence_id),
    occurrenceDate: String(row.occurrence_date),
    scheduledTime: String(row.scheduled_time),
    fromState: (textOrNull(row.from_state) as HistoryRow["fromState"]) ?? null,
    toState: String(row.to_state) as HistoryRow["toState"],
    actorId: textOrNull(row.actor_id),
    source: String(row.source) as HistoryRow["source"],
    note: textOrNull(row.note),
    createdAt: iso(row.created_at) ?? new Date(0).toISOString(),
  };
}

const OCCURRENCE_COLUMNS = `
  id, routine_id,
  to_char(occurrence_date, 'YYYY-MM-DD') as occurrence_date,
  to_char(scheduled_time, 'HH24:MI') as scheduled_time,
  scheduled_at, state, resolved_by, resolved_at, take_notified_at
`;

const HISTORY_COLUMNS = `
  id, routine_id, occurrence_id,
  to_char(occurrence_date, 'YYYY-MM-DD') as occurrence_date,
  to_char(scheduled_time, 'HH24:MI') as scheduled_time,
  from_state, to_state, actor_id, source, note, created_at
`;

/** Postgres adapter over the `module_routines` schema (service role). */
export function createPostgresRoutinesRepository(
  options: PostgresRoutinesRepositoryOptions,
): RoutinesRepository {
  const db = options.db;
  const withTransaction = options.withTransaction;

  async function loadRoutine(id: string): Promise<StoredRoutine | null> {
    if (!UUID.test(id)) return null;
    const { rows } = await db.query(
      `select id, title, category, notes,
              to_char(start_date, 'YYYY-MM-DD') as start_date,
              to_char(end_date, 'YYYY-MM-DD') as end_date,
              weekdays, tz, default_alarm_mode, sound_enabled, vibrate_enabled,
              paused_at, created_by, last_edited_by, last_edited_at,
              created_at, updated_at
         from module_routines.routines
        where id = $1
        limit 1`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    const { rows: timeRows } = await db.query(
      `select to_char(time_of_day, 'HH24:MI') as time_of_day
         from module_routines.routine_times
        where routine_id = $1
        order by sort_order asc, time_of_day asc`,
      [id],
    );
    const { rows: participantRows } = await db.query(
      `select p.user_id, p.is_creator, p.alarm_mode, p.courtesy_push, pr.display_name
         from module_routines.routine_participants p
         left join public.profiles pr on pr.id = p.user_id
        where p.routine_id = $1
        order by p.is_creator desc, p.created_at asc, p.id asc`,
      [id],
    );
    const weekdays = Array.isArray(row.weekdays)
      ? (row.weekdays as unknown[]).map(Number)
      : [];
    return {
      id: String(row.id),
      title: String(row.title),
      category: String(row.category) as StoredRoutine["category"],
      notes: textOrNull(row.notes),
      startDate: String(row.start_date),
      endDate: textOrNull(row.end_date),
      weekdays,
      tz: String(row.tz),
      defaultAlarmMode: String(row.default_alarm_mode) as StoredRoutine["defaultAlarmMode"],
      soundEnabled: row.sound_enabled === true,
      vibrateEnabled: row.vibrate_enabled === true,
      pausedAt: iso(row.paused_at),
      times: timeRows.map((entry) => String(entry.time_of_day)),
      participants: participantRows.map((entry) => ({
        userId: textOrNull(entry.user_id),
        isCreator: entry.is_creator === true,
        alarmMode: String(entry.alarm_mode) as StoredRoutine["participants"][number]["alarmMode"],
        courtesyPush: entry.courtesy_push === true,
        displayName: textOrNull(entry.display_name),
      })),
      createdBy: textOrNull(row.created_by),
      lastEditedBy: textOrNull(row.last_edited_by),
      lastEditedAt: iso(row.last_edited_at),
      createdAt: iso(row.created_at) ?? new Date(0).toISOString(),
      updatedAt: iso(row.updated_at) ?? new Date(0).toISOString(),
    };
  }

  async function insertTimes(routineId: string, times: readonly string[]): Promise<void> {
    if (times.length === 0) return;
    await db.query(
      `insert into module_routines.routine_times (routine_id, time_of_day, sort_order)
       select $1, entry.value::time, entry.ordinality - 1
         from unnest($2::text[]) with ordinality as entry(value, ordinality)`,
      [routineId, [...times]],
    );
  }

  return {
    async transaction<T>(fn: (repository: RoutinesRepository) => Promise<T>): Promise<T> {
      if (!withTransaction) return fn(this);
      return withTransaction(async (txDb) =>
        fn(createPostgresRoutinesRepository({ db: txDb })),
      );
    },

    async hasModuleAccess(userId: string): Promise<boolean> {
      if (!UUID.test(userId)) return false;
      const { rows } = await db.query(
        `select 1
           from public.profiles p
           join public.module_registry m on m.key = $2 and m.state = 'active'
          where p.id = $1
            and p.deactivated_at is null
            and (
              p.role in ('admin', 'super_admin')
              or m.is_public
              or exists (
                select 1 from public.user_modules u
                 where u.user_id = p.id
                   and u.module_key = $2
                   and u.revoked_at is null
              )
            )
          limit 1`,
        [userId, ROUTINES_MODULE_KEY],
      );
      return rows.length > 0;
    },

    async profileTimezone(userId: string): Promise<string | null> {
      if (!UUID.test(userId)) return null;
      const { rows } = await db.query("select timezone from public.profiles where id = $1", [
        userId,
      ]);
      const value = rows[0]?.timezone;
      return typeof value === "string" && isValidTimeZone(value) ? value : null;
    },

    async instanceTimezone(): Promise<string> {
      const { rows } = await db.query("select value from public.settings where key = $1", [
        "localization.timezone",
      ]);
      const value = rows[0]?.value;
      return typeof value === "string" && isValidTimeZone(value) ? value : "UTC";
    },

    async readSettings(): Promise<RoutineSettings> {
      const { rows } = await db.query(
        "select key, value from public.settings where category_key = $1",
        [ROUTINES_MODULE_KEY],
      );
      const map = new Map(rows.map((row) => [String(row.key), row.value]));
      const mode = String(map.get("routines.default_alarm_mode") ?? "");
      return {
        defaultAlarmMode:
          mode === "full_screen" || mode === "notification" || mode === "none"
            ? mode
            : DEFAULT_ROUTINE_SETTINGS.defaultAlarmMode,
        snoozeMinutes: intWithin(
          map.get("routines.snooze_minutes"),
          5,
          60,
          DEFAULT_ROUTINE_SETTINGS.snoozeMinutes,
        ),
        snoozeMax: intWithin(map.get("routines.snooze_max"), 1, 5, DEFAULT_ROUTINE_SETTINGS.snoozeMax),
        missedAfterMinutes: intWithin(
          map.get("routines.missed_after_minutes"),
          30,
          240,
          DEFAULT_ROUTINE_SETTINGS.missedAfterMinutes,
        ),
        maxTimesPerRoutine: intWithin(
          map.get("routines.max_times_per_routine"),
          1,
          24,
          DEFAULT_ROUTINE_SETTINGS.maxTimesPerRoutine,
        ),
      };
    },

    getRoutine: loadRoutine,

    async listRoutinesForUser(userId: string): Promise<StoredRoutine[]> {
      if (!UUID.test(userId)) return [];
      const { rows } = await db.query(
        `select r.id
           from module_routines.routines r
          where exists (
            select 1 from module_routines.routine_participants p
             where p.routine_id = r.id and p.user_id = $1
          )
          order by r.created_at desc, r.id desc`,
        [userId],
      );
      const routines: StoredRoutine[] = [];
      for (const row of rows) {
        const routine = await loadRoutine(String(row.id));
        if (routine) routines.push(routine);
      }
      return routines;
    },

    async createRoutine(data): Promise<StoredRoutine> {
      const { input } = data;
      const { rows } = await db.query(
        `insert into module_routines.routines
           (title, category, notes, start_date, end_date, weekdays, tz,
            default_alarm_mode, sound_enabled, vibrate_enabled,
            created_by, last_edited_by, last_edited_at, created_at, updated_at)
         values ($1, $2, $3, $4, $5, $6::smallint[], $7, $8, $9, $10, $11, $11, $12, $12, $12)
         returning id`,
        [
          input.title,
          input.category,
          input.notes,
          input.startDate,
          input.endDate,
          input.weekdays,
          data.tz,
          input.defaultAlarmMode,
          input.soundEnabled,
          input.vibrateEnabled,
          data.createdBy,
          data.now,
        ],
      );
      const id = String(rows[0]!.id);
      await insertTimes(id, input.times);
      await db.query(
        `insert into module_routines.routine_participants
           (routine_id, user_id, is_creator, alarm_mode, courtesy_push)
         values ($1, $2, true, 'inherit', true)`,
        [id, data.createdBy],
      );
      const routine = await loadRoutine(id);
      if (!routine) throw new Error("created routine could not be read back");
      return routine;
    },

    async updateRoutine(id, input, editedBy, now): Promise<void> {
      await db.query(
        `update module_routines.routines
            set title = $2,
                category = $3,
                notes = $4,
                start_date = $5,
                end_date = $6,
                weekdays = $7::smallint[],
                default_alarm_mode = $8,
                sound_enabled = $9,
                vibrate_enabled = $10,
                last_edited_by = $11,
                last_edited_at = $12,
                updated_at = $12
          where id = $1`,
        [
          id,
          input.title,
          input.category,
          input.notes,
          input.startDate,
          input.endDate,
          input.weekdays,
          input.defaultAlarmMode,
          input.soundEnabled,
          input.vibrateEnabled,
          editedBy,
          now,
        ],
      );
      await db.query("delete from module_routines.routine_times where routine_id = $1", [id]);
      await insertTimes(id, input.times);
    },

    async setPausedAt(id, pausedAt, editedBy, now): Promise<void> {
      await db.query(
        `update module_routines.routines
            set paused_at = $2,
                last_edited_by = $3,
                last_edited_at = $4,
                updated_at = $4
          where id = $1`,
        [id, pausedAt, editedBy, now],
      );
    },

    async touchEdited(id, editedBy, now): Promise<void> {
      await db.query(
        `update module_routines.routines
            set last_edited_by = $2, last_edited_at = $3, updated_at = $3
          where id = $1`,
        [id, editedBy, now],
      );
    },

    async deleteRoutine(id): Promise<void> {
      await db.query("delete from module_routines.routines where id = $1", [id]);
    },

    async addParticipant(routineId, userId, _now): Promise<void> {
      await db.query(
        `insert into module_routines.routine_participants
           (routine_id, user_id, is_creator, alarm_mode, courtesy_push)
         values ($1, $2, false, 'inherit', true)
         on conflict (routine_id, user_id) where user_id is not null do nothing`,
        [routineId, userId],
      );
    },

    async removeParticipant(routineId, userId): Promise<void> {
      await db.query(
        `delete from module_routines.routine_participants
          where routine_id = $1 and user_id = $2 and is_creator = false`,
        [routineId, userId],
      );
      await db.query(
        `delete from module_routines.routine_person_states ps
          using module_routines.routine_occurrences o
          where ps.occurrence_id = o.id
            and o.routine_id = $1
            and ps.user_id = $2`,
        [routineId, userId],
      );
    },

    async updatePreference(routineId, userId, patch): Promise<void> {
      await db.query(
        `update module_routines.routine_participants
            set alarm_mode = coalesce($3, alarm_mode),
                courtesy_push = coalesce($4, courtesy_push)
          where routine_id = $1 and user_id = $2`,
        [routineId, userId, patch.alarmMode ?? null, patch.courtesyPush ?? null],
      );
    },

    async leaveRoutine(routineId, userId, editedBy, now): Promise<void> {
      await db.query(
        `delete from module_routines.routine_participants
          where routine_id = $1 and user_id = $2 and is_creator = false`,
        [routineId, userId],
      );
      await db.query(
        `delete from module_routines.routine_person_states ps
          using module_routines.routine_occurrences o
          where ps.occurrence_id = o.id
            and o.routine_id = $1
            and ps.user_id = $2`,
        [routineId, userId],
      );
      await db.query(
        `update module_routines.routines
            set last_edited_by = $2, last_edited_at = $3, updated_at = $3
          where id = $1`,
        [routineId, editedBy, now],
      );
    },

    async listOccurrences(routineId, fromDate): Promise<StoredOccurrence[]> {
      const { rows } = await db.query(
        `select ${OCCURRENCE_COLUMNS}
           from module_routines.routine_occurrences
          where routine_id = $1
            and ($2::date is null or occurrence_date >= $2::date)
          order by occurrence_date asc, scheduled_time asc, id asc`,
        [routineId, fromDate ?? null],
      );
      return rows.map(toStoredOccurrence);
    },

    async listOccurrencesOnDate(routineId, date): Promise<StoredOccurrence[]> {
      const { rows } = await db.query(
        `select ${OCCURRENCE_COLUMNS}
           from module_routines.routine_occurrences
          where routine_id = $1 and occurrence_date = $2::date
          order by scheduled_time asc, id asc`,
        [routineId, date],
      );
      return rows.map(toStoredOccurrence);
    },

    async getOccurrence(routineId, date, time): Promise<StoredOccurrence | null> {
      const { rows } = await db.query(
        `select ${OCCURRENCE_COLUMNS}
           from module_routines.routine_occurrences
          where routine_id = $1
            and occurrence_date = $2::date
            and scheduled_time = $3::time
          limit 1`,
        [routineId, date, time],
      );
      return rows[0] ? toStoredOccurrence(rows[0]) : null;
    },

    async getOccurrenceById(id): Promise<StoredOccurrence | null> {
      if (!UUID.test(id)) return null;
      const { rows } = await db.query(
        `select ${OCCURRENCE_COLUMNS}
           from module_routines.routine_occurrences
          where id = $1
          limit 1`,
        [id],
      );
      return rows[0] ? toStoredOccurrence(rows[0]) : null;
    },

    async createOccurrence(input): Promise<StoredOccurrence> {
      const { rows } = await db.query(
        `insert into module_routines.routine_occurrences
           (routine_id, occurrence_date, scheduled_time, scheduled_at, state)
         values ($1, $2::date, $3::time, $4::timestamptz, 'pending')
         on conflict (routine_id, occurrence_date, scheduled_time) do nothing
         returning ${OCCURRENCE_COLUMNS}`,
        [input.routineId, input.date, input.time, input.scheduledAt],
      );
      if (rows[0]) return toStoredOccurrence(rows[0]);
      const existing = await (
        this as RoutinesRepository
      ).getOccurrence(input.routineId, input.date, input.time);
      if (!existing) throw new Error("occurrence could not be created");
      return existing;
    },

    async transitionOccurrence(id, expectedState, next): Promise<StoredOccurrence | null> {
      const { rows } = await db.query(
        `update module_routines.routine_occurrences
            set state = $3,
                resolved_by = $4,
                resolved_at = $5::timestamptz,
                updated_at = $6::timestamptz
          where id = $1 and state = $2
          returning ${OCCURRENCE_COLUMNS}`,
        [id, expectedState, next.state, next.resolvedBy, next.resolvedAt, next.updatedAt],
      );
      return rows[0] ? toStoredOccurrence(rows[0]) : null;
    },

    async deleteOccurrences(ids): Promise<void> {
      if (ids.length === 0) return;
      await db.query(
        "delete from module_routines.routine_occurrences where id = any($1::uuid[])",
        [[...ids]],
      );
    },

    async insertHistory(entry: NewHistoryRow): Promise<void> {
      await db.query(
        `insert into module_routines.routine_history
           (routine_id, occurrence_id, occurrence_date, scheduled_time,
            from_state, to_state, actor_id, source, note, created_at)
         values ($1, $2, $3::date, $4::time, $5, $6, $7, $8, $9, $10::timestamptz)`,
        [
          entry.routineId,
          entry.occurrenceId,
          entry.occurrenceDate,
          entry.scheduledTime,
          entry.fromState,
          entry.toState,
          entry.actorId,
          entry.source,
          entry.note,
          entry.createdAt,
        ],
      );
    },

    async listHistory(routineId, options): Promise<HistoryRow[]> {
      const { rows } = await db.query(
        `select ${HISTORY_COLUMNS}
           from module_routines.routine_history
          where routine_id = $1
            and ($2::timestamptz is null
                 or (created_at, id) < ($2::timestamptz, $3::uuid))
          order by created_at desc, id desc
          limit $4`,
        [
          routineId,
          options.cursor?.createdAt ?? null,
          options.cursor?.id ?? null,
          options.limit,
        ],
      );
      return rows.map(toHistoryRow);
    },

    async getPersonState(occurrenceId, userId): Promise<PersonState> {
      if (!UUID.test(userId)) return { ...EMPTY_PERSON_STATE };
      const { rows } = await db.query(
        `select snooze_count, snoozed_until, dismissed_at
           from module_routines.routine_person_states
          where occurrence_id = $1 and user_id = $2
          limit 1`,
        [occurrenceId, userId],
      );
      const row = rows[0];
      if (!row) return { ...EMPTY_PERSON_STATE };
      return {
        snoozeCount: Number(row.snooze_count ?? 0),
        snoozedUntil: iso(row.snoozed_until),
        dismissedAt: iso(row.dismissed_at),
      };
    },

    async snoozePersonState(input: SnoozePersonStateInput) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const { rows } = await db.query(
          `update module_routines.routine_person_states
              set snooze_count = snooze_count + 1,
                  snoozed_until = $4::timestamptz,
                  updated_at = $3::timestamptz
            where occurrence_id = $1 and user_id = $2 and snooze_count < $5
            returning snooze_count, snoozed_until, dismissed_at`,
          [input.occurrenceId, input.userId, input.now, input.snoozedUntil, input.max],
        );
        if (rows[0]) {
          const count = Number(rows[0].snooze_count);
          return {
            state: {
              snoozeCount: count,
              snoozedUntil: iso(rows[0].snoozed_until),
              dismissedAt: iso(rows[0].dismissed_at),
            },
            remaining: input.max - count,
          };
        }
        const existing = await (
          this as RoutinesRepository
        ).getPersonState(input.occurrenceId, input.userId);
        if (existing.snoozeCount >= input.max) return null;
        if (attempt === 0) {
          const inserted = await db.query(
            `insert into module_routines.routine_person_states
               (occurrence_id, user_id, snooze_count, snoozed_until, updated_at)
             values ($1, $2, 1, $3::timestamptz, $4::timestamptz)
             on conflict (occurrence_id, user_id) where user_id is not null do nothing
             returning snooze_count, snoozed_until, dismissed_at`,
            [input.occurrenceId, input.userId, input.snoozedUntil, input.now],
          );
          if (inserted.rows[0]) {
            return {
              state: {
                snoozeCount: 1,
                snoozedUntil: iso(inserted.rows[0].snoozed_until),
                dismissedAt: iso(inserted.rows[0].dismissed_at),
              },
              remaining: input.max - 1,
            };
          }
        }
      }
      return null;
    },

    async dismissPersonState(input: DismissPersonStateInput) {
      const prior = await (this as RoutinesRepository).getPersonState(
        input.occurrenceId,
        input.userId,
      );
      const { rows } = await db.query(
        `insert into module_routines.routine_person_states
           (occurrence_id, user_id, dismissed_at, updated_at)
         values ($1, $2, $3::timestamptz, $3::timestamptz)
         on conflict (occurrence_id, user_id) where user_id is not null
         do update set
           dismissed_at = coalesce(module_routines.routine_person_states.dismissed_at, excluded.dismissed_at),
           updated_at = excluded.updated_at
         returning snooze_count, snoozed_until, dismissed_at`,
        [input.occurrenceId, input.userId, input.now],
      );
      const row = rows[0];
      return {
        state: {
          snoozeCount: Number(row?.snooze_count ?? prior.snoozeCount),
          snoozedUntil: iso(row?.snoozed_until) ?? prior.snoozedUntil,
          dismissedAt: iso(row?.dismissed_at) ?? prior.dismissedAt,
        },
        changed: prior.dismissedAt === null && row !== undefined,
      };
    },

    async profileDisplayName(userId: string): Promise<string | null> {
      if (!UUID.test(userId)) return null;
      const { rows } = await db.query("select display_name from public.profiles where id = $1", [
        userId,
      ]);
      return textOrNull(rows[0]?.display_name);
    },

    async profileNames(userIds: readonly string[]): Promise<Map<string, string>> {
      const ids = [...new Set(userIds.filter((id) => UUID.test(id)))];
      if (ids.length === 0) return new Map();
      const { rows } = await db.query(
        "select id, display_name from public.profiles where id = any($1::uuid[])",
        [ids],
      );
      const names = new Map<string, string>();
      for (const row of rows) {
        if (typeof row.display_name === "string" && row.display_name.length > 0) {
          names.set(String(row.id), row.display_name);
        }
      }
      return names;
    },

    async participantCandidates(query: string): Promise<ParticipantCandidate[]> {
      const q = query.trim();
      const params: unknown[] = [ROUTINES_MODULE_KEY];
      let filter = "";
      if (q.length > 0) {
        const pattern = `%${q.replace(/[\\%_]/g, (character) => `\\${character}`)}%`;
        params.push(pattern);
        filter = "and p.display_name ilike $2";
      }
      const { rows } = await db.query(
        `select p.id, p.display_name
           from public.profiles p
           join public.module_registry m
             on m.key = $1 and m.state = 'active'
          where p.deactivated_at is null
            and (
              p.role in ('admin', 'super_admin')
              or m.is_public
              or exists (
                select 1 from public.user_modules u
                 where u.user_id = p.id
                   and u.module_key = $1
                   and u.revoked_at is null
              )
            )
            ${filter}
          order by p.display_name asc, p.id asc
          limit 100`,
        params,
      );
      return rows.map((row) => ({
        id: String(row.id),
        displayName: String(row.display_name),
      }));
    },

    async enqueueOutbox(notices: readonly OutboxNotice[]): Promise<void> {
      for (const notice of notices) {
        await enqueueEvent(db, {
          type: notice.type,
          target: notice.target,
          subject_id: notice.subjectId,
          module_key: notice.moduleKey,
          resource: notice.resource,
          notify: notice.notify,
        });
      }
    },
  };
}
