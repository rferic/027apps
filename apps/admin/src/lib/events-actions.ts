"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { EventsDeps, EventView } from "@027apps/events/service.js";
import { EventsDomainError } from "@027apps/events/domain/errors.js";
import {
  parseCreateEventForm,
  parseUpdateEventForm,
  readEventsFormSettings,
  type EventFormValues,
  type EventParticipantFormInput,
  type EventReminderFormRow,
} from "@027apps/events/panel.js";
import { getInfra, runInTransaction } from "@/lib/api/door";
import {
  createEventCase,
  deleteEventCase,
  getEventCase,
  leaveEventCase,
  updateEventCase,
} from "@/lib/events-cases";
import { requirePanel } from "@/lib/panel-guard";

/**
 * The panel's write actions for the events module (spec §12.1).
 *
 * Each action repeats the panel session gate — a server action is a public
 * endpoint — and reuses the same use cases as the REST API (`events-cases`):
 * the same zod edge, the same temporal validation and the same audience rules
 * (any audience edits, deletes and leaves; the creator gets
 * `owner_cannot_leave`; a source rejects any date field with `source_managed`).
 * A refusal becomes a code in the URL, never a stack trace.
 */
const EVENTS = "/panel/events";
const UPCOMING = "/panel/events/upcoming";

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function errorCode(error: unknown): string {
  return error instanceof EventsDomainError ? error.code : "failed";
}

function reminderRows(formData: FormData): EventReminderFormRow[] {
  const values = formData.getAll("reminder_value");
  const units = formData.getAll("reminder_unit");
  return values.map((value, index) => ({
    value: typeof value === "string" ? value : undefined,
    unit: typeof units[index] === "string" ? (units[index] as string) : undefined,
  }));
}

function participantInputs(formData: FormData): EventParticipantFormInput[] {
  const users = formData
    .getAll("participant_user")
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter((value) => value !== "")
    .map((user_id) => ({ user_id }));
  const free = text(formData, "participant_free") ?? "";
  const names = free
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "")
    .map((display_name) => ({ display_name }));
  return [...users, ...names];
}

function formValues(
  formData: FormData,
  options: { includeKind: boolean; includeParticipants: boolean },
): EventFormValues {
  const values: EventFormValues = {};
  const assign = <K extends keyof EventFormValues>(key: K, value: EventFormValues[K]) => {
    if (value !== undefined) values[key] = value;
  };
  assign("title", text(formData, "title"));
  if (options.includeKind) assign("kind", text(formData, "kind"));
  assign("timeShape", text(formData, "timeShape"));
  assign("startsOn", text(formData, "startsOn"));
  assign("endsOn", text(formData, "endsOn"));
  assign("startsDate", text(formData, "startsDate"));
  assign("startsTime", text(formData, "startsTime"));
  assign("endsDate", text(formData, "endsDate"));
  assign("endsTime", text(formData, "endsTime"));
  assign("notes", text(formData, "notes"));
  values.reminders = reminderRows(formData);
  if (options.includeParticipants) values.participants = participantInputs(formData);
  return values;
}

async function eventsDeps(): Promise<EventsDeps> {
  const { settingsDeps } = await getInfra();
  return { db: settingsDeps.db, withTransaction: runInTransaction };
}

/** Creates an event owned by the signed-in caller and opens its detail page. */
export async function createEventAction(formData: FormData): Promise<void> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${EVENTS}?error=forbidden`);
  const deps = await eventsDeps();

  let body;
  try {
    const settings = await readEventsFormSettings(deps.db);
    body = parseCreateEventForm(
      formValues(formData, { includeKind: true, includeParticipants: true }),
      { tz: settings.tz, maxReminders: settings.maxReminders },
    );
  } catch (error) {
    redirect(`${EVENTS}?new=1&error=${errorCode(error)}`);
  }

  let created: { event: EventView };
  try {
    created = await createEventCase({ events: deps }, { userId: gate.user.id, body });
  } catch (error) {
    redirect(`${EVENTS}?new=1&error=${errorCode(error)}`);
  }
  revalidatePath(EVENTS);
  revalidatePath(UPCOMING);
  redirect(`${EVENTS}?event=${encodeURIComponent(created.event.id)}&ok=created`);
}

/** Edits any audience's event; a source keeps its date and accepts title/reminders/notes. */
export async function updateEventAction(formData: FormData): Promise<void> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${EVENTS}?error=forbidden`);
  const eventId = text(formData, "event");
  if (!eventId) redirect(`${EVENTS}?error=validation_failed`);
  const deps = await eventsDeps();

  let event: EventView;
  try {
    const result = await getEventCase({ events: deps }, gate.user.id, eventId);
    event = result.event;
  } catch (error) {
    redirect(`${EVENTS}?error=${errorCode(error)}`);
  }

  let body;
  try {
    const settings = await readEventsFormSettings(deps.db);
    body = parseUpdateEventForm(
      formValues(formData, {
        includeKind: false,
        includeParticipants: text(formData, "participants_form") === "1",
      }),
      {
        tz: event.tz,
        maxReminders: settings.maxReminders,
        source: event.kind === "source",
        kind: event.kind,
        recurrence: event.recurrence,
      },
    );
  } catch (error) {
    redirect(`${EVENTS}?edit=${encodeURIComponent(eventId)}&error=${errorCode(error)}`);
  }

  try {
    await updateEventCase({ events: deps }, { userId: gate.user.id, eventId, body });
  } catch (error) {
    redirect(`${EVENTS}?edit=${encodeURIComponent(eventId)}&error=${errorCode(error)}`);
  }
  revalidatePath(EVENTS);
  revalidatePath(UPCOMING);
  redirect(`${EVENTS}?event=${encodeURIComponent(eventId)}&ok=updated`);
}

/** Archives a local event or dismisses a source projection for any audience. */
export async function deleteEventAction(formData: FormData): Promise<void> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${EVENTS}?error=forbidden`);
  const eventId = text(formData, "event");
  if (!eventId) redirect(`${EVENTS}?error=validation_failed`);
  const returnTo = text(formData, "returnTo") === "upcoming" ? UPCOMING : EVENTS;
  const deps = await eventsDeps();

  try {
    await deleteEventCase({ events: deps }, { userId: gate.user.id, eventId });
  } catch (error) {
    redirect(`${returnTo}?error=${errorCode(error)}`);
  }
  revalidatePath(EVENTS);
  revalidatePath(UPCOMING);
  redirect(`${returnTo}?ok=deleted`);
}

/** A participant leaves the event; the creator is refused with `owner_cannot_leave`. */
export async function leaveEventAction(formData: FormData): Promise<void> {
  const gate = await requirePanel("admin");
  if ("denied" in gate) redirect(`${EVENTS}?error=forbidden`);
  const eventId = text(formData, "event");
  if (!eventId) redirect(`${EVENTS}?error=validation_failed`);
  const deps = await eventsDeps();

  try {
    await leaveEventCase({ events: deps }, { userId: gate.user.id, eventId });
  } catch (error) {
    redirect(`${EVENTS}?event=${encodeURIComponent(eventId)}&error=${errorCode(error)}`);
  }
  revalidatePath(EVENTS);
  revalidatePath(UPCOMING);
  redirect(`${EVENTS}?ok=left`);
}
