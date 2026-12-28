import { notFound } from "next/navigation";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadRoutineFormContext } from "@/lib/app/routines";
import { requireAppSession } from "@/lib/app/session";
import { requestLocale } from "@/lib/request-locale";
import { RoutinesHeader } from "@/components/app/routines/header";
import { RoutinesNotice } from "@/components/app/routines/banners";
import { RoutineForm } from "@027apps/routines/admin/components/routine-form";
import { routineCategories, routineFormLabels } from "@027apps/routines/admin/shared";
import { createRoutineAction } from "@/app/app/routines/actions";

export const instant = false;

interface NewRoutineQuery {
  error?: string | string[];
}

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** The new-routine form: times, weekdays, dates, category, alarm and people. */
export default async function NewRoutinePage({
  searchParams,
}: {
  searchParams?: Promise<NewRoutineQuery>;
} = {}) {
  const user = await requireAppSession();
  const [locale, icon, modules, query, context] = await Promise.all([
    requestLocale(),
    loadModuleIcon("routines"),
    loadAppModules(),
    searchParams ?? Promise.resolve({} as NewRoutineQuery),
    loadRoutineFormContext(user),
  ]);
  if (!context) notFound();
  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "routines")?.name ?? tr("Routines");
  return (
    <div className="app-page">
      <RoutinesHeader
        title={tr("New routine")}
        backHref="/app/routines"
        backLabel={tr("Back")}
        icon={icon}
        fallbackName={title}
      />
      <RoutinesNotice code={first(query.error)} kind="error" tr={tr} />
      <RoutineForm
        action={createRoutineAction}
        mode="create"
        categories={routineCategories(locale)}
        maxTimes={context.maxTimes}
        defaultStartDate={context.today}
        defaultAlarmMode={context.defaultAlarmMode}
        candidates={context.candidates}
        canManageParticipants
        labels={routineFormLabels(tr, locale, context.maxTimes)}
        cancelHref="/app/routines"
      />
    </div>
  );
}
