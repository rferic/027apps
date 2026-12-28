import { assertModuleAccess, assertRoutineParticipant } from "../domain/permissions";
import { RoutinesDomainError, validationError } from "../domain/errors";
import { isCalendarDate, isIsoInstant, isLocalTime } from "../domain/datetime";
import { occurrenceClosedError } from "../domain/occurrences";
import type { OccurrenceRecord, PersonState } from "../types";
import { EMPTY_PERSON_STATE } from "../types";
import {
  occurrenceView,
  personStateResource,
  routineDetailView,
} from "../resources/views";
import type { OccurrenceView, RoutineDetailView } from "../resources/types";
import type { OutboxNotice, RoutinesDeps, RoutinesRepository, StoredOccurrence, StoredRoutine } from "./ports";

export function nowIso(deps: RoutinesDeps): string {
  return (deps.now ? deps.now() : new Date()).toISOString();
}

export function requireDate(value: unknown, field = "date"): string {
  if (!isCalendarDate(value)) throw validationError(field, `${field} must be a real calendar date`);
  return value;
}

export function requireTime(value: unknown, field = "time"): string {
  if (!isLocalTime(value)) throw validationError(field, `${field} must be a local HH:MM time`);
  return value;
}

export async function assertModuleAccessFor(
  repository: RoutinesRepository,
  userId: string,
): Promise<void> {
  const hasAccess = typeof userId === "string" && userId.trim() !== ""
    ? await repository.hasModuleAccess(userId)
    : false;
  assertModuleAccess(hasAccess);
}

export async function loadAccessibleRoutine(
  repository: RoutinesRepository,
  userId: string,
  routineId: string,
): Promise<StoredRoutine> {
  await assertModuleAccessFor(repository, userId);
  const routine = await repository.getRoutine(routineId);
  if (!routine) throw new RoutinesDomainError("not_found", "Routine not found");
  assertRoutineParticipant(routine.participants, userId);
  return routine;
}

export async function routineDetail(
  repository: RoutinesRepository,
  routine: StoredRoutine,
  userId: string,
  now: string,
): Promise<RoutineDetailView> {
  const { localDate } = await import("../domain/datetime");
  const today = localDate(now, routine.tz);
  const occurrences = await repository.listOccurrencesOnDate(routine.id, today);
  return routineDetailView(routine, userId, now, occurrences);
}

export async function occurrenceResultView(
  repository: RoutinesRepository,
  routine: Pick<StoredRoutine, "id" | "title" | "category">,
  occurrence: StoredOccurrence,
  callerUserId: string,
): Promise<OccurrenceView> {
  const personState = await repository.getPersonState(occurrence.id, callerUserId);
  const name = occurrence.resolvedBy
    ? await repository.profileDisplayName(occurrence.resolvedBy)
    : null;
  return occurrenceView({
    routine,
    occurrence,
    resolvedByName: name,
    personState,
  });
}

export function toOccurrenceRecord(occurrence: StoredOccurrence): OccurrenceRecord {
  return { ...occurrence };
}

export async function assertTransitionWon(
  repository: RoutinesRepository,
  routineId: string,
  date: string,
  time: string,
  updated: StoredOccurrence | null,
): Promise<StoredOccurrence> {
  if (updated) return updated;
  const current = await repository.getOccurrence(routineId, date, time);
  if (!current) throw new RoutinesDomainError("occurrence_not_found", "Occurrence not found");
  throw occurrenceClosedError(current);
}

export async function courtesyNotices(
  repository: RoutinesRepository,
  routine: StoredRoutine,
  occurrence: Pick<StoredOccurrence, "date" | "time" | "state">,
  actorId: string,
): Promise<OutboxNotice[]> {
  if (occurrence.state !== "done" && occurrence.state !== "skipped") return [];
  const recipients = routine.participants.filter(
    (participant) =>
      participant.userId !== null &&
      participant.userId !== actorId &&
      participant.courtesyPush,
  );
  if (recipients.length === 0) return [];
  const actorName = (await repository.profileDisplayName(actorId)) ?? "";
  return recipients.map((participant) => ({
    type: "routines.courtesy" as const,
    target: "user" as const,
    subjectId: participant.userId!,
    moduleKey: "routines" as const,
    notify: ["push"] as ["push"],
    resource: {
      routine_id: routine.id,
      title: routine.title,
      date: occurrence.date,
      time: occurrence.time,
      state: occurrence.state as "done" | "skipped",
      actor_name: actorName,
    },
  }));
}

export function emptyPersonState(): PersonState {
  return { ...EMPTY_PERSON_STATE };
}

export { personStateResource };

export function encodeCursor(entry: { createdAt: string; id: string }): string {
  return Buffer.from(JSON.stringify({ c: entry.createdAt, i: entry.id }), "utf8").toString(
    "base64url",
  );
}

const HISTORY_CURSOR_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function decodeCursor(raw: string): { createdAt: string; id: string } {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as {
      c?: unknown;
      i?: unknown;
    };
    // The Postgres adapter casts both halves (`::timestamptz`, `::uuid`), so a
    // syntactically valid cursor with garbage fields must be rejected here as
    // validation_failed instead of failing inside the database as a 500.
    if (
      typeof parsed.c !== "string" ||
      typeof parsed.i !== "string" ||
      !isIsoInstant(parsed.c) ||
      !HISTORY_CURSOR_ID.test(parsed.i)
    ) {
      throw new Error("bad cursor");
    }
    return { createdAt: parsed.c, id: parsed.i };
  } catch {
    throw validationError("cursor", "cursor is not valid");
  }
}

export function isDueDate(date: string, today: string): boolean {
  return date <= today;
}
