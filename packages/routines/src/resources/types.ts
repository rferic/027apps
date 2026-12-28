import type { RoutineCategoryKey } from "../catalogue";
import type {
  AlarmMode,
  OccurrenceStatus,
  ParticipantAlarmMode,
} from "../types";

export type RoutineState = "active" | "paused" | "finished";

export interface ParticipantView {
  userId: string | null;
  displayName: string | null;
  isCreator: boolean;
  alarmMode: ParticipantAlarmMode;
  courtesyPush: boolean;
}

export interface RoutinePreferenceView {
  alarmMode: ParticipantAlarmMode;
  courtesyPush: boolean;
}

export interface RoutineView {
  id: string;
  title: string;
  category: RoutineCategoryKey;
  times: string[];
  weekdays: number[];
  startDate: string;
  endDate: string | null;
  tz: string;
  defaultAlarmMode: AlarmMode;
  soundEnabled: boolean;
  vibrateEnabled: boolean;
  notes: string | null;
  pausedAt: string | null;
  state: RoutineState;
  participants: ParticipantView[];
  myPreference: RoutinePreferenceView;
  createdBy: string | null;
  lastEditedBy: string | null;
  lastEditedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NextOccurrenceView {
  date: string;
  time: string;
  scheduledAt: string;
}

export interface RoutineTodayCounts {
  total: number;
  done: number;
  skipped: number;
  missed: number;
  pending: number;
}

export interface RoutineDetailView extends RoutineView {
  nextOccurrence: NextOccurrenceView | null;
  today: RoutineTodayCounts;
}

export interface OccurrenceMyStateView {
  snooze_count: number;
  snoozed_until: string | null;
  dismissed_at: string | null;
}

export interface OccurrenceView {
  routine_id: string;
  title: string;
  category: RoutineCategoryKey;
  date: string;
  time: string;
  scheduled_at: string;
  state: OccurrenceStatus;
  occurrence_id: string | null;
  resolved_by: string | null;
  resolved_by_name: string | null;
  resolved_at: string | null;
  my: OccurrenceMyStateView;
}

export interface HistoryEntryView {
  id: string;
  routine_id: string;
  occurrence_id: string | null;
  occurrence_date: string;
  scheduled_time: string;
  from_state: "done" | "skipped" | "missed" | null;
  to_state: "done" | "skipped" | "missed";
  actor_id: string | null;
  actor_name: string | null;
  source: "manual" | "correction" | "auto_missed" | "late_sync";
  note: string | null;
  created_at: string;
}

export interface ParticipantCandidateView {
  id: string;
  displayName: string;
}
