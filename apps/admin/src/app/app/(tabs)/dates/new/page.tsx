import { notFound } from "next/navigation";
import { createEventAction } from "@/app/app/dates/actions";
import { DatesEventForm } from "@/components/app/dates/event-form";
import { DatesHeader } from "@/components/app/dates/header";
import { loadDatesCreateContext } from "@/lib/app/dates";
import { initialEventDraft } from "@/lib/app/dates-form";
import { datesFormLabels } from "@/lib/app/dates-labels";
import {
  datesContextFields,
  datesListHref,
  explicitDatesContext,
  type DatesContextQuery,
} from "@/lib/app/dates-context";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and the form's settings per request. */
export const instant = false;

interface NewDatePageProps {
  searchParams?: Promise<DatesContextQuery>;
}

/** The new-event form: the three time shapes, reminders and people with access. */
export default async function NewDatePage({ searchParams }: NewDatePageProps = {}) {
  const user = await requireAppSession();
  const [locale, icon, modules, context, query] = await Promise.all([
    requestLocale(),
    loadModuleIcon("dates"),
    loadAppModules(),
    loadDatesCreateContext(user),
    searchParams ?? Promise.resolve({} as DatesContextQuery),
  ]);
  if (!context) notFound();

  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "dates")?.name ?? tr("Dates");
  const datesContext = explicitDatesContext(query);
  const listHref = datesListHref(datesContext);
  const initial = initialEventDraft(context.settings.tz, {
    defaultReminderUnit: context.settings.defaultReminderUnit,
  });

  return (
    <div className="app-page app-dates">
      <DatesHeader
        title={tr("New event")}
        backHref={listHref}
        backLabel={tr("Back")}
        icon={icon}
        fallbackName={title}
      />
      <DatesEventForm
        action={createEventAction}
        mode="create"
        initial={initial}
        tz={context.settings.tz}
        maxReminders={context.settings.maxReminders}
        candidates={context.candidates}
        canManageParticipants
        source={false}
        sourceInfo={null}
        labels={datesFormLabels(tr, context.settings.maxReminders, locale)}
        submitLabel={tr("Create event")}
        cancelHref={listHref}
        contextFields={datesContextFields(datesContext)}
      />
    </div>
  );
}
