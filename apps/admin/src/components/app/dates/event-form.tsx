"use client";

import Link from "next/link";
import { useActionState, useState, type FormEvent } from "react";
import { categoryStyleFor } from "@027apps/dates/catalogue.js";
import {
  CategoryChip,
  CategoryChoices,
} from "@027apps/dates/admin/components/category-style";
import type { ParticipantCandidate } from "@027apps/dates/service.js";
import type { DatesActionState } from "@/app/app/dates/actions";
import {
  datesFailureText,
  type DatesFormLabels,
} from "@/lib/app/dates-labels";
import type { SourceInfo } from "@/lib/app/dates-display";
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
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="app-field">
      <span className="app-field-label">{label}</span>
      <input
        name={name}
        className="app-input"
        type="date"
        value={value}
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
}: {
  name: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="app-field">
      <span className="app-field-label">{label}</span>
      <input
        name={name}
        className="app-input"
        type="time"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

function StartFields({ draft, labels, update }: {
  draft: EventDraft;
  labels: DatesFormLabels;
  update: UpdateDraft;
}) {
  return (
    <div className="app-field-row">
      <DateInput
        name="startsDate"
        label={labels.startDate}
        value={draft.startsDate}
        onChange={(value) => update("startsDate", value)}
      />
      <TimeInput
        name="startsTime"
        label={labels.startTime}
        value={draft.startsTime}
        onChange={(value) => update("startsTime", value)}
      />
    </div>
  );
}

function EndFields({ draft, labels, update }: {
  draft: EventDraft;
  labels: DatesFormLabels;
  update: UpdateDraft;
}) {
  return (
    <div className="app-field-row">
      <DateInput
        name="endsDate"
        label={labels.endDate}
        value={draft.endsDate}
        onChange={(value) => update("endsDate", value)}
      />
      <TimeInput
        name="endsTime"
        label={labels.endTime}
        value={draft.endsTime}
        onChange={(value) => update("endsTime", value)}
      />
    </div>
  );
}

function AllDayFields({ draft, labels, update }: {
  draft: EventDraft;
  labels: DatesFormLabels;
  update: UpdateDraft;
}) {
  return (
    <div className="app-field-row">
      <DateInput
        name="startsOn"
        label={labels.startsOn}
        value={draft.startsOn}
        onChange={(value) => update("startsOn", value)}
      />
      <DateInput
        name="endsOn"
        label={labels.endsOnOptional}
        value={draft.endsOn}
        onChange={(value) => update("endsOn", value)}
      />
    </div>
  );
}

function TimeFields({ draft, shape, labels, update }: {
  draft: EventDraft;
  shape: EventTimeShape;
  labels: DatesFormLabels;
  update: UpdateDraft;
}) {
  if (shape === "all_day") {
    return <AllDayFields draft={draft} labels={labels} update={update} />;
  }
  return (
    <>
      <StartFields draft={draft} labels={labels} update={update} />
      {shape === "range" ? <EndFields draft={draft} labels={labels} update={update} /> : null}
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
}: {
  reminders: readonly ReminderDraft[];
  maxReminders: number;
  labels: DatesFormLabels;
  onUpdate: (index: number, patch: Partial<ReminderDraft>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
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
              <option value="days">{labels.days}</option>
              <option value="hours">{labels.hours}</option>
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
  selectedUserIds,
  freeText,
  initialParticipants,
  labels,
  onToggle,
  onFreeText,
}: {
  canManage: boolean;
  candidates: readonly ParticipantCandidate[];
  selectedUserIds: readonly string[];
  freeText: string;
  initialParticipants: readonly ParticipantDraft[];
  labels: DatesFormLabels;
  onToggle: (id: string, checked: boolean) => void;
  onFreeText: (value: string) => void;
}) {
  return (
    <fieldset className="app-dates-participants">
      <legend className="app-field-label">{labels.participants}</legend>
      {canManage ? (
        <>
          <input type="hidden" name="participants_form" value="1" />
          <p className="app-dates-hint">{labels.peopleWithAccess}</p>
          {candidates.length > 0 ? (
            <div className="app-dates-candidates">
              {candidates.map((candidate) => (
                <label key={candidate.id} className="app-dates-candidate">
                  <input
                    type="checkbox"
                    name="participant_user"
                    value={candidate.id}
                    checked={selectedUserIds.includes(candidate.id)}
                    onChange={(event) => onToggle(candidate.id, event.target.checked)}
                  />
                  {candidate.displayName}
                </label>
              ))}
            </div>
          ) : (
            <p className="app-dates-hint">{labels.noPeopleWithAccess}</p>
          )}
          <label className="app-field">
            <span className="app-field-label">{labels.freeTextParticipants}</span>
            <input
              name="participant_free"
              className="app-input"
              type="text"
              autoComplete="off"
              value={freeText}
              onChange={(event) => onFreeText(event.target.value)}
            />
          </label>
        </>
      ) : (
        <ReadonlyParticipants participants={initialParticipants} labels={labels} />
      )}
    </fieldset>
  );
}

function KindField({
  source,
  kind,
  labels,
  onKind,
}: {
  source: boolean;
  kind: string;
  labels: DatesFormLabels;
  onKind: (kind: string) => void;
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
    <CategoryChoices
      name="kind"
      legend={labels.type}
      groups={labels.groups}
      categories={labels.categories}
      value={kind}
      onChange={onKind}
    />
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
}: DatesEventFormProps) {
  const [state, formAction, pending] = useActionState(action, INITIAL_STATE);
  const [draft, setDraft] = useState<EventDraft>(initial);
  const [freeText, setFreeText] = useState(
    initial.participants
      .filter((participant) => participant.userId === null)
      .map((participant) => participant.displayName)
      .join(", "),
  );
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>(
    initial.participants
      .map((participant) => participant.userId)
      .filter((id): id is string => id !== null),
  );
  const [localError, setLocalError] = useState<EventDraftError | null>(null);

  const annual = isAnnualKind(draft.kind) || recurrence === "yearly";
  const shape: EventTimeShape = annual ? "all_day" : draft.shape;
  const reminderUnit: ReminderUnit = draft.reminders[0]?.unit ?? "days";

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

  function toggleCandidate(id: string, checked: boolean) {
    setSelectedUserIds((current) =>
      checked ? [...new Set([...current, id])] : current.filter((value) => value !== id),
    );
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    const error = validateEventDraft(
      { ...draft, shape },
      { tz, kind: draft.kind, recurrence, source, maxReminders },
    );
    if (error) {
      event.preventDefault();
      setLocalError(error);
      return;
    }
    setLocalError(null);
  }

  const failure = datesFailureText(state.failure, labels);

  return (
    <form action={formAction} onSubmit={handleSubmit} className="app-dates-form">
      {eventId ? <input type="hidden" name="event" value={eventId} /> : null}

      <KindField source={source} kind={draft.kind} labels={labels} onKind={selectKind} />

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
          onChange={(event) => update("title", event.target.value)}
        />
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
          <TimeFields draft={draft} shape={shape} labels={labels} update={update} />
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
          onChange={(event) => update("notes", event.target.value)}
        />
      </label>

      <ReminderFields
        reminders={draft.reminders}
        maxReminders={maxReminders}
        labels={labels}
        onUpdate={updateReminder}
        onAdd={addReminder}
        onRemove={removeReminder}
      />

      <ParticipantFields
        canManage={canManageParticipants}
        candidates={candidates}
        selectedUserIds={selectedUserIds}
        freeText={freeText}
        initialParticipants={initial.participants}
        labels={labels}
        onToggle={toggleCandidate}
        onFreeText={setFreeText}
      />

      {localError ? (
        <p role="alert" className="app-form-error">
          {draftErrorText(localError, labels)}
        </p>
      ) : null}
      {failure ? (
        <p role="alert" className="app-form-error">
          {failure}
        </p>
      ) : null}

      <div className="app-form-actions">
        <Link className="app-btn app-btn--ghost" href={cancelHref}>
          {labels.cancel}
        </Link>
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {submitLabel}
        </button>
      </div>
    </form>
  );
}
