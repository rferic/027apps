import Link from "next/link";
import {
  alarmModeLabel,
  categoryLabelFor,
  daysSummary,
  formatInstant,
  formatTimeOfDay,
  routineStateLabel,
  timesSummary,
  type Translate,
} from "@027apps/routines/admin/shared";
import { RoutineChip } from "@027apps/routines/admin/components/category-chip";
import { categoryStyleFor } from "@027apps/routines/catalogue.js";
import type { OccurrenceView, RoutineDetailView } from "@027apps/routines/service.js";
import {
  dismissOccurrenceAction,
  resolveOccurrenceAction,
  snoozeOccurrenceAction,
} from "@/app/app/routines/actions";

const STATES = ["done", "skipped", "missed"] as const;

function occurrenceStateLabel(state: OccurrenceView["state"], tr: Translate): string {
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

export function RoutinesTabs({ tab, title, tr }: { tab: "today" | "routines"; title: string; tr: Translate }) {
  return (
    <nav className="app-dates-tabs" aria-label={title}>
      <Link
        href="/app/routines"
        className="app-dates-tab"
        aria-current={tab === "today" ? "page" : undefined}
      >
        {tr("Today")}
      </Link>
      <Link
        href="/app/routines?tab=routines"
        className="app-dates-tab"
        aria-current={tab === "routines" ? "page" : undefined}
      >
        {tr("Routines")}
      </Link>
    </nav>
  );
}

/** Best-effort notice: the PWA never promises an alarm or punctuality. */
export function RoutinesPushNote({ tr }: { tr: Translate }) {
  return (
    <section
      data-routines-push-note="true"
      className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3 text-xs"
    >
      <p className="font-semibold">{tr("Notifications on this device are best-effort.")}</p>
      <p className="text-muted-foreground">
        {tr("They need the app installed and notification permission, and they do not ring like an alarm. For a reliable alarm, use the Android app.")}
      </p>
      <Link href="/app/settings/notifications" className="font-semibold text-accent hover:underline">
        {tr("Notification settings")}
      </Link>
    </section>
  );
}

function StateBadge({ state, tr }: { state: OccurrenceView["state"]; tr: Translate }) {
  const tone =
    state === "done"
      ? "border-success/50 bg-success/10 text-success"
      : state === "missed"
        ? "border-destructive/40 bg-destructive/10 text-destructive"
        : state === "skipped"
          ? "border-border bg-muted text-muted-foreground"
          : "border-accent/40 bg-accent/5 text-accent";
  return (
    <span
      data-occurrence-state={state}
      className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${tone}`}
    >
      {occurrenceStateLabel(state, tr)}
    </span>
  );
}

function actorText(occurrence: OccurrenceView, tz: string, locale: string, tr: Translate): string | null {
  if (occurrence.resolved_by_name && occurrence.resolved_at) {
    return tr("Marked by {name} at {time}", {
      name: occurrence.resolved_by_name,
      time: formatInstant(occurrence.resolved_at, tz, locale),
    });
  }
  if (occurrence.resolved_by_name) {
    return tr("Marked by {name}", { name: occurrence.resolved_by_name });
  }
  if (occurrence.state === "missed" && occurrence.resolved_at) {
    return tr("Missed at {time}", { time: formatInstant(occurrence.resolved_at, tz, locale) });
  }
  return null;
}

function personalText(input: {
  occurrence: OccurrenceView;
  tz: string;
  locale: string;
  snoozeMax: number;
  tr: Translate;
}): string | null {
  const { occurrence, tz, locale, snoozeMax, tr } = input;
  const parts: string[] = [];
  if (occurrence.my.dismissed_at) parts.push(tr("Dismissed"));
  if (occurrence.state === "pending" && occurrence.my.snoozed_until) {
    parts.push(
      tr("Snoozed until {time}", {
        time: formatInstant(occurrence.my.snoozed_until, tz, locale),
      }),
    );
  }
  if (occurrence.state === "pending") {
    parts.push(
      tr("Snoozes: {count} of {max}", {
        count: occurrence.my.snooze_count,
        max: snoozeMax,
      }),
    );
  }
  return parts.length > 0 ? parts.join(" · ") : null;
}

function PendingActions({
  occurrence,
  snoozeMax,
  backHref,
  tr,
}: {
  occurrence: OccurrenceView;
  snoozeMax: number;
  backHref: string;
  tr: Translate;
}) {
  const base = {
    routine: occurrence.routine_id,
    date: occurrence.date,
    time: occurrence.time,
    return_to: backHref,
  };
  const hidden = Object.entries(base).map(([name, value]) => (
    <input key={name} type="hidden" name={name} value={value} />
  ));
  const snoozeDisabled = occurrence.my.snooze_count >= snoozeMax || occurrence.my.dismissed_at !== null;
  return (
    <div className="flex flex-wrap gap-1.5">
      <form action={resolveOccurrenceAction}>
        {hidden}
        <input type="hidden" name="state" value="done" />
        <button type="submit" className="app-btn app-btn--primary">
          {tr("Mark done")}
        </button>
      </form>
      <form action={resolveOccurrenceAction}>
        {hidden}
        <input type="hidden" name="state" value="skipped" />
        <button type="submit" className="app-btn app-btn--ghost">
          {tr("Not done")}
        </button>
      </form>
      <form action={snoozeOccurrenceAction}>
        {hidden}
        <button type="submit" disabled={snoozeDisabled} className="app-btn app-btn--ghost">
          {tr("Snooze")}
        </button>
      </form>
      <form action={dismissOccurrenceAction}>
        {hidden}
        <button type="submit" disabled={occurrence.my.dismissed_at !== null} className="app-btn app-btn--ghost">
          {tr("Dismiss")}
        </button>
      </form>
    </div>
  );
}

export function OccurrenceCard({
  occurrence,
  tz,
  locale,
  snoozeMax,
  backHref,
  highlight = false,
  tr,
}: {
  occurrence: OccurrenceView;
  tz: string;
  locale: string;
  snoozeMax: number;
  backHref: string;
  highlight?: boolean;
  tr: Translate;
}) {
  const style = categoryStyleFor(occurrence.category);
  const actor = actorText(occurrence, tz, locale, tr);
  const personal = personalText({ occurrence, tz, locale, snoozeMax, tr });
  return (
    <article
      data-occurrence={`${occurrence.routine_id}:${occurrence.time}`}
      data-occurrence-state={occurrence.state}
      {...(highlight ? { "data-highlight": "true" } : {})}
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        <time className="text-sm font-bold tabular-nums">
          {formatTimeOfDay(occurrence.time, locale)}
        </time>
        <Link
          href={`/app/routines/${occurrence.routine_id}`}
          className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground hover:underline"
        >
          {occurrence.title}
        </Link>
        <StateBadge state={occurrence.state} tr={tr} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <RoutineChip
          label={categoryLabelFor(occurrence.category, locale)}
          color={style.color}
          icon={style.icon}
        />
        {actor ? <span className="text-[11px] text-muted-foreground">{actor}</span> : null}
      </div>
      {personal ? <p className="text-[11px] text-muted-foreground">{personal}</p> : null}
      {occurrence.state === "pending" ? (
        <PendingActions occurrence={occurrence} snoozeMax={snoozeMax} backHref={backHref} tr={tr} />
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {STATES.filter((state) => state !== occurrence.state).map((target) => (
            <Link
              key={target}
              href={`/app/routines?routine=${encodeURIComponent(occurrence.routine_id)}&correct=${target}&date=${occurrence.date}&time=${encodeURIComponent(occurrence.time)}`}
              className="app-btn app-btn--ghost"
            >
              {tr("Correct to {state}", { state: occurrenceStateLabel(target, tr) })}
            </Link>
          ))}
        </div>
      )}
    </article>
  );
}

function splitOccurrences(occurrences: readonly OccurrenceView[], nowMs: number) {
  const sections = {
    now: [] as OccurrenceView[],
    later: [] as OccurrenceView[],
    done: [] as OccurrenceView[],
    missed: [] as OccurrenceView[],
  };
  for (const item of occurrences) {
    if (item.state === "missed") sections.missed.push(item);
    else if (item.state === "done" || item.state === "skipped") sections.done.push(item);
    else if (Date.parse(item.scheduled_at) <= nowMs) sections.now.push(item);
    else sections.later.push(item);
  }
  return sections;
}

function Group({
  title,
  items,
  children,
}: {
  title: string;
  items: readonly OccurrenceView[];
  children: (item: OccurrenceView) => React.ReactNode;
}) {
  if (items.length === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        {title}
      </h2>
      <div className="flex flex-col gap-2">{items.map(children)}</div>
    </section>
  );
}

export function RoutinesTodayView({
  occurrences,
  tz,
  locale,
  snoozeMax,
  backHref,
  highlightId,
  nowMs,
  tr,
}: {
  occurrences: readonly OccurrenceView[];
  tz: string;
  locale: string;
  snoozeMax: number;
  backHref: string;
  highlightId: string | null;
  nowMs: number;
  tr: Translate;
}) {
  const sections = splitOccurrences(occurrences, nowMs);
  const total = occurrences.length;
  const done = occurrences.filter((item) => item.state === "done").length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  const summary = tr("{done} of {total} done", { done, total });
  const card = (item: OccurrenceView) => (
    <OccurrenceCard
      key={`${item.routine_id}:${item.time}`}
      occurrence={item}
      tz={tz}
      locale={locale}
      snoozeMax={snoozeMax}
      backHref={backHref}
      highlight={highlightId === item.routine_id}
      tr={tr}
    />
  );
  return (
    <>
      <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-semibold">{summary}</p>
          <span className="text-[11px] text-muted-foreground">{percent}%</span>
        </div>
        <div
          className="h-2 w-full overflow-hidden rounded-full bg-muted"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-label={summary}
        >
          <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
        </div>
      </section>
      {total === 0 ? (
        <p className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {tr("No routines today.")}
        </p>
      ) : null}
      <Group title={tr("Now")} items={sections.now}>
        {card}
      </Group>
      <Group title={tr("Later")} items={sections.later}>
        {card}
      </Group>
      <Group title={tr("Missed")} items={sections.missed}>
        {card}
      </Group>
      <Group title={tr("Done")} items={sections.done}>
        {card}
      </Group>
    </>
  );
}

export function RoutinesList({
  routines,
  locale,
  tr,
}: {
  routines: readonly RoutineDetailView[];
  locale: string;
  tr: Translate;
}) {
  if (routines.length === 0) {
    return (
      <p className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
        {tr("No routines yet.")}
      </p>
    );
  }
  return (
    <ul role="list" className="flex flex-col gap-2">
      {routines.map((routine) => {
        const style = categoryStyleFor(routine.category);
        return (
          <li key={routine.id}>
            <Link
              href={`/app/routines/${routine.id}`}
              data-routine-card={routine.id}
              data-routine-state={routine.state}
              className="flex flex-col gap-1 rounded-card border border-border bg-surface p-3 text-foreground"
            >
              <span className="flex flex-wrap items-center gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{routine.title}</span>
                <RoutineChip
                  label={categoryLabelFor(routine.category, locale)}
                  color={style.color}
                  icon={style.icon}
                />
                <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold">
                  {routineStateLabel(routine.state, tr)}
                </span>
              </span>
              <span className="text-xs text-muted-foreground">
                {timesSummary(routine.times, locale)} · {daysSummary(routine.weekdays, locale, tr)}
              </span>
              <span className="text-xs text-muted-foreground">
                {routine.participants
                  .map((participant) => participant.displayName ?? "—")
                  .join(", ")}
              </span>
              <span className="text-xs text-muted-foreground">
                {alarmModeLabel(routine.defaultAlarmMode, tr)}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
