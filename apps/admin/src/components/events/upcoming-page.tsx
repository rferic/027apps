import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import EventsUpcomingPage from "@027apps/events/admin/upcoming/page";
import {
  createEventAction,
  deleteEventAction,
  leaveEventAction,
  updateEventAction,
} from "@/lib/events-actions";

/** Wires the events upcoming list page to the panel's server actions. */
export default async function EventsUpcomingPanelPage({
  context,
}: {
  context: ModulePageContext;
}) {
  return (
    <EventsUpcomingPage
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
