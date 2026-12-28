import {
  createPostgresRoutinesRepository,
  listRoutines,
  type RoutineDetailView,
  type RoutinesDeps,
} from "@027apps/routines/service.js";
import { categoryStyleFor } from "@027apps/routines/catalogue.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import {
  ErrorBanner,
  OkBanner,
  categoryLabelFor,
  daysSummary,
  formatDate,
  formatInstant,
  routineStateLabel,
  timesSummary,
  translator,
  type RoutinesPanelActions,
  type Translate,
} from "../shared";
import { RoutineChip } from "../components/category-chip";
import { ConfirmForm } from "../components/confirm-form";
import { Select } from "../components/select";

const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-control border border-border bg-surface px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const FILTER_STATES = ["active", "paused", "finished", "all"] as const;
type FilterState = (typeof FILTER_STATES)[number];

function param(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string | undefined {
  const value = searchParams[key];
  return typeof value === "string" ? value : undefined;
}

function filterState(raw: string | undefined): FilterState {
  return raw && (FILTER_STATES as readonly string[]).includes(raw) ? (raw as FilterState) : "active";
}

function matchesFilter(routine: RoutineDetailView, state: FilterState, query: string): boolean {
  if (state !== "all" && routine.state !== state) return false;
  const needle = query.trim().toLocaleLowerCase();
  if (needle === "") return true;
  return routine.title.toLocaleLowerCase().includes(needle);
}

function stateLabel(state: FilterState, tr: Translate): string {
  if (state === "all") return tr("All");
  return routineStateLabel(state, tr);
}

function RoutineCard({
  routine,
  actions,
  locale,
  tr,
}: {
  routine: RoutineDetailView;
  actions: RoutinesPanelActions;
  locale: string;
  tr: Translate;
}) {
  const style = categoryStyleFor(routine.category);
  const detailHref = `/panel/routines?routine=${encodeURIComponent(routine.id)}`;
  const next = routine.nextOccurrence;
  return (
    <article
      data-routine-card={routine.id}
      data-routine-state={routine.state}
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-center gap-2">
        <a href={detailHref} className="min-w-0 flex-1 truncate text-sm font-semibold hover:underline">
          {routine.title}
        </a>
        <RoutineChip
          label={categoryLabelFor(routine.category, locale)}
          color={style.color}
          icon={style.icon}
        />
        <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold">
          {routineStateLabel(routine.state, tr)}
        </span>
      </div>
      <p className="text-xs text-muted-foreground">
        {timesSummary(routine.times, locale)} · {daysSummary(routine.weekdays, locale, tr)}
      </p>
      <p className="text-xs text-muted-foreground">
        {formatDate(routine.startDate, locale)} – {routine.endDate ? formatDate(routine.endDate, locale) : tr("No end date")}
      </p>
      <p className="text-xs text-muted-foreground">
        {routine.participants.map((participant) => participant.displayName ?? "—").join(", ")}
      </p>
      <p className="text-xs text-muted-foreground">
        {next
          ? tr("Next take: {date}", {
              date: `${formatDate(next.date, locale)} · ${formatInstant(next.scheduledAt, routine.tz, locale)}`,
            })
          : tr("No upcoming take")}
      </p>
      <p className="text-xs text-muted-foreground">
        {tr("{done} of {total} done today", {
          done: routine.today.done,
          total: routine.today.total,
        })}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <a href={`${detailHref}&edit=1`} className={SECONDARY}>
          {tr("Edit")}
        </a>
        <form action={routine.pausedAt ? actions.resume : actions.pause}>
          <input type="hidden" name="routine" value={routine.id} />
          <input type="hidden" name="return_to" value="/panel/routines/all" />
          <button type="submit" className={SECONDARY}>
            {routine.pausedAt ? tr("Resume") : tr("Pause")}
          </button>
        </form>
        <ConfirmForm
          action={actions.remove}
          fields={{ routine: routine.id, return_to: "/panel/routines/all" }}
          label={tr("Delete")}
          title={tr("Delete this routine?")}
          body={tr("This routine and its history will be deleted for everyone.")}
          confirmLabel={tr("Delete routine")}
          cancelLabel={tr("Cancel")}
        />
      </div>
    </article>
  );
}

function ListFilters({
  state,
  query,
  tr,
}: {
  state: FilterState;
  query: string;
  tr: Translate;
}) {
  return (
    <form method="get" action="/panel/routines/all" className="flex flex-wrap items-end gap-2">
      <label className="flex min-w-0 flex-1 basis-48 flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
        {tr("Search routines…")}
        <input
          type="search"
          name="q"
          defaultValue={query}
          className="min-h-11 w-full rounded-control border border-border bg-background px-2 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        />
      </label>
      <label className="flex flex-col gap-1 text-[11px] font-semibold text-muted-foreground">
        {tr("Status")}
        <Select name="state" defaultValue={state}>
          {FILTER_STATES.map((value) => (
            <option key={value} value={value}>
              {stateLabel(value, tr)}
            </option>
          ))}
        </Select>
      </label>
      <button type="submit" className={SECONDARY}>
        {tr("Apply")}
      </button>
    </form>
  );
}

export interface RoutinesAllPageProps {
  context: ModulePageContext;
  actions: RoutinesPanelActions;
}

export default async function RoutinesAllPage({ context, actions }: RoutinesAllPageProps) {
  const tr = translator(context);
  const error = param(context.searchParams, "error");
  const ok = param(context.searchParams, "ok");
  const state = filterState(param(context.searchParams, "state"));
  const query = param(context.searchParams, "q") ?? "";
  const deps: RoutinesDeps = {
    repository: createPostgresRoutinesRepository({ db: context.db }),
  };
  let routines: RoutineDetailView[] = [];
  let failed = false;
  try {
    routines = await listRoutines(deps, context.caller.userId);
  } catch {
    failed = true;
  }
  const visible = routines.filter((routine) => matchesFilter(routine, state, query));
  return (
    <section aria-labelledby="routines-all-title" className="flex flex-col gap-4">
      <ErrorBanner code={error ?? (failed ? "insufficient_scope" : undefined)} tr={tr} />
      <OkBanner code={ok} tr={tr} />
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 id="routines-all-title" className="text-base font-bold">
            {tr("All routines")}
          </h1>
          <p className="text-xs text-muted-foreground">
            {tr("Every routine you take part in.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <a href="/panel/routines" className={SECONDARY}>
            {tr("Today")}
          </a>
          <a href="/panel/routines?new=1" className={PRIMARY}>
            {tr("New routine")}
          </a>
        </div>
      </header>
      <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
        <ListFilters state={state} query={query} tr={tr} />
        {visible.length === 0 ? (
          <p className="text-xs text-muted-foreground">{tr("No routines match these filters.")}</p>
        ) : (
          <div className="flex flex-col gap-3">
            {visible.map((routine) => (
              <RoutineCard
                key={routine.id}
                routine={routine}
                actions={actions}
                locale={context.locale}
                tr={tr}
              />
            ))}
          </div>
        )}
      </section>
    </section>
  );
}
