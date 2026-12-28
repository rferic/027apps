import {
  createPostgresRoutinesRepository,
  getRoutineDetail,
  participantCandidates,
  routineHistory,
  todayOccurrences,
  type HistoryEntryView,
  type OccurrenceView,
  type RoutinesDeps,
  type RoutineDetailView,
} from "@027apps/routines/service.js";
import { localDate } from "@027apps/routines/domain/datetime.js";
import { RoutinesDomainError } from "@027apps/routines/domain/errors.js";
import { categoryStyleFor } from "@027apps/routines/catalogue.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type { AlarmMode, OccurrenceState } from "@027apps/routines/types.js";
import {
  ErrorBanner,
  OkBanner,
  alarmModeLabel,
  categoryLabelFor,
  correctionLabels,
  daysSummary,
  formatDate,
  formatInstant,
  formatTimeOfDay,
  historySourceLabel,
  occurrenceStateLabel,
  routineCategories,
  routineFormLabels,
  routineStateLabel,
  timesSummary,
  translator,
  type RoutinesPanelActions,
  type Translate,
} from "../shared";
import { RoutineForm } from "../components/routine-form";
import { RoutineParticipantPickerUnavailable } from "../components/participant-note";
import { RoutineChip } from "../components/category-chip";
import { ConfirmForm } from "../components/confirm-form";
import { CorrectionForm } from "../components/correction-form";
import { Select } from "../components/select";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES: readonly OccurrenceState[] = ["done", "skipped", "missed"];
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function param(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const value = searchParams[key];
  return typeof value === "string" ? value : undefined;
}

function depsFrom(context: ModulePageContext): RoutinesDeps {
  return { repository: createPostgresRoutinesRepository({ db: context.db }) };
}

async function displayName(context: ModulePageContext, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const { rows } = await context.db.query(
    "select display_name from public.profiles where id = $1",
    [userId],
  );
  const name = rows[0]?.display_name;
  return typeof name === "string" && name.trim() !== "" ? name : null;
}

interface OccurrenceSections {
  now: OccurrenceView[];
  later: OccurrenceView[];
  done: OccurrenceView[];
  missed: OccurrenceView[];
}

function splitOccurrences(occurrences: readonly OccurrenceView[], nowMs: number): OccurrenceSections {
  const sections: OccurrenceSections = { now: [], later: [], done: [], missed: [] };
  for (const item of occurrences) {
    if (item.state === "missed") sections.missed.push(item);
    else if (item.state === "done" || item.state === "skipped") sections.done.push(item);
    else if (Date.parse(item.scheduled_at) <= nowMs) sections.now.push(item);
    else sections.later.push(item);
  }
  return sections;
}

function errorCode(error: unknown): string {
  return error instanceof RoutinesDomainError ? error.code : "failed";
}

function actorLine(occurrence: OccurrenceView, tz: string, locale: string, tr: Translate): string | null {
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

function MyState({ occurrence, snoozeMax, tz, locale, tr }: {
  occurrence: OccurrenceView;
  snoozeMax: number;
  tz: string;
  locale: string;
  tr: Translate;
}) {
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
  if (parts.length === 0) return null;
  return <p className="text-[11px] text-muted-foreground">{parts.join(" · ")}</p>;
}

function OccurrenceActions({
  occurrence,
  actions,
  snoozeMax,
  tr,
}: {
  occurrence: OccurrenceView;
  actions: RoutinesPanelActions;
  snoozeMax: number;
  tr: Translate;
}) {
  const base = {
    routine: occurrence.routine_id,
    date: occurrence.date,
    time: occurrence.time,
    return_to: "/panel/routines",
  };
  if (occurrence.state === "pending") {
    const snoozeDisabled = occurrence.my.snooze_count >= snoozeMax || occurrence.my.dismissed_at !== null;
    return (
      <div className="flex flex-wrap gap-1.5">
        <form action={actions.resolve}>
          {Object.entries(base).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <input type="hidden" name="state" value="done" />
          <button type="submit" className={PRIMARY}>
            {tr("Mark done")}
          </button>
        </form>
        <form action={actions.resolve}>
          {Object.entries(base).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <input type="hidden" name="state" value="skipped" />
          <button type="submit" className={SECONDARY}>
            {tr("Not done")}
          </button>
        </form>
        <form action={actions.snooze}>
          {Object.entries(base).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <button type="submit" disabled={snoozeDisabled} className={SECONDARY}>
            {tr("Snooze")}
          </button>
        </form>
        <form action={actions.dismiss}>
          {Object.entries(base).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          <button type="submit" disabled={occurrence.my.dismissed_at !== null} className={SECONDARY}>
            {tr("Dismiss")}
          </button>
        </form>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {STATES.filter((state) => state !== occurrence.state).map((target) => (
        <a
          key={target}
          href={`/panel/routines?routine=${encodeURIComponent(occurrence.routine_id)}&correct=${target}&date=${occurrence.date}&time=${encodeURIComponent(occurrence.time)}`}
          className={SECONDARY}
        >
          {tr("Correct to {state}", { state: occurrenceStateLabel(target, tr) })}
        </a>
      ))}
    </div>
  );
}

function OccurrenceCard({
  occurrence,
  actions,
  locale,
  tz,
  snoozeMax,
  tr,
}: {
  occurrence: OccurrenceView;
  actions: RoutinesPanelActions;
  locale: string;
  tz: string;
  snoozeMax: number;
  tr: Translate;
}) {
  const style = categoryStyleFor(occurrence.category);
  const actor = actorLine(occurrence, tz, locale, tr);
  return (
    <article
      data-occurrence={`${occurrence.routine_id}:${occurrence.time}`}
      data-occurrence-state={occurrence.state}
      className={`flex flex-col gap-2 rounded-card border bg-surface p-3 ${
        occurrence.state === "missed" ? "border-destructive/40" : "border-border"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <time className="text-sm font-bold tabular-nums">
          {formatTimeOfDay(occurrence.time, locale)}
        </time>
        <a
          href={`/panel/routines?routine=${encodeURIComponent(occurrence.routine_id)}`}
          className="min-w-0 flex-1 truncate text-sm font-semibold text-foreground hover:underline"
        >
          {occurrence.title}
        </a>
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
      <MyState occurrence={occurrence} snoozeMax={snoozeMax} tz={tz} locale={locale} tr={tr} />
      <OccurrenceActions occurrence={occurrence} actions={actions} snoozeMax={snoozeMax} tr={tr} />
    </article>
  );
}

function SectionBlock({
  title,
  children,
  count,
}: {
  title: string;
  children: React.ReactNode;
  count: number;
}) {
  if (count === 0) return null;
  return (
    <section className="flex flex-col gap-2">
      <h2 className="text-[11px] font-bold uppercase tracking-wide text-muted-foreground">
        {title}
      </h2>
      <div className="flex flex-col gap-2">{children}</div>
    </section>
  );
}

interface CorrectionRequest {
  routineId: string;
  date: string;
  time: string;
  current: OccurrenceState;
  target: OccurrenceState;
  returnTo: string;
  cancelHref: string;
}

function CorrectionBlock({
  request,
  actions,
  tr,
}: {
  request: CorrectionRequest;
  actions: RoutinesPanelActions;
  tr: Translate;
}) {
  return (
    <CorrectionForm
      action={actions.correct}
      fields={{
        routine: request.routineId,
        date: request.date,
        time: request.time,
        state: request.target,
        return_to: request.returnTo,
      }}
      labels={correctionLabels(
        tr,
        occurrenceStateLabel(request.current, tr),
        occurrenceStateLabel(request.target, tr),
      )}
      cancelHref={request.cancelHref}
    />
  );
}

function detailCorrection(
  history: readonly HistoryEntryView[],
  targetRaw: string | undefined,
  date: string | undefined,
  time: string | undefined,
  routineId: string,
): CorrectionRequest | null {
  if (!targetRaw || !(STATES as readonly string[]).includes(targetRaw)) return null;
  if (!date || !time) return null;
  const latest = history.find(
    (entry) => entry.occurrence_date === date && entry.scheduled_time === time,
  );
  if (!latest || latest.to_state === targetRaw) return null;
  const detailHref = `/panel/routines?routine=${encodeURIComponent(routineId)}`;
  return {
    routineId,
    date,
    time,
    current: latest.to_state,
    target: targetRaw as OccurrenceState,
    returnTo: detailHref,
    cancelHref: detailHref,
  };
}

function TodayView({
  context,
  actions,
  occurrences,
  tz,
  snoozeMax,
  categories,
  correction,
  tr,
}: {
  context: ModulePageContext;
  actions: RoutinesPanelActions;
  occurrences: readonly OccurrenceView[];
  tz: string;
  snoozeMax: number;
  categories: ReturnType<typeof routineCategories>;
  correction: CorrectionRequest | null;
  tr: Translate;
}) {
  const sections = splitOccurrences(occurrences, Date.now());
  const total = occurrences.length;
  const done = occurrences.filter((item) => item.state === "done").length;
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  const summary = tr("{done} of {total} done", { done, total });
  return (
    <>
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-base font-bold">{tr("Today")}</h1>
          <p className="text-xs text-muted-foreground">
            {tr("Your routines and the ones shared with you.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href="/panel/routines/all" className={SECONDARY}>
            {tr("All routines")}
          </a>
          <a href="/panel/routines?new=1" className={PRIMARY}>
            {tr("New routine")}
          </a>
        </div>
      </header>

      {correction ? (
        <CorrectionBlock request={correction} actions={actions} tr={tr} />
      ) : null}

      <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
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

      <SectionBlock title={tr("Now")} count={sections.now.length}>
        {sections.now.map((item) => (
          <OccurrenceCard
            key={`${item.routine_id}:${item.time}`}
            occurrence={item}
            actions={actions}
            locale={context.locale}
            tz={tz}
            snoozeMax={snoozeMax}
            tr={tr}
          />
        ))}
      </SectionBlock>
      <SectionBlock title={tr("Later")} count={sections.later.length}>
        {sections.later.map((item) => (
          <OccurrenceCard
            key={`${item.routine_id}:${item.time}`}
            occurrence={item}
            actions={actions}
            locale={context.locale}
            tz={tz}
            snoozeMax={snoozeMax}
            tr={tr}
          />
        ))}
      </SectionBlock>
      <SectionBlock title={tr("Missed")} count={sections.missed.length}>
        {sections.missed.map((item) => (
          <OccurrenceCard
            key={`${item.routine_id}:${item.time}`}
            occurrence={item}
            actions={actions}
            locale={context.locale}
            tz={tz}
            snoozeMax={snoozeMax}
            tr={tr}
          />
        ))}
      </SectionBlock>
      <SectionBlock title={tr("Done")} count={sections.done.length}>
        {sections.done.map((item) => (
          <OccurrenceCard
            key={`${item.routine_id}:${item.time}`}
            occurrence={item}
            actions={actions}
            locale={context.locale}
            tz={tz}
            snoozeMax={snoozeMax}
            tr={tr}
          />
        ))}
      </SectionBlock>

      <details className="rounded-card border border-border bg-surface p-4">
        <summary className="min-h-11 cursor-pointer text-xs font-semibold">
          {tr("Quick add")}
        </summary>
        <form action={actions.create} className="mt-3 flex flex-wrap items-end gap-2">
          <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
            {tr("Title")}
            <input
              type="text"
              name="title"
              required
              maxLength={120}
              className="min-h-11 w-full rounded-control border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
          </label>
          <label className="flex w-32 flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
            {tr("Time")}
            <input
              type="time"
              name="times"
              required
              defaultValue="09:00"
              className="min-h-11 w-full rounded-control border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            />
          </label>
          <label className="flex min-w-0 flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
            {tr("Category")}
            <Select name="category" required defaultValue="other">
              {categories.map((category) => (
                <option key={category.key} value={category.key}>
                  {category.label}
                </option>
              ))}
            </Select>
          </label>
          <button type="submit" className={PRIMARY}>
            {tr("Add routine")}
          </button>
        </form>
      </details>
    </>
  );
}

function HistoryList({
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
  const latest = history.filter((entry) => {
    const key = `${entry.occurrence_date}|${entry.scheduled_time}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const latestIds = new Set(latest.map((entry) => entry.id));
  return (
    <ul className="flex flex-col gap-2" data-history-list="true">
      {history.map((entry) => (
        <li
          key={entry.id}
          className="flex flex-col gap-1 rounded-card border border-border bg-background p-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold tabular-nums">
              {formatDate(entry.occurrence_date, locale)} · {formatTimeOfDay(entry.scheduled_time, locale)}
            </span>
            <span data-history-transition="true">
              {entry.from_state ? occurrenceStateLabel(entry.from_state, tr) : occurrenceStateLabel("pending", tr)}
              {" → "}
              {occurrenceStateLabel(entry.to_state, tr)}
            </span>
            <span className="text-muted-foreground">{historySourceLabel(entry.source, tr)}</span>
          </div>
          <p className="text-muted-foreground">
            {entry.actor_name ?? tr("System")} · {formatInstant(entry.created_at, tz, locale)}
          </p>
          {entry.note ? <p className="text-foreground">{entry.note}</p> : null}
          {latestIds.has(entry.id) ? (
            <div className="flex flex-wrap gap-1.5">
              {STATES.filter((state) => state !== entry.to_state).map((target) => (
                <a
                  key={target}
                  href={`/panel/routines?routine=${encodeURIComponent(routineId)}&correct=${target}&date=${entry.occurrence_date}&time=${encodeURIComponent(entry.scheduled_time)}`}
                  className="inline-flex min-h-11 items-center text-xs font-semibold text-accent hover:underline"
                >
                  {tr("Correct to {state}", { state: occurrenceStateLabel(target, tr) })}
                </a>
              ))}
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

function DetailSections({
  routine,
  history,
  tz,
  locale,
  tr,
}: {
  routine: RoutineDetailView;
  history: readonly HistoryEntryView[];
  tz: string;
  locale: string;
  tr: Translate;
}) {
  return (
    <>
      <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {tr("Routine")}
        </h2>
        <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
          <div>
            <dt className="text-[11px] font-semibold text-muted-foreground">{tr("Times")}</dt>
            <dd>{timesSummary(routine.times, locale)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-muted-foreground">{tr("Days")}</dt>
            <dd>{daysSummary(routine.weekdays, locale, tr)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-muted-foreground">{tr("Start date")}</dt>
            <dd>{formatDate(routine.startDate, locale)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-muted-foreground">{tr("End date (optional)")}</dt>
            <dd>{routine.endDate ? formatDate(routine.endDate, locale) : tr("No end date")}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-muted-foreground">{tr("Default alarm mode")}</dt>
            <dd>{alarmModeLabel(routine.defaultAlarmMode, tr)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-muted-foreground">{tr("Sound")} / {tr("Vibration")}</dt>
            <dd>
              {routine.soundEnabled ? tr("On") : tr("Off")} · {routine.vibrateEnabled ? tr("On") : tr("Off")}
            </dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-muted-foreground">{tr("My alarm type")}</dt>
            <dd>{alarmModeLabel(routine.myPreference.alarmMode, tr)}</dd>
          </div>
          <div>
            <dt className="text-[11px] font-semibold text-muted-foreground">{tr("Participants")}</dt>
            <dd>
              {routine.participants.map((participant) => participant.displayName ?? "—").join(", ")}
            </dd>
          </div>
        </dl>
        {routine.notes ? (
          <div className="flex flex-col gap-1">
            <h3 className="text-[11px] font-semibold text-muted-foreground">{tr("Notes")}</h3>
            <p className="whitespace-pre-wrap text-xs">{routine.notes}</p>
          </div>
        ) : null}
      </section>
      <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {tr("History")}
        </h2>
        <HistoryList history={history} routineId={routine.id} tz={tz} locale={locale} tr={tr} />
      </section>
    </>
  );
}

function DetailView({
  context,
  actions,
  routine,
  history,
  editedByName,
  tz,
  tr,
}: {
  context: ModulePageContext;
  actions: RoutinesPanelActions;
  routine: RoutineDetailView;
  history: readonly HistoryEntryView[];
  editedByName: string | null;
  tz: string;
  tr: Translate;
}) {
  const style = categoryStyleFor(routine.category);
  const isCreator = routine.createdBy === context.caller.userId;
  const editedAt = routine.lastEditedAt ? formatInstant(routine.lastEditedAt, routine.tz, context.locale) : null;
  return (
    <>
      <header className="flex flex-col gap-1">
        <a href="/panel/routines" className="text-xs font-semibold text-accent hover:underline">
          {tr("Back to today")}
        </a>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-base font-bold">{routine.title}</h1>
          <RoutineChip
            label={categoryLabelFor(routine.category, context.locale)}
            color={style.color}
            icon={style.icon}
          />
          <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold">
            {routineStateLabel(routine.state, tr)}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {timesSummary(routine.times, context.locale)} · {daysSummary(routine.weekdays, context.locale, tr)}
        </p>
      </header>
      <DetailSections routine={routine} history={history} tz={tz} locale={context.locale} tr={tr} />
      {editedAt ? (
        <p className="text-xs text-muted-foreground">
          {editedByName
            ? tr("Last edited by {name} on {date}", { name: editedByName, date: editedAt })
            : tr("Last edited on {date}", { date: editedAt })}
        </p>
      ) : null}
      <div className="action-dock">
        <div className="action-dock__start">
          <ConfirmForm
            action={actions.remove}
            fields={{ routine: routine.id, return_to: "/panel/routines/all" }}
            label={tr("Delete routine")}
            title={tr("Delete this routine?")}
            body={tr("This routine and its history will be deleted for everyone.")}
            confirmLabel={tr("Delete routine")}
            cancelLabel={tr("Cancel")}
          />
        </div>
        <div className="action-dock__actions">
          {isCreator ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              title={tr("The routine creator cannot leave.")}
              className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold opacity-50"
            >
              {tr("Leave routine")}
            </button>
          ) : (
            <form action={actions.leave}>
              <input type="hidden" name="routine" value={routine.id} />
              <input type="hidden" name="return_to" value="/panel/routines/all" />
              <button type="submit" className={SECONDARY}>
                {tr("Leave routine")}
              </button>
            </form>
          )}
          <form action={routine.pausedAt ? actions.resume : actions.pause}>
            <input type="hidden" name="routine" value={routine.id} />
            <input type="hidden" name="return_to" value={`/panel/routines?routine=${encodeURIComponent(routine.id)}`} />
            <button type="submit" className={SECONDARY}>
              {routine.pausedAt ? tr("Resume") : tr("Pause")}
            </button>
          </form>
          <a
            href={`/panel/routines?routine=${encodeURIComponent(routine.id)}&edit=1`}
            className={PRIMARY}
          >
            {tr("Edit")}
          </a>
        </div>
      </div>
      {isCreator ? (
        <p role="alert" data-code="owner_cannot_leave" className="text-xs font-semibold text-destructive">
          {tr("The routine creator cannot leave.")}
        </p>
      ) : null}
      {isCreator ? null : <RoutineParticipantPickerUnavailable tr={tr} />}
    </>
  );
}

export interface RoutinesTodayPageProps {
  context: ModulePageContext;
  actions: RoutinesPanelActions;
}

export default async function RoutinesTodayPage({ context, actions }: RoutinesTodayPageProps) {
  const tr = translator(context);
  const error = param(context.searchParams, "error");
  const ok = param(context.searchParams, "ok");
  const userId = context.caller.userId;
  const deps = depsFrom(context);
  const repository = deps.repository;
  const settings = await repository.readSettings().catch(() => null);
  const tz =
    (await repository.profileTimezone(userId).catch(() => null)) ??
    (await repository.instanceTimezone().catch(() => "UTC"));
  const categories = routineCategories(context.locale);

  const routineId = param(context.searchParams, "routine");
  if (routineId !== undefined) {
    if (!UUID.test(routineId)) {
      return (
        <section className="flex flex-col gap-3">
          <ErrorBanner code={error ?? "not_found"} tr={tr} />
          <a href="/panel/routines" className="text-xs font-semibold text-accent hover:underline">
            {tr("Back to today")}
          </a>
        </section>
      );
    }
    let routine: RoutineDetailView;
    try {
      routine = await getRoutineDetail(deps, userId, routineId);
    } catch (cause) {
      return (
        <section className="flex flex-col gap-3">
          <ErrorBanner code={error ?? errorCode(cause)} tr={tr} />
          <a href="/panel/routines" className="text-xs font-semibold text-accent hover:underline">
            {tr("Back to today")}
          </a>
        </section>
      );
    }
    const isCreator = routine.createdBy === userId;
    if (param(context.searchParams, "edit") === "1") {
      const candidates = isCreator ? (await participantCandidates(deps, userId, {})).candidates : [];
      return (
        <section aria-labelledby="routine-form-title" className="flex flex-col gap-4">
          <ErrorBanner code={error} tr={tr} />
          <OkBanner code={ok} tr={tr} />
          <div id="routine-form-title">
            <h1 className="mb-2 text-base font-bold">{tr("Edit routine")}</h1>
            <RoutineForm
              action={actions.update}
              mode="edit"
              routine={routine}
              categories={categories}
              maxTimes={settings?.maxTimesPerRoutine ?? 12}
              defaultStartDate={routine.startDate}
              defaultAlarmMode={routine.defaultAlarmMode as AlarmMode}
              candidates={candidates}
              canManageParticipants={isCreator}
              labels={routineFormLabels(tr, context.locale, settings?.maxTimesPerRoutine ?? 12)}
              cancelHref={`/panel/routines?routine=${encodeURIComponent(routine.id)}`}
            />
          </div>
        </section>
      );
    }
    const history = await routineHistory(deps, userId, routineId, { limit: 50 }).catch(
      () => ({ history: [] as HistoryEntryView[], nextCursor: null }),
    );
    const editedByName = await displayName(context, routine.lastEditedBy).catch(() => null);
    const correction = detailCorrection(
      history.history,
      param(context.searchParams, "correct"),
      param(context.searchParams, "date"),
      param(context.searchParams, "time"),
      routine.id,
    );
    return (
      <section aria-labelledby="routine-detail-title" className="flex flex-col gap-4">
        <ErrorBanner code={error} tr={tr} />
        <OkBanner code={ok} tr={tr} />
        {correction ? <CorrectionBlock request={correction} actions={actions} tr={tr} /> : null}
        <div id="routine-detail-title">
          <DetailView
            context={context}
            actions={actions}
            routine={routine}
            history={history.history}
            editedByName={editedByName}
            tz={routine.tz}
            tr={tr}
          />
        </div>
      </section>
    );
  }

  if (param(context.searchParams, "new") === "1") {
    let candidates: RoutineDetailView["participants"] extends never ? never : Array<{ id: string; displayName: string }> = [];
    try {
      candidates = (await participantCandidates(deps, userId, {})).candidates;
    } catch {
      candidates = [];
    }
    const today = localDate(new Date().toISOString(), tz);
    return (
      <section aria-labelledby="routine-form-title" className="flex flex-col gap-4">
        <ErrorBanner code={error} tr={tr} />
        <div id="routine-form-title">
          <h1 className="mb-2 text-base font-bold">{tr("New routine")}</h1>
          <RoutineForm
            action={actions.create}
            mode="create"
            categories={categories}
            maxTimes={settings?.maxTimesPerRoutine ?? 12}
            defaultStartDate={today}
            defaultAlarmMode={(settings?.defaultAlarmMode ?? "full_screen") as AlarmMode}
            candidates={candidates}
            canManageParticipants
            labels={routineFormLabels(tr, context.locale, settings?.maxTimesPerRoutine ?? 12)}
            cancelHref="/panel/routines"
          />
        </div>
      </section>
    );
  }

  let occurrences: OccurrenceView[] = [];
  let loadFailed = false;
  try {
    const result = await todayOccurrences(deps, userId, {});
    occurrences = result.occurrences;
  } catch (cause) {
    loadFailed = true;
    const failure = errorCode(cause);
    return (
      <section className="flex flex-col gap-4">
        <ErrorBanner code={error ?? failure} tr={tr} />
      </section>
    );
  }
  const correctionState = param(context.searchParams, "correct");
  const correctionRoutine = param(context.searchParams, "routine");
  const correctionDate = param(context.searchParams, "date");
  const correctionTime = param(context.searchParams, "time");
  let correction: CorrectionRequest | null = null;
  if (
    correctionState !== undefined &&
    STATES.includes(correctionState as OccurrenceState) &&
    correctionRoutine !== undefined &&
    correctionDate !== undefined &&
    correctionTime !== undefined
  ) {
    const found = occurrences.find(
      (item) =>
        item.routine_id === correctionRoutine &&
        item.date === correctionDate &&
        item.time === correctionTime,
    );
    if (found && found.state !== correctionState && found.state !== "pending") {
      correction = {
        routineId: found.routine_id,
        date: found.date,
        time: found.time,
        current: found.state,
        target: correctionState as OccurrenceState,
        returnTo: "/panel/routines",
        cancelHref: "/panel/routines",
      };
    }
  }

  return (
    <section aria-labelledby="routines-today-title" className="flex flex-col gap-4">
      <ErrorBanner code={error} tr={tr} />
      <OkBanner code={ok} tr={tr} />
      <div id="routines-today-title">
        <TodayView
          context={context}
          actions={actions}
          occurrences={occurrences}
          tz={tz}
          snoozeMax={settings?.snoozeMax ?? 3}
          categories={categories}
          correction={correction}
          tr={tr}
        />
      </div>
    </section>
  );
}
