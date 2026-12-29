/**
 * Routines application service (T04): use cases and ports over the domain.
 * It has no HTTP, no zod edge and no framework; the panel, the PWA, the REST
 * routes and the MCP tools call these same use cases.
 */

export * from "./usecases/ports";
export {
  createRoutine,
  deleteRoutine,
  getRoutineDetail,
  leaveRoutine,
  listRoutines,
  pauseRoutine,
  removeParticipant,
  addParticipant,
  resumeRoutine,
  routineCategories,
  routineHistory,
  routineOccurrencesRange,
  setPreferences,
  todayOccurrences,
  updateRoutine,
  participantCandidates,
} from "./usecases/routines";
export {
  correctOccurrence,
  dismissOccurrence,
  resolveOccurrence,
  snoozeOccurrence,
} from "./usecases/occurrences";
export { createPostgresRoutinesRepository } from "./store/postgres";
export { MemoryRoutinesRepository } from "./store/memory";
export type { RoutineSettings } from "./types";
export type {
  HistoryEntryView,
  NextOccurrenceView,
  OccurrenceMyStateView,
  OccurrenceView,
  ParticipantCandidateView,
  ParticipantView,
  RoutineDetailView,
  RoutinePreferenceView,
  RoutineState,
  RoutineTodayCounts,
  RoutineView,
} from "./resources/types";
export type {
  CreateRoutineInput,
  UpdateRoutineInput,
  ResolveOccurrenceInput,
  CorrectOccurrenceInput,
  OccurrenceActionInput,
  PreferencesInput,
  HistoryQuery,
  OccurrencesRangeQuery,
  ListRoutinesQuery,
} from "./schemas/routines";
