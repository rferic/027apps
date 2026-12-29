import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import RoutinesTodayPage from "@027apps/routines/admin/today/page";
import RoutinesAllPage from "@027apps/routines/admin/all/page";
import {
  correctOccurrenceAction,
  createRoutineAction,
  deleteRoutineAction,
  dismissOccurrenceAction,
  leaveRoutineAction,
  pauseRoutineAction,
  resolveOccurrenceAction,
  resumeRoutineAction,
  snoozeOccurrenceAction,
  updateRoutineAction,
} from "@/lib/routines-actions";

const actions = {
  create: createRoutineAction,
  update: updateRoutineAction,
  remove: deleteRoutineAction,
  leave: leaveRoutineAction,
  pause: pauseRoutineAction,
  resume: resumeRoutineAction,
  resolve: resolveOccurrenceAction,
  correct: correctOccurrenceAction,
  snooze: snoozeOccurrenceAction,
  dismiss: dismissOccurrenceAction,
};

/** Wires the Routines Today page to the panel's server actions. */
export default async function RoutinesTodayPanelPage({
  context,
}: {
  context: ModulePageContext;
}) {
  return <RoutinesTodayPage context={context} actions={actions} />;
}

/** Wires the Routines All page to the panel's server actions. */
export function RoutinesAllPanelPage({ context }: { context: ModulePageContext }) {
  return <RoutinesAllPage context={context} actions={actions} />;
}
