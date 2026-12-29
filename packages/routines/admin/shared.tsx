import { t } from "@027apps/i18n/t.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import {
  categoryLabel,
  localizedCatalogue,
  normalizeRoutineLocale,
  type LocalizedRoutineCategory,
} from "../src/catalogue";
import type {
  HistoryEntryView,
  OccurrenceView,
  RoutineDetailView,
  RoutineState,
} from "../src/resources/types";
import type { AlarmMode, OccurrenceStatus, ParticipantAlarmMode } from "../src/types";

/** Server actions the admin wrapper injects into the module's panel pages. */
export interface RoutinesPanelActions {
  create: (formData: FormData) => Promise<void>;
  update: (formData: FormData) => Promise<void>;
  remove: (formData: FormData) => Promise<void>;
  leave: (formData: FormData) => Promise<void>;
  pause: (formData: FormData) => Promise<void>;
  resume: (formData: FormData) => Promise<void>;
  resolve: (formData: FormData) => Promise<void>;
  correct: (formData: FormData) => Promise<void>;
  snooze: (formData: FormData) => Promise<void>;
  dismiss: (formData: FormData) => Promise<void>;
}

export type Translate = (text: string, params?: Record<string, string | number>) => string;

export function translator(context: Pick<ModulePageContext, "messages">): Translate {
  return (text, params) => t(text, context.messages, params);
}

const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7] as const;

/** Short localized weekday names, Monday first (index 0 = ISO day 1). */
export function weekdayLabels(locale: string): string[] {
  const monday = Date.UTC(2024, 0, 1, 12);
  return WEEKDAYS.map((day) =>
    new Intl.DateTimeFormat(normalizeRoutineLocale(locale), {
      timeZone: "UTC",
      weekday: "short",
    }).format(new Date(monday + (day - 1) * 24 * 60 * 60 * 1000)),
  );
}

export function weekdayLabel(day: number, locale: string): string {
  const labels = weekdayLabels(locale);
  return labels[day - 1] ?? "";
}

export function daysSummary(days: readonly number[], locale: string, tr: Translate): string {
  if (days.length === 7) return tr("Every day");
  const labels = weekdayLabels(locale);
  return days
    .map((day) => labels[day - 1] ?? String(day))
    .join(", ");
}

/** Local time in the request language (`09:00` / `9:00 AM`). */
export function formatTimeOfDay(time: string, locale: string): string {
  const match = /^(\d{2}):(\d{2})$/.exec(time);
  if (!match) return time;
  const date = new Date(Date.UTC(2024, 0, 1, Number(match[1]), Number(match[2])));
  return new Intl.DateTimeFormat(normalizeRoutineLocale(locale), {
    timeZone: "UTC",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function timesSummary(times: readonly string[], locale: string): string {
  return times.map((time) => formatTimeOfDay(time, locale)).join(" · ");
}

export function formatDate(date: string, locale: string): string {
  const parsed = new Date(`${date}T12:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(normalizeRoutineLocale(locale), {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

export function formatInstant(instant: string, tz: string, locale: string): string {
  const parsed = new Date(instant);
  if (Number.isNaN(parsed.getTime())) return instant;
  return new Intl.DateTimeFormat(normalizeRoutineLocale(locale), {
    timeZone: tz,
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function formatTimeOnly(instant: string, tz: string, locale: string): string {
  const parsed = new Date(instant);
  if (Number.isNaN(parsed.getTime())) return instant;
  return new Intl.DateTimeFormat(normalizeRoutineLocale(locale), {
    timeZone: tz,
    hour: "2-digit",
    minute: "2-digit",
  }).format(parsed);
}

export function routineStateLabel(state: RoutineState, tr: Translate): string {
  switch (state) {
    case "paused":
      return tr("Paused");
    case "finished":
      return tr("Finished");
    default:
      return tr("Active");
  }
}

export function occurrenceStateLabel(state: OccurrenceStatus, tr: Translate): string {
  switch (state) {
    case "done":
      return tr("Done");
    case "skipped":
      return tr("Not done");
    case "missed":
      return tr("Missed");
    default:
      return tr("Pending");
  }
}

export function historySourceLabel(source: HistoryEntryView["source"], tr: Translate): string {
  switch (source) {
    case "correction":
      return tr("Correction");
    case "auto_missed":
      return tr("Missed automatically");
    case "late_sync":
      return tr("Late sync");
    default:
      return tr("Manual");
  }
}

export function alarmModeLabel(mode: AlarmMode | ParticipantAlarmMode, tr: Translate): string {
  switch (mode) {
    case "full_screen":
      return tr("Full screen");
    case "notification":
      return tr("Notification only");
    case "none":
      return tr("None");
    default:
      return tr("Use routine default");
  }
}

export function routineCategories(locale: string): LocalizedRoutineCategory[] {
  return localizedCatalogue(locale).categories;
}

export function categoryLabelFor(key: OccurrenceView["category"], locale: string): string {
  return categoryLabel(key, locale);
}

export function panelError(code: string | undefined, tr: Translate): string | null {
  if (!code) return null;
  switch (code) {
    case "validation_failed":
      return tr("Check the routine fields: the title, times, weekdays, dates or category are not valid.");
    case "forbidden":
      return tr("You do not have permission to do that.");
    case "not_found":
      return tr("Routine not found.");
    case "occurrence_not_found":
      return tr("That take no longer exists.");
    case "occurrence_open":
      return tr("This take is still pending; mark it done or not done.");
    case "occurrence_closed":
      return tr("Someone already closed this take.");
    case "owner_cannot_leave":
      return tr("The routine creator cannot leave.");
    case "owner_protected":
      return tr("The routine creator cannot be removed.");
    case "snooze_limit_reached":
      return tr("You reached the maximum number of snoozes for this take.");
    case "routine_paused":
      return tr("This routine is paused.");
    case "insufficient_scope":
      return tr("You do not have access to Routines.");
    default:
      return tr("Something went wrong. Please try again.");
  }
}

export function panelSuccess(code: string | undefined, tr: Translate): string | null {
  if (!code) return null;
  switch (code) {
    case "created":
      return tr("Routine created.");
    case "updated":
      return tr("Routine saved.");
    case "deleted":
      return tr("Routine deleted.");
    case "left":
      return tr("You left the routine.");
    case "paused":
      return tr("Routine paused.");
    case "resumed":
      return tr("Routine resumed.");
    case "marked":
      return tr("Take updated.");
    case "corrected":
      return tr("Correction saved.");
    case "snoozed":
      return tr("Take snoozed.");
    case "dismissed":
      return tr("Notification dismissed.");
    default:
      return null;
  }
}

export function ErrorBanner({ code, tr }: { code: string | undefined; tr: Translate }) {
  const message = panelError(code, tr);
  if (!message) return null;
  return (
    <p
      role="alert"
      data-code={code}
      className="rounded-control border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
    >
      {message}
    </p>
  );
}

export function OkBanner({ code, tr }: { code: string | undefined; tr: Translate }) {
  const message = panelSuccess(code, tr);
  if (!message) return null;
  return (
    <p
      role="status"
      className="rounded-control border border-success/40 bg-success/10 px-3 py-2 text-xs font-semibold text-success"
    >
      {message}
    </p>
  );
}

export interface RoutineFormLabels {
  title: string;
  category: string;
  times: string;
  addTime: string;
  removeTime: string;
  timeN: string;
  weekdays: string;
  weekdayNames: string[];
  startDate: string;
  endDateOptional: string;
  endDateHint: string;
  notes: string;
  alarmSettings: string;
  defaultAlarmMode: string;
  fullScreen: string;
  notificationOnly: string;
  none: string;
  useRoutineDefault: string;
  sound: string;
  vibrate: string;
  myPreferences: string;
  myAlarmMode: string;
  courtesyPush: string;
  participants: string;
  peopleWithAccess: string;
  noPeopleWithAccess: string;
  searchPeople: string;
  noResults: string;
  allSelected: string;
  selectedCount: string;
  removePerson: string;
  creator: string;
  onlyCreatorParticipants: string;
  cancel: string;
  createRoutine: string;
  saveRoutine: string;
  maxTimesNote: string;
}

export function routineFormLabels(tr: Translate, locale: string, maxTimes: number): RoutineFormLabels {
  return {
    title: tr("Title"),
    category: tr("Category"),
    times: tr("Times"),
    addTime: tr("Add time"),
    removeTime: tr("Remove time"),
    timeN: tr("Time {n}"),
    weekdays: tr("Days"),
    weekdayNames: weekdayLabels(locale),
    startDate: tr("Start date"),
    endDateOptional: tr("End date (optional)"),
    endDateHint: tr("Leave it empty so the routine never ends."),
    notes: tr("Notes"),
    alarmSettings: tr("Alarm settings"),
    defaultAlarmMode: tr("Default alarm mode"),
    fullScreen: tr("Full screen"),
    notificationOnly: tr("Notification only"),
    none: tr("None"),
    useRoutineDefault: tr("Use routine default"),
    sound: tr("Sound"),
    vibrate: tr("Vibration"),
    myPreferences: tr("My preferences"),
    myAlarmMode: tr("My alarm type"),
    courtesyPush: tr("Courtesy notifications when others mark it"),
    participants: tr("Participants"),
    peopleWithAccess: tr("People with access"),
    noPeopleWithAccess: tr("No people with access."),
    searchPeople: tr("Search people…"),
    noResults: tr("No people match your search."),
    allSelected: tr("All people with access are selected."),
    selectedCount: tr("Selected: {count}"),
    removePerson: tr("Remove {name}"),
    creator: tr("Creator"),
    onlyCreatorParticipants: tr("Only the creator can manage participants."),
    cancel: tr("Cancel"),
    createRoutine: tr("Create routine"),
    saveRoutine: tr("Save routine"),
    maxTimesNote: tr("Up to {max} times per routine.", { max: maxTimes }),
  };
}

export interface CorrectionLabels {
  title: string;
  question: string;
  note: string;
  notePlaceholder: string;
  save: string;
  cancel: string;
}

export function correctionLabels(
  tr: Translate,
  from: string,
  to: string,
): CorrectionLabels {
  return {
    title: tr("Correct take"),
    question: tr("It was marked as {from}; mark it as {to}?", { from, to }),
    note: tr("Note (optional)"),
    notePlaceholder: tr("Why is it being corrected?"),
    save: tr("Save correction"),
    cancel: tr("Cancel"),
  };
}

/** The closest take of the day for each category, used by summary helpers. */
export function routineTitleMap(routines: readonly RoutineDetailView[]): Map<string, string> {
  return new Map(routines.map((routine) => [routine.id, routine.title]));
}
