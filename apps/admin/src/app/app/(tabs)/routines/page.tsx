import Link from "next/link";
import { notFound } from "next/navigation";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { ActionRow } from "@/components/ui/action-dock";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadRoutinesList, loadRoutinesToday, resolveTodayDate } from "@/lib/app/routines";
import { requireAppSession } from "@/lib/app/session";
import { requestLocale } from "@/lib/request-locale";
import { RoutinesHeader } from "@/components/app/routines/header";
import {
  RoutinesList,
  RoutinesPushNote,
  RoutinesTabs,
  RoutinesTodayView,
} from "@/components/app/routines/today-view";
import { RoutinesNotice } from "@/components/app/routines/banners";
import { CorrectionForm } from "@027apps/routines/admin/components/correction-form";
import {
  correctionLabels,
  type Translate,
} from "@027apps/routines/admin/shared";
import type { OccurrenceView } from "@027apps/routines/service.js";
import type { OccurrenceState } from "@027apps/routines/types.js";
import { correctOccurrenceAction } from "@/app/app/routines/actions";

/** Reads the session, locale, module icon and the caller's takes per request. */
export const instant = false;

const STATES: readonly OccurrenceState[] = ["done", "skipped", "missed"];

interface RoutinesPageQuery {
  tab?: string | string[];
  date?: string | string[];
  routine?: string | string[];
  correct?: string | string[];
  time?: string | string[];
  ok?: string | string[];
  error?: string | string[];
}

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

function stateLabel(state: OccurrenceView["state"], tr: Translate): string {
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

function findCorrection(
  occurrences: readonly OccurrenceView[],
  query: { correct: string | null; routine: string | null; time: string | null },
  date: string,
): { occurrence: OccurrenceView; target: OccurrenceState } | null {
  const target = query.correct;
  if (!target || !(STATES as readonly string[]).includes(target)) return null;
  if (!query.routine || !query.time) return null;
  const occurrence = occurrences.find(
    (item) =>
      item.routine_id === query.routine &&
      item.date === date &&
      item.time === query.time,
  );
  if (!occurrence || occurrence.state === "pending" || occurrence.state === target) return null;
  return { occurrence, target: target as OccurrenceState };
}


function routinesTab(query: RoutinesPageQuery): "today" | "routines" {
  return first(query.tab) === "routines" ? "routines" : "today";
}

function backHrefFor(requestedDate: string | undefined, resolvedDate: string): string {
  return requestedDate && requestedDate !== resolvedDate
    ? `/app/routines?date=${resolvedDate}`
    : "/app/routines";
}

function correctionFor(
  data: { occurrences: readonly OccurrenceView[]; date: string },
  query: RoutinesPageQuery,
): ReturnType<typeof findCorrection> {
  return findCorrection(
    data.occurrences,
    { correct: first(query.correct), routine: first(query.routine), time: first(query.time) },
    data.date,
  );
}

interface RoutinesScreenProps {
  tab: "today" | "routines";
  data: import("@/lib/app/routines").RoutinesTodayData;
  routines: readonly import("@027apps/routines/service.js").RoutineDetailView[] | null;
  correction: ReturnType<typeof findCorrection>;
  backHref: string;
  highlightId: string | null;
  icon: { color: string; svg: string | null };
  locale: import("@027apps/i18n/types.js").Locale;
  title: string;
  tr: Translate;
  ok: string | null;
  error: string | null;
}

function RoutinesScreen({
  tab,
  data,
  routines,
  correction,
  backHref,
  highlightId,
  icon,
  locale,
  title,
  tr,
  ok,
  error,
}: RoutinesScreenProps) {
  return (
    <div className="app-page">
      <RoutinesHeader
        title={title}
        subtitle={tr("Your routines and the ones shared with you.")}
        backHref="/app/modules"
        backLabel={tr("Back")}
        icon={icon}
        fallbackName={title}
      />
      <RoutinesTabs tab={tab} title={title} tr={tr} />
      <ActionRow>
        <Link className="app-btn app-btn--primary" href="/app/routines/new">
          {tr("New routine")}
        </Link>
      </ActionRow>
      <RoutinesNotice code={error} kind="error" tr={tr} />
      <RoutinesNotice code={ok} kind="ok" tr={tr} />
      {correction ? (
        <CorrectionForm
          action={correctOccurrenceAction}
          fields={{
            routine: correction.occurrence.routine_id,
            date: correction.occurrence.date,
            time: correction.occurrence.time,
            state: correction.target,
            return_to: backHref,
          }}
          labels={correctionLabels(
            tr,
            stateLabel(correction.occurrence.state, tr),
            stateLabel(correction.target, tr),
          )}
          cancelHref={backHref}
        />
      ) : null}
      {tab === "routines" ? (
        <RoutinesList routines={routines ?? []} locale={locale} tr={tr} />
      ) : (
        <>
          <RoutinesTodayView
            occurrences={data.occurrences}
            tz={data.timezone}
            locale={locale}
            snoozeMax={data.settings.snoozeMax}
            backHref={backHref}
            highlightId={highlightId}
            nowMs={data.nowMs}
            tr={tr}
          />
          <RoutinesPushNote tr={tr} />
        </>
      )}
    </div>
  );
}


async function loadScreenData(
  user: Awaited<ReturnType<typeof requireAppSession>>,
  requestedDate: string | undefined,
  tab: "today" | "routines",
): Promise<{
  data: import("@/lib/app/routines").RoutinesTodayData;
  routines: readonly import("@027apps/routines/service.js").RoutineDetailView[] | null;
} | null> {
  const data = await loadRoutinesToday(user, requestedDate);
  if (!data) return null;
  const routines = tab === "routines" ? await loadRoutinesList(user) : null;
  if (tab === "routines" && routines === null) return null;
  return { data, routines };
}

/**
 * Routines: today's takes (Now / Later / Missed / Done) with their actions and
 * the Routines list as the second tab. Deep links from push (`routine` and
 * `date`) open that day and highlight the routine's takes.
 */
export default async function RoutinesPage({
  searchParams,
}: {
  searchParams?: Promise<RoutinesPageQuery>;
}) {
  const user = await requireAppSession();
  const [query, locale, icon, modules] = await Promise.all([
    searchParams ?? Promise.resolve({} as RoutinesPageQuery),
    requestLocale(),
    loadModuleIcon("routines"),
    loadAppModules(),
  ]);
  const requestedDate = resolveTodayDate(first(query.date) ?? undefined);
  const tab = routinesTab(query);
  const loaded = await loadScreenData(user, requestedDate, tab);
  if (!loaded) notFound();

  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "routines")?.name ?? tr("Routines");
  const backHref = backHrefFor(requestedDate, loaded.data.date);
  return (
    <RoutinesScreen
      tab={tab}
      data={loaded.data}
      routines={loaded.routines}
      correction={tab === "today" ? correctionFor(loaded.data, query) : null}
      backHref={backHref}
      highlightId={tab === "today" ? first(query.routine) : null}
      icon={icon}
      locale={locale}
      title={title}
      tr={tr}
      ok={first(query.ok)}
      error={first(query.error)}
    />
  );
}
