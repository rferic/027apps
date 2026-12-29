import type { Caller } from "@027apps/core/api/types.js";
import { moduleScopesForCaller } from "@027apps/core/modules/service.js";
import { isCalendarDate, localDate } from "@027apps/routines/domain/datetime.js";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import {
  getRoutineDetail,
  listRoutines,
  participantCandidates,
  routineHistory,
  todayOccurrences,
  type HistoryEntryView,
  type OccurrenceView,
  type ParticipantCandidateView,
  type RoutineDetailView,
  type RoutineSettings,
} from "@027apps/routines/service.js";
import { getInfra } from "@/lib/api/door";
import type { PanelUser } from "@/lib/panel-guard";
import type { RoutinesCaseDeps } from "@/lib/routines-cases";
import { routinesRepositoryFromDb } from "@/lib/routines";

/**
 * Server-side data for the Routines screens of `/app` and the panel wrappers.
 * It reuses the same use cases as `/api/v1/routines`, with the service pool:
 * the browser never fetches the API and never holds a token. Every read first
 * checks that the module is active and the caller has access, and every use
 * case filters by participation, so a non-participant gets the same null the
 * page paints as a readable 404.
 */

export interface RoutinesContext {
  db: RoutinesCaseDeps["db"];
  cases: RoutinesCaseDeps;
}

function callerFor(user: PanelUser): Caller {
  return { kind: "session", userId: user.id, role: user.role };
}

export async function routinesCaseContext(): Promise<RoutinesContext> {
  const { settingsDeps } = await getInfra();
  const db = settingsDeps.db;
  return {
    db,
    cases: {
      db,
      routines: {
        repository: routinesRepositoryFromDb(db),
      },
    },
  };
}

/** Module `active` and an admin, public module or active grant for the caller. */
export async function hasRoutinesAccess(user: PanelUser): Promise<boolean> {
  const { settingsDeps } = await getInfra();
  const scopes = await moduleScopesForCaller(
    { db: settingsDeps.db },
    callerFor(user),
    "routines",
  );
  return scopes !== null;
}

function isHidden(error: unknown): boolean {
  return (
    error instanceof RoutinesDomainError &&
    (error.code === "not_found" || error.code === "forbidden" || error.code === "insufficient_scope")
  );
}

async function callerTimezone(
  user: PanelUser,
  repository: { profileTimezone(id: string): Promise<string | null>; instanceTimezone(): Promise<string> },
): Promise<string> {
  const profile = await repository.profileTimezone(user.id).catch(() => null);
  if (profile) return profile;
  return repository.instanceTimezone().catch(() => "UTC");
}

export interface RoutinesTodayData {
  date: string;
  occurrences: OccurrenceView[];
  timezone: string;
  settings: RoutineSettings;
  /** Request time used to split takes into now / later. */
  nowMs: number;
}

export function resolveTodayDate(raw: string | undefined): string | undefined {
  return isCalendarDate(raw) ? raw : undefined;
}

/** Today's takes (or the requested day) with the caller's settings and zone. */
export async function loadRoutinesToday(
  user: PanelUser,
  date?: string,
): Promise<RoutinesTodayData | null> {
  if (!(await hasRoutinesAccess(user))) return null;
  const { settingsDeps } = await getInfra();
  const repository = routinesRepositoryFromDb(settingsDeps.db);
  const deps = { repository };
  const settings = await repository.readSettings();
  const timezone = await callerTimezone(user, repository);
  const safeDate = resolveTodayDate(date);
  const today = await todayOccurrences(deps, user.id, safeDate ? { date: safeDate } : {});
  return {
    date: today.date,
    occurrences: today.occurrences,
    timezone,
    settings,
    nowMs: Date.now(),
  };
}

/** Every routine the caller takes part in, with next take and today counts. */
export async function loadRoutinesList(user: PanelUser): Promise<RoutineDetailView[] | null> {
  if (!(await hasRoutinesAccess(user))) return null;
  const { settingsDeps } = await getInfra();
  const repository = routinesRepositoryFromDb(settingsDeps.db);
  return listRoutines({ repository }, user.id);
}

export interface RoutineDetailData {
  routine: RoutineDetailView;
  history: HistoryEntryView[];
  timezone: string;
  settings: RoutineSettings;
}

export async function loadRoutineDetail(
  user: PanelUser,
  routineId: string,
): Promise<RoutineDetailData | null> {
  if (!(await hasRoutinesAccess(user))) return null;
  const { settingsDeps } = await getInfra();
  const repository = routinesRepositoryFromDb(settingsDeps.db);
  const deps = { repository };
  try {
    const routine = await getRoutineDetail(deps, user.id, routineId);
    const history = await routineHistory(deps, user.id, routineId, { limit: 50 });
    const settings = await repository.readSettings();
    const timezone = await callerTimezone(user, repository);
    return { routine, history: history.history, timezone, settings };
  } catch (error) {
    if (isHidden(error)) return null;
    throw error;
  }
}

export interface RoutineFormContext {
  routine: RoutineDetailView | null;
  candidates: ParticipantCandidateView[];
  canManageParticipants: boolean;
  maxTimes: number;
  defaultAlarmMode: RoutineSettings["defaultAlarmMode"];
  today: string;
  timezone: string;
}

/** Context for the create form or the edit form of one routine. */
export async function loadRoutineFormContext(
  user: PanelUser,
  routineId?: string,
): Promise<RoutineFormContext | null> {
  if (!(await hasRoutinesAccess(user))) return null;
  const { settingsDeps } = await getInfra();
  const db = settingsDeps.db;
  const repository = routinesRepositoryFromDb(db);
  const deps = { repository };
  const settings = await repository.readSettings();
  const timezone = await callerTimezone(user, repository);
  const today = localDate(new Date().toISOString(), timezone);
  if (routineId) {
    let routine: RoutineDetailView;
    try {
      routine = await getRoutineDetail(deps, user.id, routineId);
    } catch (error) {
      if (isHidden(error)) return null;
      throw error;
    }
    const canManageParticipants = routine.createdBy === user.id;
    const candidates = canManageParticipants
      ? (await participantCandidates(deps, user.id, {})).candidates
      : [];
    return {
      routine,
      candidates,
      canManageParticipants,
      maxTimes: settings.maxTimesPerRoutine,
      defaultAlarmMode: settings.defaultAlarmMode,
      today,
      timezone,
    };
  }
  const candidates = (await participantCandidates(deps, user.id, {})).candidates;
  return {
    routine: null,
    candidates,
    canManageParticipants: true,
    maxTimes: settings.maxTimesPerRoutine,
    defaultAlarmMode: settings.defaultAlarmMode,
    today,
    timezone,
  };
}
