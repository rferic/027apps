/**
 * Changing an event's date or time shape: validate the new coherent shape in
 * the event's stored `tz`, recompute the start (derived 09:00 anchor for
 * all-day), and re-arm the reminders with the SAME specification.
 */

import { armReminders } from "./reminders";
import type { ArmRemindersPlan, EventReminderSpec, ReminderRow } from "./reminders";
import { resolveEventTime } from "./time";
import type {
  EventKind,
  EventRecurrence,
  EventTime,
  EventTimeInput,
  Instant,
} from "./time";

export interface RetimeEventContext {
  tz: string;
  kind?: EventKind;
  recurrence?: EventRecurrence;
  reminderSpec: readonly EventReminderSpec[];
}

export interface RetimeEventInput {
  event: RetimeEventContext;
  /** New time shape, complete and coherent for the form it describes. */
  next: EventTimeInput;
  existing: readonly ReminderRow[];
  now: Instant;
  maxReminders?: number;
}

export interface RetimeEventResult {
  time: EventTime;
  /** Same offsets as before: retiming never edits the reminder specification. */
  reminderSpec: EventReminderSpec[];
  plan: ArmRemindersPlan;
}

export function retimeEvent(input: RetimeEventInput): RetimeEventResult {
  const time = resolveEventTime({
    ...input.next,
    tz: input.event.tz,
    kind: input.event.kind,
    recurrence: input.event.recurrence,
  });
  const reminderSpec = input.event.reminderSpec.map(({ value, unit }) => ({ value, unit }));
  const plan = armReminders({
    existing: input.existing,
    spec: reminderSpec,
    occurrenceAt: time.startsAt,
    tz: input.event.tz,
    now: input.now,
    maxReminders: input.maxReminders,
  });
  return { time, reminderSpec, plan };
}
