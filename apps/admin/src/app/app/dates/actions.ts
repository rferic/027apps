"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { EventsDomainError } from "@027apps/dates/domain/errors.js";
import {
  parseCreateEventForm,
  parseUpdateEventForm,
  readEventsFormSettings,
  type EventFormValues,
  type EventParticipantFormInput,
  type EventReminderFormRow,
} from "@027apps/dates/panel.js";
import {
  createEventCase,
  deleteEventCase,
  getEventCase,
  leaveEventCase,
  updateEventCase,
} from "@/lib/dates-cases";
import { datesEventsContext, hasDatesAccess } from "@/lib/app/dates";
import type { DatesActionFailure } from "@/lib/app/dates-labels";
import { requireAppSession } from "@/lib/app/session";
import { appWriteBlock } from "@/lib/app/write-guard";
import {
  datesContextFromFormData,
  datesEventHref,
  datesListHref,
} from "@/lib/app/dates-context";

/**
 * Server actions for the Dates screen of `/app`.
 *
 * They are public POST endpoints, so each one resolves the cookie session,
 * applies the same maintenance and write budget as the API door, checks the
 * module grant and re-validates every field with the shared panel parser and
 * the module's use cases (the same ones `/api/v1/dates` uses). Any audience
 * edits, deletes and leaves; the creator's leave is refused by the domain with
 * `owner_cannot_leave`; a `source` projection keeps its date at its origin.
 */

export interface DatesActionState {
  status: "idle" | "success" | "error";
  failure?: DatesActionFailure;
}

export type { DatesActionFailure };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function text(formData: FormData, key: string): string | undefined {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

function failureOf(error: unknown): DatesActionFailure {
  if (error instanceof EventsDomainError) {
    switch (error.code) {
      case "validation_failed":
        return "validation_failed";
      case "not_found":
        return "not_found";
      case "forbidden":
        return "forbidden";
      case "source_managed":
        return "source_managed";
      case "owner_cannot_leave":
        return "owner_cannot_leave";
    }
  }
  return "failed";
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

function filled(value: unknown): boolean {
  return typeof value === "string" && value.trim() !== "";
}

const OTHER_SHAPE_FIELDS: Readonly<Record<string, ReadonlyArray<keyof EventFormValues>>> = {
  all_day: ["startsDate", "startsTime", "endsDate", "endsTime"],
  timed: ["startsOn", "endsOn", "endsDate", "endsTime"],
  range: ["startsOn", "endsOn"],
};

/**
 * Rejects a crafted request that mixes a time shape with fields of another
 * one. The form never mounts them together; the API's edge rejects the same
 * mix with `validation_failed`, so a public action must too.
 */
function mixedTimeShape(values: EventFormValues): boolean {
  const shape = values.timeShape;
  const fields = shape ? OTHER_SHAPE_FIELDS[shape] : undefined;
  if (!fields) return false;
  return fields.some((field) => filled(values[field]));
}

async function authorizeWrite(): Promise<
  | { ok: true; user: Awaited<ReturnType<typeof requireAppSession>> }
  | { ok: false; state: DatesActionState }
> {
  const user = await requireAppSession();
  const blocked = await appWriteBlock(user.id);
  if (blocked) return { ok: false, state: { status: "error", failure: blocked } };
  if (!(await hasDatesAccess(user))) {
    return { ok: false, state: { status: "error", failure: "forbidden" } };
  }
  return { ok: true, user };
}

/** Creates an event owned by the signed-in caller, then opens its detail. */
export async function createEventAction(
  _previous: DatesActionState,
  formData: FormData,
): Promise<DatesActionState> {
  const gate = await authorizeWrite();
  if (!gate.ok) return gate.state;
  const { user } = gate;

  const values = formValues(formData, { includeKind: true, includeParticipants: true });
  if (mixedTimeShape(values)) return { status: "error", failure: "validation_failed" };

  const { events, db } = await datesEventsContext();
  let created: { event: { id: string } };
  try {
    const settings = await readEventsFormSettings(db);
    const body = parseCreateEventForm(values, {
      tz: settings.tz,
      maxReminders: settings.maxReminders,
    });
    created = await createEventCase(
      { events },
      {
        userId: user.id,
        body,
        idempotencyKey: text(formData, "idempotency"),
      },
    );
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  redirect(datesEventHref(created.event.id, datesContextFromFormData(formData)));
}

/** Edits any audience's event; a source keeps its date and edits title/reminders. */
export async function updateEventAction(
  _previous: DatesActionState,
  formData: FormData,
): Promise<DatesActionState> {
  const gate = await authorizeWrite();
  if (!gate.ok) return gate.state;
  const { user } = gate;

  const eventId = text(formData, "event");
  if (!eventId || !UUID.test(eventId)) return { status: "error", failure: "failed" };
  const includeParticipants = text(formData, "participants_form") === "1";
  const values = formValues(formData, { includeKind: true, includeParticipants });
  const { events, db } = await datesEventsContext();

  try {
    const current = await getEventCase({ events }, user.id, eventId);
    if (current.event.kind !== "source" && mixedTimeShape(values)) {
      return { status: "error", failure: "validation_failed" };
    }
    const settings = await readEventsFormSettings(db);
    const body = parseUpdateEventForm(values, {
      tz: current.event.tz,
      maxReminders: settings.maxReminders,
      source: current.event.kind === "source",
      kind: current.event.kind,
      recurrence: current.event.recurrence,
    });
    await updateEventCase({ events }, { userId: user.id, eventId, body });
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  redirect(datesEventHref(eventId, datesContextFromFormData(formData)));
}

/** Archives a local event or dismisses a source projection, then returns to Dates. */
export async function deleteEventAction(
  _previous: DatesActionState,
  formData: FormData,
): Promise<DatesActionState> {
  const gate = await authorizeWrite();
  if (!gate.ok) return gate.state;
  const { user } = gate;

  const eventId = text(formData, "event");
  if (!eventId || !UUID.test(eventId)) return { status: "error", failure: "failed" };
  const { events } = await datesEventsContext();
  try {
    await deleteEventCase({ events }, { userId: user.id, eventId });
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  redirect(datesListHref(datesContextFromFormData(formData)));
}

/** A participant leaves the event; the domain refuses the creator's leave. */
export async function leaveEventAction(
  _previous: DatesActionState,
  formData: FormData,
): Promise<DatesActionState> {
  const gate = await authorizeWrite();
  if (!gate.ok) return gate.state;
  const { user } = gate;

  const eventId = text(formData, "event");
  if (!eventId || !UUID.test(eventId)) return { status: "error", failure: "failed" };
  const { events } = await datesEventsContext();
  try {
    await leaveEventCase({ events }, { userId: user.id, eventId });
  } catch (error) {
    return { status: "error", failure: failureOf(error) };
  }
  refresh();
  redirect(datesListHref(datesContextFromFormData(formData)));
}
