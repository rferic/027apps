import Link from "next/link";
import {
  alarmModeLabel,
  daysSummary,
  formatDate,
  formatInstant,
  formatTimeOfDay,
  historySourceLabel,
  type Translate,
} from "@027apps/routines/admin/shared";
import type { HistoryEntryView, RoutineDetailView } from "@027apps/routines/service.js";
import type { OccurrenceState } from "@027apps/routines/types.js";

const STATES: readonly OccurrenceState[] = ["done", "skipped", "missed"];

function stateLabel(state: OccurrenceState | "pending", tr: Translate): string {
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

/** Latest closed state of every (date, time) take in the loaded history. */
export function latestHistoryStates(
  history: readonly HistoryEntryView[],
): Map<string, HistoryEntryView["to_state"]> {
  const map = new Map<string, HistoryEntryView["to_state"]>();
  for (const entry of history) {
    const key = `${entry.occurrence_date}|${entry.scheduled_time}`;
    if (!map.has(key)) map.set(key, entry.to_state);
  }
  return map;
}

export function RoutineHistory({
  history,
  routineId,
  tz,
  locale,
  tr,
}: {
  history: readonly HistoryEntryView[];
  routineId: string;
  tz: string;
  locale: string;
  tr: Translate;
}) {
  if (history.length === 0) {
    return <p className="text-xs text-muted-foreground">{tr("No history yet.")}</p>;
  }
  const seen = new Set<string>();
  return (
    <ul role="list" data-history-list="true" className="flex flex-col gap-2">
      {history.map((entry) => {
        const key = `${entry.occurrence_date}|${entry.scheduled_time}`;
        const isLatest = !seen.has(key);
        seen.add(key);
        return (
          <li
            key={entry.id}
            className="flex flex-col gap-1 rounded-card border border-border bg-background p-2 text-xs"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold tabular-nums">
                {formatDate(entry.occurrence_date, locale)} ·{" "}
                {formatTimeOfDay(entry.scheduled_time, locale)}
              </span>
              <span data-history-transition="true">
                {entry.from_state ? stateLabel(entry.from_state, tr) : stateLabel("pending", tr)}
                {" → "}
                {stateLabel(entry.to_state, tr)}
              </span>
              <span className="text-muted-foreground">{historySourceLabel(entry.source, tr)}</span>
            </div>
            <p className="text-muted-foreground">
              {entry.actor_name ?? tr("System")} · {formatInstant(entry.created_at, tz, locale)}
            </p>
            {entry.note ? <p className="text-foreground">{entry.note}</p> : null}
            {isLatest ? (
              <div className="flex flex-wrap gap-1.5">
                {STATES.filter((state) => state !== entry.to_state).map((target) => (
                  <Link
                    key={target}
                    href={`/app/routines/${routineId}?correct=${target}&date=${entry.occurrence_date}&time=${encodeURIComponent(entry.scheduled_time)}`}
                    className="inline-flex min-h-11 items-center text-xs font-semibold text-accent hover:underline"
                  >
                    {tr("Correct to {state}", { state: stateLabel(target, tr) })}
                  </Link>
                ))}
              </div>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function DetailRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-[11px] font-semibold text-muted-foreground">{label}</dt>
      <dd className="text-xs">{children}</dd>
    </div>
  );
}

export function RoutineMeta({
  routine,
  locale,
  tr,
}: {
  routine: RoutineDetailView;
  locale: string;
  tr: Translate;
}) {
  return (
    <section className="flex flex-col gap-3 rounded-card border border-border bg-surface p-3">
      <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {tr("Routine")}
      </h2>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <DetailRow label={tr("Times")}>{routine.times.map((time) => formatTimeOfDay(time, locale)).join(" · ")}</DetailRow>
        <DetailRow label={tr("Days")}>{daysSummary(routine.weekdays, locale, tr)}</DetailRow>
        <DetailRow label={tr("Start date")}>{formatDate(routine.startDate, locale)}</DetailRow>
        <DetailRow label={tr("End date (optional)")}>
          {routine.endDate ? formatDate(routine.endDate, locale) : tr("No end date")}
        </DetailRow>
        <DetailRow label={tr("Default alarm mode")}>
          {alarmModeLabel(routine.defaultAlarmMode, tr)}
        </DetailRow>
        <DetailRow label={tr("Sound")}>
          {routine.soundEnabled ? tr("On") : tr("Off")} · {routine.vibrateEnabled ? tr("On") : tr("Off")}
        </DetailRow>
        <DetailRow label={tr("My alarm type")}>
          {alarmModeLabel(routine.myPreference.alarmMode, tr)}
        </DetailRow>
        <DetailRow label={tr("Participants")}>
          {routine.participants.map((participant) => participant.displayName ?? "—").join(", ")}
        </DetailRow>
      </dl>
      {routine.notes ? (
        <div className="flex flex-col gap-1">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {tr("Notes")}
          </h2>
          <p className="whitespace-pre-wrap text-xs">{routine.notes}</p>
        </div>
      ) : null}
    </section>
  );
}
