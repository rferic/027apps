"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";
import {
  CategoryChip,
  CategoryChoices,
} from "@027apps/dates/admin/components/category-style";
import { ParticipantPicker } from "@027apps/dates/admin/components/participant-picker";
import type { ParticipantCandidate } from "@027apps/dates/service.js";
import type { DatesActionState } from "@/app/app/dates/actions";
import {
  datesFailureText,
  type DatesFormLabels,
} from "@/lib/app/dates-labels";
import {
  ActionDock,
  ActionDockActions,
  ActionDockStart,
} from "@/components/ui/action-dock";
import type { SourceInfo } from "@/lib/app/dates-display";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import {
  isAnnualKind,
  validateEventDraft,
  type EventDraft,
  type EventDraftError,
  type EventTimeShape,
  type ParticipantDraft,
  type ReminderDraft,
  type ReminderUnit,
} from "@/lib/app/dates-form";

const INITIAL_STATE: DatesActionState = { status: "idle" };

type UpdateDraft = <K extends keyof EventDraft>(key: K, value: EventDraft[K]) => void;

export interface DatesEventFormProps {
  action: (previous: DatesActionState, formData: FormData) => Promise<DatesActionState>;
  mode: "create" | "edit";
  eventId?: string;
  initial: EventDraft;
  tz: string;
  maxReminders: number;
  candidates: readonly ParticipantCandidate[];
  canManageParticipants: boolean;
  source: boolean;
  sourceInfo: SourceInfo | null;
  recurrence?: "none" | "yearly";
  labels: DatesFormLabels;
  submitLabel: string;
  cancelHref: string;
  /** Hidden fields that preserve the Dates list context through the action. */
  contextFields?: Record<string, string>;
}

type FormTextKey = {
  [K in keyof DatesFormLabels]: DatesFormLabels[K] extends string ? K : never;
}[keyof DatesFormLabels];

const DRAFT_ERROR_LABELS: Record<EventDraftError, FormTextKey> = {
  title_required: "errorTitle",
  title_too_long: "errorTitleLong",
  notes_too_long: "errorNotesLong",
  start_invalid: "errorStart",
  end_invalid: "errorEnd",
  end_before_start: "errorEndBeforeStart",
  kind_requires_all_day: "errorKindAllDay",
  reminder_too_many: "errorReminderMax",
  reminder_value: "errorReminderValue",
  reminder_unit: "errorReminderValue",
  reminder_duplicate: "errorReminderDuplicate",
};

function draftErrorText(error: EventDraftError, labels: DatesFormLabels): string {
  return labels[DRAFT_ERROR_LABELS[error]];
}

interface DraftFieldErrors {
  kind: string | null;
  title: string | null;
  notes: string | null;
  start: string | null;
  end: string | null;
  reminder: string | null;
}

const ERROR_FIELD: Record<EventDraftError, keyof DraftFieldErrors> = {
  title_required: "title",
  title_too_long: "title",
  notes_too_long: "notes",
  start_invalid: "start",
  end_invalid: "end",
  end_before_start: "end",
  kind_requires_all_day: "kind",
  reminder_too_many: "reminder",
  reminder_value: "reminder",
  reminder_unit: "reminder",
  reminder_duplicate: "reminder",
};

const NO_FIELD_ERRORS: DraftFieldErrors = {
  kind: null,
  title: null,
  notes: null,
  start: null,
  end: null,
  reminder: null,
};

function fieldErrorsFor(
  error: EventDraftError | null,
  labels: DatesFormLabels,
): DraftFieldErrors {
  if (!error) return NO_FIELD_ERRORS;
  return {
    ...NO_FIELD_ERRORS,
    [ERROR_FIELD[error]]: draftErrorText(error, labels),
  };
}

function categoryOption(kind: string, labels: DatesFormLabels) {
  if (kind === "source" || kind === "google") {
    return {
      label: kind === "source" ? labels.sourceLabel : labels.googleLabel,
      color: categoryStyleFor(kind).color,
      icon: categoryStyleFor(kind).icon,
    };
  }
  const found = labels.categories.find((category) => category.value === kind);
  if (found) return found;
  const style = categoryStyleFor(kind);
  return { label: kind, color: style.color, icon: style.icon };
}

const SHAPES: ReadonlyArray<{ value: EventTimeShape; label: FormTextKey }> = [
  { value: "all_day", label: "shapeAllDay" },
  { value: "timed", label: "shapeTimed" },
  { value: "range", label: "shapeRange" },
];

function SourcePanel({ info }: { info: SourceInfo }) {
  return (
    <section className="app-dates-source">
      <p className="app-dates-source-summary">{info.summary}</p>
      <p className="app-dates-source-title">{info.managedBy}</p>
      <p>{info.locked}</p>
      <p>{info.reference}</p>
      <Link href={info.href} className="app-dates-link">
        {info.openLabel}
      </Link>
    </section>
  );
}

function ShapeFieldset({
  shape,
  annual,
  labels,
  onSelect,
}: {
  shape: EventTimeShape;
  annual: boolean;
  labels: DatesFormLabels;
  onSelect: (shape: EventTimeShape) => void;
}) {
  return (
    <fieldset className="app-dates-shapes">
      <legend className="app-field-label">{labels.time}</legend>
      {SHAPES.map((option) => {
        const active = shape === option.value;
        const disabled = annual && option.value !== "all_day";
        return (
          <label
            key={option.value}
            className={`app-dates-shape${active ? " app-dates-shape--active" : ""}`}
          >
            <input
              type="radio"
              name="timeShape"
              value={option.value}
              checked={active}
              disabled={disabled}
              onChange={() => onSelect(option.value)}
            />
            {labels[option.label]}
          </label>
        );
      })}
    </fieldset>
  );
}

function DateInput({
  name,
  label,
  value,
  onChange,
  invalid = false,
  describedBy,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  return (
    <label className="app-field">
      <span className="app-field-label">{label}</span>
      <input
        name={name}
        className="app-input"
        type="date"
        value={value}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function TimeInput({
  name,
  label,
  value,
  onChange,
  invalid = false,
  describedBy,
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  describedBy?: string;
}) {
  return (
    <label className="app-field">
      <span className="app-field-label">{label}</span>
      <input
        name={name}
        className="app-input"
        type="time"
        value={value}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function FieldError({ id, message }: { id: string; message?: string | null }) {
  if (!message) return null;
  return (
    <p id={id} className="app-field-error text-[11px] font-medium text-destructive">
      {message}
    </p>
  );
}

function DockError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="app-form-error app-form-error--dock"
      data-form-error-dock="true"
    >
      {message}
    </p>
  );
}

function EventIdInput({ eventId }: { eventId?: string }) {
  return eventId ? <input type="hidden" name="event" value={eventId} /> : null;
}

function ContextInputs({ fields }: { fields?: Record<string, string> }) {
  if (!fields) return null;
  return (
    <>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
    </>
  );
}

function boolAttr(value: boolean): true | undefined {
  return value || undefined;
}

function describedBy(message: string | null | undefined, id: string): string | undefined {
  return message ? id : undefined;
}

function datesSubmitLabel(
  pending: boolean,
  submitLabel: string,
  labels: DatesFormLabels,
): string {
  if (pending) return labels.saving;
  return submitLabel;
}

function StartFields({ draft, labels, update, error }: {
  draft: EventDraft;
  labels: DatesFormLabels;
  update: UpdateDraft;
  error?: string | null;
}) {
  return (
    <>
      <div className="app-field-row">
        <DateInput
          name="startsDate"
          label={labels.startDate}
          value={draft.startsDate}
          onChange={(value) => update("startsDate", value)}
          invalid={Boolean(error)}
          describedBy={error ? "dates-start-error" : undefined}
        />
        <TimeInput
          name="startsTime"
          label={labels.startTime}
          value={draft.startsTime}
          onChange={(value) => update("startsTime", value)}
          invalid={Boolean(error)}
          describedBy={error ? "dates-start-error" : undefined}
        />
      </div>
      <FieldError id="dates-start-error" message={error} />
    </>
  );
}

function EndFields({ draft, labels, update, error }: {
  draft: EventDraft;
  labels: DatesFormLabels;
  update: UpdateDraft;
  error?: string | null;
}) {
  return (
    <>
      <div className="app-field-row">
        <DateInput
          name="endsDate"
          label={labels.endDate}
          value={draft.endsDate}
          onChange={(value) => update("endsDate", value)}
          invalid={Boolean(error)}
          describedBy={error ? "dates-end-error" : undefined}
        />
        <TimeInput
          name="endsTime"
          label={labels.endTime}
          value={draft.endsTime}
          onChange={(value) => update("endsTime", value)}
          invalid={Boolean(error)}
          describedBy={error ? "dates-end-error" : undefined}
        />
      </div>
      <FieldError id="dates-end-error" message={error} />
    </>
  );
}

function AllDayFields({ draft, labels, update, startError, endError }: {
  draft: EventDraft;
  labels: DatesFormLabels;
  update: UpdateDraft;
  startError?: string | null;
  endError?: string | null;
}) {
  return (
    <>
      <div className="app-field-row">
        <DateInput
          name="startsOn"
          label={labels.startsOn}
          value={draft.startsOn}
          onChange={(value) => update("startsOn", value)}
          invalid={Boolean(startError)}
          describedBy={startError ? "dates-start-error" : undefined}
        />
        <DateInput
          name="endsOn"
          label={labels.endsOnOptional}
          value={draft.endsOn}
          onChange={(value) => update("endsOn", value)}
          invalid={Boolean(endError)}
          describedBy={endError ? "dates-end-error" : undefined}
        />
      </div>
      <FieldError id="dates-start-error" message={startError} />
      <FieldError id="dates-end-error" message={endError} />
    </>
  );
}

function TimeFields({ draft, shape, labels, update, startError, endError }: {
  draft: EventDraft;
  shape: EventTimeShape;
  labels: DatesFormLabels;
  update: UpdateDraft;
  startError?: string | null;
  endError?: string | null;
}) {
  if (shape === "all_day") {
    return (
      <AllDayFields
        draft={draft}
        labels={labels}
        update={update}
        startError={startError}
        endError={endError}
      />
    );
  }
  return (
    <>
      <StartFields draft={draft} labels={labels} update={update} error={startError} />
      {shape === "range" ? (
        <EndFields draft={draft} labels={labels} update={update} error={endError} />
      ) : null}
    </>
  );
}

function ReminderFields({
  reminders,
  maxReminders,
  labels,
  onUpdate,
  onAdd,
  onRemove,
  errorId,
  invalid = false,
}: {
  reminders: readonly ReminderDraft[];
  maxReminders: number;
  labels: DatesFormLabels;
  onUpdate: (index: number, patch: Partial<ReminderDraft>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  errorId?: string;
  invalid?: boolean;
}) {
  return (
    <fieldset className="app-dates-reminders">
      <legend className="app-field-label">{labels.reminders}</legend>
      {reminders.map((reminder, index) => (
        <div key={index} className="app-dates-reminder-row">
          <label className="app-field app-dates-reminder-value">
            <span className="app-field-label">
              {labels.reminderN.replace("{n}", String(index + 1))}
            </span>
            <input
              name="reminder_value"
              className="app-input"
              type="number"
              min={1}
              max={365}
              step={1}
              value={reminder.value}
              aria-invalid={invalid || undefined}
              aria-describedby={invalid ? errorId : undefined}
              onChange={(event) => onUpdate(index, { value: event.target.value })}
            />
          </label>
          <label className="app-field app-dates-reminder-unit">
            <span className="app-field-label">{labels.unit}</span>
            <select
              name="reminder_unit"
              className="app-input"
              value={reminder.unit}
              onChange={(event) =>
                onUpdate(index, { unit: event.target.value as ReminderUnit })
              }
            >
              <option value="days">
                {reminder.value === "1" ? labels.dayUnit : labels.days}
              </option>
              <option value="hours">
                {reminder.value === "1" ? labels.hourUnit : labels.hours}
              </option>
            </select>
          </label>
          <button
            type="button"
            className="app-dates-remove"
            onClick={() => onRemove(index)}
          >
            {labels.remove}
          </button>
        </div>
      ))}
      <p className="app-dates-hint">{labels.reminderHint}</p>
      <div className="app-dates-reminder-actions">
        {reminders.length < maxReminders ? (
          <button type="button" className="app-btn app-btn--ghost" onClick={onAdd}>
            {labels.addReminder}
          </button>
        ) : null}
        <p className="app-dates-hint">{labels.maxRemindersNote}</p>
      </div>
    </fieldset>
  );
}

function ReadonlyParticipants({
  participants,
  labels,
}: {
  participants: readonly ParticipantDraft[];
  labels: DatesFormLabels;
}) {
  const names = participants.map((participant) => participant.displayName).join(", ");
  return (
    <>
      <p className="app-dates-participants-readonly">{names || labels.noParticipants}</p>
      <p className="app-dates-hint">{labels.onlyCreatorParticipants}</p>
    </>
  );
}

function ParticipantFields({
  canManage,
  candidates,
  initialParticipants,
  labels,
}: {
  canManage: boolean;
  candidates: readonly ParticipantCandidate[];
  initialParticipants: readonly ParticipantDraft[];
  labels: DatesFormLabels;
}) {
  if (!canManage) {
    return (
      <fieldset className="app-dates-participants">
        <legend className="app-field-label">{labels.participants}</legend>
        <ReadonlyParticipants participants={initialParticipants} labels={labels} />
      </fieldset>
    );
  }
  return (
    <ParticipantPicker
      candidates={candidates}
      initialParticipants={initialParticipants}
      labels={labels}
    />
  );
}

function KindField({
  source,
  kind,
  labels,
  onKind,
  error,
}: {
  source: boolean;
  kind: string;
  labels: DatesFormLabels;
  onKind: (kind: string) => void;
  error?: string | null;
}) {
  if (source || kind === "google") {
    const option = categoryOption(kind, labels);
    return (
      <p className="app-dates-kind">
        <span className="app-field-label">{labels.type}</span>{" "}
        <CategoryChip label={option.label} color={option.color} icon={option.icon} />
      </p>
    );
  }
  return (
    <>
      <CategoryChoices
        name="kind"
        legend={labels.type}
        groups={labels.groups}
        categories={labels.categories}
        value={kind}
        onChange={onKind}
        searchLabel={labels.searchCategories}
        noResultsLabel={labels.noResults}
      />
      <FieldError id="dates-kind-error" message={error} />
    </>
  );
}

/**
 * The Dates create/edit form. The server owns the use case and the final
 * validation; this component offers the three time shapes (only all-day for
 * annual events), the reminder editor capped at the module's maximum, the
 * participant selector fed by the candidates with access, and validates the
 * same temporal and reminder rules before submitting. A `source` projection
 * shows its date locked and only edits title, notes, reminders and (for the
 * creator) participants.
 */
export function DatesEventForm({
  action,
  eventId,
  initial,
  tz,
  maxReminders,
  candidates,
  canManageParticipants,
  source,
  sourceInfo,
  recurrence = "none",
  labels,
  submitLabel,
  cancelHref,
  contextFields,
}: DatesEventFormProps) {
  const [state, formAction, pending] = useActionState(action, INITIAL_STATE);
  const [baseline] = useState<EventDraft>(initial);
  const [draft, setDraft] = useState<EventDraft>(initial);
  const [localError, setLocalError] = useState<EventDraftError | null>(null);
  const submitting = useRef(false);

  const annual = isAnnualKind(draft.kind) || recurrence === "yearly";
  const shape: EventTimeShape = annual ? "all_day" : draft.shape;
  const reminderUnit: ReminderUnit = draft.reminders[0]?.unit ?? "days";
  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const confirmLeave = useUnsavedChanges(dirty && !pending, labels.unsavedChanges);

  useEffect(() => {
    if (!pending) submitting.current = false;
  }, [pending, state]);

  function update<K extends keyof EventDraft>(key: K, value: EventDraft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
  }

  function selectKind(kind: string) {
    setDraft((current) => ({
      ...current,
      kind,
      shape: isAnnualKind(kind) ? "all_day" : current.shape,
    }));
  }

  function updateReminder(index: number, patch: Partial<ReminderDraft>) {
    setDraft((current) => ({
      ...current,
      reminders: current.reminders.map((reminder, row) =>
        row === index ? { ...reminder, ...patch } : reminder,
      ),
    }));
  }

  function addReminder() {
    if (draft.reminders.length >= maxReminders) return;
    setDraft((current) => ({
      ...current,
      reminders: [...current.reminders, { value: "", unit: reminderUnit }],
    }));
  }

  function removeReminder(index: number) {
    setDraft((current) => ({
      ...current,
      reminders: current.reminders.filter((_, row) => row !== index),
    }));
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (pending || submitting.current) {
      event.preventDefault();
      return;
    }
    const error = validateEventDraft(
      { ...draft, shape },
      { tz, kind: draft.kind, recurrence, source, maxReminders },
    );
    if (error) {
      event.preventDefault();
      submitting.current = false;
      setLocalError(error);
      return;
    }
    submitting.current = true;
    setLocalError(null);
  }

  const failure = datesFailureText(state.failure, labels);
  const fieldErrors = fieldErrorsFor(localError, labels);
  const titleError = fieldErrors.title;
  const notesError = fieldErrors.notes;
  const kindError = fieldErrors.kind;
  const startError = fieldErrors.start;
  const endError = fieldErrors.end;
  const reminderError = fieldErrors.reminder;
  const summaryError = localError ? draftErrorText(localError, labels) : failure;

  return (
    <form action={formAction} onSubmit={handleSubmit} className="app-dates-form">
      <EventIdInput eventId={eventId} />
      <ContextInputs fields={contextFields} />

      <KindField
        source={source}
        kind={draft.kind}
        labels={labels}
        onKind={selectKind}
        error={kindError}
      />

      <label className="app-field">
        <span className="app-field-label">{labels.title}</span>
        <input
          name="title"
          className="app-input"
          type="text"
          required
          maxLength={120}
          autoComplete="off"
          value={draft.title}
          aria-invalid={boolAttr(Boolean(titleError))}
          aria-describedby={describedBy(titleError, "dates-title-error")}
          onChange={(event) => update("title", event.target.value)}
        />
        <FieldError id="dates-title-error" message={titleError} />
      </label>

      {sourceInfo ? (
        <SourcePanel info={sourceInfo} />
      ) : (
        <section className="app-dates-time">
          <ShapeFieldset
            shape={shape}
            annual={annual}
            labels={labels}
            onSelect={(next) => update("shape", next)}
          />
          <TimeFields
            draft={draft}
            shape={shape}
            labels={labels}
            update={update}
            startError={startError}
            endError={endError}
          />
        </section>
      )}

      <label className="app-field">
        <span className="app-field-label">{labels.notes}</span>
        <textarea
          name="notes"
          className="app-input app-todo-textarea"
          rows={3}
          maxLength={2000}
          value={draft.notes}
          aria-invalid={boolAttr(Boolean(notesError))}
          aria-describedby={describedBy(notesError, "dates-notes-error")}
          onChange={(event) => update("notes", event.target.value)}
        />
        <FieldError id="dates-notes-error" message={notesError} />
      </label>

      <ReminderFields
        reminders={draft.reminders}
        maxReminders={maxReminders}
        labels={labels}
        onUpdate={updateReminder}
        onAdd={addReminder}
        onRemove={removeReminder}
        errorId="dates-reminder-error"
        invalid={Boolean(reminderError)}
      />
      <FieldError id="dates-reminder-error" message={reminderError} />

      <ParticipantFields
        canManage={canManageParticipants}
        candidates={candidates}
        initialParticipants={initial.participants}
        labels={labels}
      />

      <DockError message={summaryError} />

      <ActionDock>
        <ActionDockStart>
          <Link
            className="app-btn app-btn--text"
            href={cancelHref}
            aria-disabled={pending || undefined}
            onClick={(event) => {
              if (pending || !confirmLeave()) event.preventDefault();
            }}
          >
            {labels.cancel}
          </Link>
        </ActionDockStart>
        <ActionDockActions>
          <button
            type="submit"
            className="app-btn app-btn--primary"
            disabled={pending}
            aria-busy={boolAttr(pending)}
          >
            {datesSubmitLabel(pending, submitLabel, labels)}
          </button>
        </ActionDockActions>
      </ActionDock>
    </form>
  );
}
