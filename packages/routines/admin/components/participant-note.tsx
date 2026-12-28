import type { Translate } from "../shared";

/** Quiet note for participants who are not the routine creator. */
export function RoutineParticipantPickerUnavailable({ tr }: { tr: Translate }) {
  return (
    <p className="text-[11px] text-muted-foreground">
      {tr("Only the creator can manage participants.")}
    </p>
  );
}
