import Link from "next/link";
import { notFound } from "next/navigation";
import { pwaTranslator } from "@/lib/pwa/i18n";
import {
  ActionDock,
  ActionDockActions,
  ActionDockStart,
} from "@/components/ui/action-dock";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadRoutineDetail } from "@/lib/app/routines";
import { requireAppSession } from "@/lib/app/session";
import { requestLocale } from "@/lib/request-locale";
import { RoutinesHeader } from "@/components/app/routines/header";
import { RoutinesNotice } from "@/components/app/routines/banners";
import {
  RoutineHistory,
  RoutineMeta,
  latestHistoryStates,
} from "@/components/app/routines/detail-sections";
import { ConfirmForm } from "@027apps/routines/admin/components/confirm-form";
import { CorrectionForm } from "@027apps/routines/admin/components/correction-form";
import {
  categoryLabelFor,
  correctionLabels,
  formatInstant,
  routineStateLabel,
  type Translate,
} from "@027apps/routines/admin/shared";
import { categoryStyleFor } from "@027apps/routines/catalogue.js";
import { RoutineChip } from "@027apps/routines/admin/components/category-chip";
import type { OccurrenceState } from "@027apps/routines/types.js";
import {
  correctOccurrenceAction,
  deleteRoutineAction,
  leaveRoutineAction,
  pauseRoutineAction,
  resumeRoutineAction,
} from "@/app/app/routines/actions";

export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATES: readonly OccurrenceState[] = ["done", "skipped", "missed"];

interface DetailQuery {
  correct?: string | string[];
  date?: string | string[];
  time?: string | string[];
  ok?: string | string[];
  error?: string | string[];
}

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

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

interface DetailCorrection {
  target: OccurrenceState;
  date: string;
  time: string;
  current: OccurrenceState;
}

function resolveDetailCorrection(
  query: DetailQuery,
  history: readonly import("@027apps/routines/service.js").HistoryEntryView[],
): DetailCorrection | null {
  const target = first(query.correct);
  const date = first(query.date);
  const time = first(query.time);
  if (!target || !(STATES as readonly string[]).includes(target)) return null;
  if (!date || !time) return null;
  const current = latestHistoryStates(history).get(`${date}|${time}`);
  if (!current || current === target) return null;
  return { target: target as OccurrenceState, date, time, current };
}

interface DetailScreenProps {
  routine: import("@027apps/routines/service.js").RoutineDetailView;
  history: readonly import("@027apps/routines/service.js").HistoryEntryView[];
  correction: DetailCorrection | null;
  isCreator: boolean;
  editedAt: string | null;
  icon: { color: string; svg: string | null };
  locale: import("@027apps/i18n/types.js").Locale;
  title: string;
  tr: Translate;
  ok: string | null;
  error: string | null;
}

function RoutineDetailScreen({
  routine,
  history,
  correction,
  isCreator,
  editedAt,
  icon,
  locale,
  title,
  tr,
  ok,
  error,
}: DetailScreenProps) {
  const style = categoryStyleFor(routine.category);
  const detailHref = `/app/routines/${routine.id}`;
  return (
    <div className="app-page">
      <RoutinesHeader
        title={routine.title}
        backHref="/app/routines"
        backLabel={tr("Back")}
        icon={icon}
        fallbackName={title}
      />
      <RoutinesNotice code={error} kind="error" tr={tr} />
      <RoutinesNotice code={ok} kind="ok" tr={tr} />
      <p className="flex flex-wrap items-center gap-2 text-xs">
        <RoutineChip
          label={categoryLabelFor(routine.category, locale)}
          color={style.color}
          icon={style.icon}
        />
        <span className="rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold">
          {routineStateLabel(routine.state, tr)}
        </span>
      </p>
      {correction ? (
        <CorrectionForm
          action={correctOccurrenceAction}
          fields={{
            routine: routine.id,
            date: correction.date,
            time: correction.time,
            state: correction.target,
            return_to: detailHref,
          }}
          labels={correctionLabels(
            tr,
            stateLabel(correction.current, tr),
            stateLabel(correction.target, tr),
          )}
          cancelHref={detailHref}
        />
      ) : null}
      <RoutineMeta routine={routine} locale={locale} tr={tr} />
      {editedAt ? (
        <p className="text-xs text-muted-foreground">
          {tr("Last edited on {date}", { date: editedAt })}
        </p>
      ) : null}
      <section className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {tr("History")}
        </h2>
        <RoutineHistory
          history={history}
          routineId={routine.id}
          tz={routine.tz}
          locale={locale}
          tr={tr}
        />
      </section>
      {isCreator ? (
        <p role="alert" data-code="owner_cannot_leave" className="text-xs font-semibold text-destructive">
          {tr("The routine creator cannot leave.")}
        </p>
      ) : null}
      <ActionDock>
        <ActionDockStart>
          <ConfirmForm
            action={deleteRoutineAction}
            fields={{ routine: routine.id, return_to: "/app/routines" }}
            label={tr("Delete routine")}
            title={tr("Delete this routine?")}
            body={tr("This routine and its history will be deleted for everyone.")}
            confirmLabel={tr("Delete routine")}
            cancelLabel={tr("Cancel")}
          />
        </ActionDockStart>
        <ActionDockActions>
          {isCreator ? (
            <button
              type="button"
              disabled
              aria-disabled="true"
              title={tr("The routine creator cannot leave.")}
              className="app-btn app-btn--ghost"
            >
              {tr("Leave routine")}
            </button>
          ) : (
            <form action={leaveRoutineAction}>
              <input type="hidden" name="routine" value={routine.id} />
              <input type="hidden" name="return_to" value="/app/routines" />
              <button type="submit" className="app-btn app-btn--ghost">
                {tr("Leave routine")}
              </button>
            </form>
          )}
          <form action={routine.pausedAt ? resumeRoutineAction : pauseRoutineAction}>
            <input type="hidden" name="routine" value={routine.id} />
            <input type="hidden" name="return_to" value={detailHref} />
            <button type="submit" className="app-btn app-btn--ghost">
              {routine.pausedAt ? tr("Resume") : tr("Pause")}
            </button>
          </form>
          <Link className="app-btn app-btn--primary" href={`${detailHref}/edit`}>
            {tr("Edit")}
          </Link>
        </ActionDockActions>
      </ActionDock>
    </div>
  );
}

/**
 * One routine: its definition, participants, history and corrections. Any
 * participant edits, deletes and leaves; the creator's leave is disabled with
 * the domain `owner_cannot_leave`. A non-participant gets a readable 404.
 */
export default async function RoutineDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<DetailQuery>;
}) {
  const user = await requireAppSession();
  const [{ id }, locale, icon, modules, query] = await Promise.all([
    params,
    requestLocale(),
    loadModuleIcon("routines"),
    loadAppModules(),
    searchParams ?? Promise.resolve({} as DetailQuery),
  ]);
  if (!UUID.test(id)) notFound();
  const detail = await loadRoutineDetail(user, id);
  if (!detail) notFound();

  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "routines")?.name ?? tr("Routines");
  const { routine, history } = detail;
  const editedAt = routine.lastEditedAt
    ? formatInstant(routine.lastEditedAt, routine.tz, locale)
    : null;
  return (
    <RoutineDetailScreen
      routine={routine}
      history={history}
      correction={resolveDetailCorrection(query, history)}
      isCreator={routine.createdBy === user.id}
      editedAt={editedAt}
      icon={icon}
      locale={locale}
      title={title}
      tr={tr}
      ok={first(query.ok)}
      error={first(query.error)}
    />
  );
}
