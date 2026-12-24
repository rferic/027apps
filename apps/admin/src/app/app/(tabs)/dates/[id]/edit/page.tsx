import { notFound } from "next/navigation";
import { updateEventAction } from "@/app/app/dates/actions";
import { DatesEventForm } from "@/components/app/dates/event-form";
import { DatesHeader } from "@/components/app/dates/header";
import { loadDatesEditContext } from "@/lib/app/dates";
import { eventDraftFromEvent } from "@/lib/app/dates-form";
import { sourceInfoFor } from "@/lib/app/dates-display";
import { datesFormLabels } from "@/lib/app/dates-labels";
import {
  datesContextFields,
  datesEventHref,
  explicitDatesContext,
  type DatesContextQuery,
} from "@/lib/app/dates-context";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and one event per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface EditDatePageProps {
  params: Promise<{ id: string }>;
  searchParams?: Promise<DatesContextQuery>;
}

/**
 * The edit form of one event. A `source` projection keeps its date locked and
 * shows the origin reference and link; only title, notes, reminders and (for
 * the creator) participants are editable.
 */
export default async function EditDatePage({ params, searchParams }: EditDatePageProps) {
  const user = await requireAppSession();
  const [{ id }, locale, icon, modules, query] = await Promise.all([
    params,
    requestLocale(),
    loadModuleIcon("dates"),
    loadAppModules(),
    searchParams ?? Promise.resolve({} as DatesContextQuery),
  ]);
  if (!UUID.test(id)) notFound();

  const context = await loadDatesEditContext(user, id);
  if (!context?.event) notFound();
  const event = context.event;

  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "dates")?.name ?? tr("Dates");
  const datesContext = explicitDatesContext(query);
  const detailHref = datesEventHref(event.id, datesContext);
  const initial = eventDraftFromEvent(event, {
    defaultReminderUnit: context.settings.defaultReminderUnit,
  });
  const sourceInfo = sourceInfoFor(event, locale, tr);

  return (
    <div className="app-page app-dates">
      <DatesHeader
        title={tr("Edit event")}
        backHref={detailHref}
        backLabel={tr("Back")}
        icon={icon}
        fallbackName={title}
      />
      <DatesEventForm
        action={updateEventAction}
        mode="edit"
        eventId={event.id}
        initial={initial}
        tz={event.tz}
        maxReminders={context.settings.maxReminders}
        candidates={context.candidates}
        canManageParticipants={context.isCreator}
        source={event.kind === "source"}
        sourceInfo={sourceInfo}
        recurrence={event.recurrence}
        labels={datesFormLabels(tr, context.settings.maxReminders, locale)}
        submitLabel={tr("Save event")}
        cancelHref={detailHref}
        contextFields={datesContextFields(datesContext)}
      />
    </div>
  );
}
