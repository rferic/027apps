import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import EventsOverviewPage from "@027apps/dates/admin/overview/page";
import {
  createEventAction,
  deleteEventAction,
  leaveEventAction,
  updateEventAction,
} from "@/lib/dates-actions";

/** Wires the dates calendar/detail/form page to the panel's server actions. */
export default async function EventsOverviewPanelPage({
  context,
}: {
  context: ModulePageContext;
}) {
  return (
    <EventsOverviewPage
      context={context}
      actions={{
        create: createEventAction,
        update: updateEventAction,
        remove: deleteEventAction,
        leave: leaveEventAction,
      }}
    />
  );
}
