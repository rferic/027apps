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
import { updateRoutineAction } from "@/app/app/routines/actions";

export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface EditQuery {
  error?: string | string[];
}

function first(value: string | string[] | undefined): string | null {
  if (Array.isArray(value)) return value[0] ?? null;
  return value ?? null;
}

/** The edit form of one routine; participants are only editable by its creator. */
export default async function EditRoutinePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams?: Promise<EditQuery>;
}) {
  const user = await requireAppSession();
  const [{ id }, locale, icon, modules, query] = await Promise.all([
    params,
    requestLocale(),
    loadModuleIcon("routines"),
    loadAppModules(),
    searchParams ?? Promise.resolve({} as EditQuery),
  ]);
  if (!UUID.test(id)) notFound();
  const context = await loadRoutineFormContext(user, id);
  if (!context || !context.routine) notFound();
  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "routines")?.name ?? tr("Routines");
  const routine = context.routine;
  return (
    <div className="app-page">
      <RoutinesHeader
        title={tr("Edit routine")}
        backHref={`/app/routines/${routine.id}`}
        backLabel={tr("Back")}
        icon={icon}
        fallbackName={title}
      />
      <RoutinesNotice code={first(query.error)} kind="error" tr={tr} />
      <RoutineForm
        action={updateRoutineAction}
        mode="edit"
        routine={routine}
        categories={routineCategories(locale)}
        maxTimes={context.maxTimes}
        defaultStartDate={routine.startDate}
        defaultAlarmMode={routine.defaultAlarmMode}
        candidates={context.candidates}
        canManageParticipants={context.canManageParticipants}
        labels={routineFormLabels(tr, locale, context.maxTimes)}
        cancelHref={`/app/routines/${routine.id}`}
      />
    </div>
  );
}
