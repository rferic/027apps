"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { saveTaskAction, type TaskState } from "@/app/app/todo/actions";
import {
  EmojiPalette,
  type EmojiLabels,
} from "@/components/app/owe-no/emoji-palette";
import type { TodoRecurrence } from "@027apps/todo/domain/types.js";
import {
  ActionDock,
  ActionDockActions,
  ActionDockStart,
  DialogActions,
} from "@/components/ui/action-dock";

const INITIAL_STATE: TaskState = { status: "idle" };

/** The copy the task form needs, already translated by the server page. */
export interface TaskFormLabels {
  title: string;
  notes: string;
  list: string;
  holder: string;
  free: string;
  mine: string;
  power: string;
  keepHolder: string;
  recurrence: string;
  oneOff: string;
  daily: string;
  weekly: string;
  monthly: string;
  yearly: string;
  repeatUntil: string;
  planned: string;
  due: string;
  time: string;
  save: string;
  cancel: string;
  failed: string;
  conflict: string;
  seasonClosed: string;
}

export interface TaskFormMember {
  id: string;
  displayName: string;
}

export interface TaskFormGroup {
  id: string;
  name: string;
  powerEnabled: boolean;
  members: readonly TaskFormMember[];
}

export interface TaskFormInitial {
  title: string;
  notes: string;
  power: number | null;
  assigneeId: string | null;
  keepAssignee: boolean;
  recurrence: TodoRecurrence;
  repeatUntil: string;
  plannedOn: string;
  plannedTime: string;
  dueOn: string;
  dueTime: string;
}

function failureText(state: TaskState, labels: TaskFormLabels): string {
  if (state.failure === "conflict") return labels.conflict;
  if (state.failure === "season_closed") return labels.seasonClosed;
  return labels.failed;
}

/** The list the task lives in, or its id carried by the editing form. */
function ListField({
  groups,
  groupId,
  selectedGroupId,
  onSelect,
  label,
}: {
  groups?: readonly TaskFormGroup[];
  groupId?: string;
  selectedGroupId: string;
  onSelect: (groupId: string) => void;
  label: string;
}) {
  if (groups === undefined) {
    return <input type="hidden" name="group" value={groupId ?? ""} />;
  }
  return (
    <label className="app-field">
      <span className="app-field-label">{label}</span>
      <select
        name="group"
        className="app-input"
        value={selectedGroupId}
        onChange={(event) => onSelect(event.target.value)}
      >
        {groups.map((group) => (
          <option key={group.id} value={group.id}>
            {group.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** The title and its emoji palette, a sibling of the input, never a child. */
function TitleField({
  value,
  onChange,
  label,
  emoji,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  emoji: EmojiLabels;
}) {
  const input = useRef<HTMLInputElement>(null);

  /** Inserts at the caret so a title keeps the words around the emoji. */
  function insertEmoji(character: string) {
    const field = input.current;
    if (field === null) {
      onChange(value + character);
      return;
    }
    const start = field.selectionStart ?? value.length;
    const end = field.selectionEnd ?? value.length;
    onChange(`${value.slice(0, start)}${character}${value.slice(end)}`);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + character.length, start + character.length);
    });
  }

  return (
    <div className="app-field">
      <label className="app-field-label" htmlFor="todo-task-title">
        {label}
      </label>
      <span className="app-title-row">
        <input
          ref={input}
          id="todo-task-title"
          name="title"
          className="app-input"
          type="text"
          required
          maxLength={120}
          autoComplete="off"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <EmojiPalette labels={emoji} onPick={insertEmoji} />
      </span>
    </div>
  );
}

/** Who starts with the task: free or one of the list's people. */
function HolderField({
  members,
  userId,
  value,
  onChange,
  labels,
}: {
  members: readonly TaskFormMember[];
  userId?: string;
  value: string | null;
  onChange: (value: string | null) => void;
  labels: TaskFormLabels;
}) {
  return (
    <div className="app-field">
      <span className="app-field-label">{labels.holder}</span>
      <input type="hidden" name="assignee" value={value ?? ""} />
      <div className="app-todo-pills">
        <button
          type="button"
          className="app-todo-pill"
          aria-pressed={value === null}
          onClick={() => onChange(null)}
        >
          {labels.free}
        </button>
        {members.map((member) => (
          <button
            key={member.id}
            type="button"
            className="app-todo-pill"
            aria-pressed={value === member.id}
            onClick={() => onChange(member.id)}
          >
            {member.id === userId ? labels.mine : member.displayName}
          </button>
        ))}
      </div>
    </div>
  );
}

/** The 1–5 power the list awards when the task is completed. */
function PowerField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number | null;
  onChange: (value: number | null) => void;
}) {
  return (
    <div className="app-field">
      <span className="app-field-label">{label}</span>
      <input type="hidden" name="power" value={value ?? ""} />
      <div className="app-todo-pills">
        {[1, 2, 3, 4, 5].map((power) => (
          <button
            key={power}
            type="button"
            className="app-todo-pill"
            aria-pressed={value === power}
            onClick={() => onChange(value === power ? null : power)}
          >
            {power} ⚡
          </button>
        ))}
      </div>
    </div>
  );
}

function RecurrenceField({
  value,
  onChange,
  labels,
}: {
  value: TodoRecurrence;
  onChange: (value: TodoRecurrence) => void;
  labels: TaskFormLabels;
}) {
  return (
    <label className="app-field">
      <span className="app-field-label">{labels.recurrence}</span>
      <select
        name="recurrence"
        className="app-input"
        value={value}
        onChange={(event) => onChange(event.target.value as TodoRecurrence)}
      >
        <option value="none">{labels.oneOff}</option>
        <option value="daily">{labels.daily}</option>
        <option value="weekly">{labels.weekly}</option>
        <option value="monthly">{labels.monthly}</option>
        <option value="yearly">{labels.yearly}</option>
      </select>
    </label>
  );
}

/** A periodic task: the end date and, on a create, keeping the same holder. */
function PeriodicFields({
  create,
  keepAssignee,
  onKeepAssignee,
  repeatUntil,
  labels,
}: {
  create: boolean;
  keepAssignee: boolean;
  onKeepAssignee: (value: boolean) => void;
  repeatUntil: string;
  labels: TaskFormLabels;
}) {
  return (
    <>
      {create ? (
        <label className="app-todo-switchline">
          <span className="app-todo-switch-label">{labels.keepHolder}</span>
          <input
            type="checkbox"
            name="keep_assignee"
            checked={keepAssignee}
            onChange={(event) => onKeepAssignee(event.target.checked)}
          />
          <span className="app-todo-switch" aria-hidden="true" />
        </label>
      ) : null}
      <label className="app-field">
        <span className="app-field-label">{labels.repeatUntil}</span>
        <input name="repeat_until" className="app-input" type="date" defaultValue={repeatUntil} />
      </label>
    </>
  );
}

/** A one-off task: the planned and due days, each with its optional time. */
function OneOffFields({
  initial,
  labels,
}: {
  initial: TaskFormInitial;
  labels: TaskFormLabels;
}) {
  return (
    <>
      <div className="app-field-row">
        <label className="app-field">
          <span className="app-field-label">{labels.planned}</span>
          <input
            name="planned_on"
            className="app-input"
            type="date"
            defaultValue={initial.plannedOn}
          />
        </label>
        <label className="app-field">
          <span className="app-field-label">{labels.time}</span>
          <input
            name="planned_time"
            className="app-input"
            type="time"
            defaultValue={initial.plannedTime}
          />
        </label>
      </div>
      <div className="app-field-row">
        <label className="app-field">
          <span className="app-field-label">{labels.due}</span>
          <input name="due_on" className="app-input" type="date" defaultValue={initial.dueOn} />
        </label>
        <label className="app-field">
          <span className="app-field-label">{labels.time}</span>
          <input
            name="due_time"
            className="app-input"
            type="time"
            defaultValue={initial.dueTime}
          />
        </label>
      </div>
    </>
  );
}

/**
 * The fields between the list and the buttons. Kept apart so the create/edit
 * differences live in one place and the form itself stays readable.
 */
function FormBody({
  creating,
  canPower,
  members,
  showHolder,
  periodic,
  groups,
  groupId,
  selectedGroupId,
  onSelect,
  userId,
  initial,
  labels,
  emoji,
  title,
  onTitle,
  recurrence,
  onRecurrence,
  selectedPower,
  onPower,
  assignee,
  onAssignee,
  keepAssignee,
  onKeepAssignee,
}: {
  creating: boolean;
  canPower: boolean;
  members: readonly TaskFormMember[];
  showHolder: boolean;
  periodic: boolean;
  groups?: readonly TaskFormGroup[];
  groupId?: string;
  selectedGroupId: string;
  onSelect: (groupId: string) => void;
  userId?: string;
  initial: TaskFormInitial;
  labels: TaskFormLabels;
  emoji: EmojiLabels;
  title: string;
  onTitle: (value: string) => void;
  recurrence: TodoRecurrence;
  onRecurrence: (value: TodoRecurrence) => void;
  selectedPower: number | null;
  onPower: (value: number | null) => void;
  assignee: string | null;
  onAssignee: (value: string | null) => void;
  keepAssignee: boolean;
  onKeepAssignee: (value: boolean) => void;
}) {
  return (
    <>
      <ListField
        groups={groups}
        groupId={groupId}
        selectedGroupId={selectedGroupId}
        onSelect={onSelect}
        label={labels.list}
      />
      <TitleField value={title} onChange={onTitle} label={labels.title} emoji={emoji} />
      <label className="app-field">
        <span className="app-field-label">{labels.notes}</span>
        <textarea
          name="notes"
          className="app-input app-todo-textarea"
          rows={3}
          maxLength={2000}
          defaultValue={initial.notes}
        />
      </label>

      {showHolder ? (
        <HolderField
          members={members}
          userId={userId}
          value={assignee}
          onChange={onAssignee}
          labels={labels}
        />
      ) : null}

      {canPower ? <PowerField label={labels.power} value={selectedPower} onChange={onPower} /> : null}

      {creating ? (
        <RecurrenceField value={recurrence} onChange={onRecurrence} labels={labels} />
      ) : (
        <input type="hidden" name="recurrence" value={initial.recurrence} />
      )}

      {periodic ? (
        <PeriodicFields
          create={creating}
          keepAssignee={keepAssignee}
          onKeepAssignee={onKeepAssignee}
          repeatUntil={initial.repeatUntil}
          labels={labels}
        />
      ) : (
        <OneOffFields initial={initial} labels={labels} />
      )}
    </>
  );
}

/**
 * The list the form is pointed at decides three things: whether it is a create,
 * whether power may be set and which people may be holders.
 */
function resolveGroup(
  groups: readonly TaskFormGroup[] | undefined,
  selectedGroupId: string,
  powerEnabled: boolean | undefined,
): {
  creating: boolean;
  canPower: boolean;
  members: readonly TaskFormMember[];
  showHolder: boolean;
} {
  const creating = groups !== undefined;
  const active = groups?.find((group) => group.id === selectedGroupId) ?? groups?.[0];
  const members = active?.members ?? [];
  return {
    creating,
    canPower: creating ? active?.powerEnabled === true : powerEnabled === true,
    members,
    showHolder: creating && members.length > 1,
  };
}

/**
 * The create and edit form. The server owns the use case and the translation;
 * this component paints the fields, reveals the dates that belong to the chosen
 * recurrence, offers the holders and the power of the list, and reports the
 * action's result.
 */
export function TaskForm({
  taskId,
  groups,
  groupId,
  powerEnabled,
  userId,
  initial,
  labels,
  emoji,
  cancelHref,
  onCancel,
  onSuccess,
}: {
  /** Present when editing; absent when creating. */
  taskId?: string;
  /** The lists the task may be created in; absent when editing. */
  groups?: readonly TaskFormGroup[];
  groupId?: string;
  /** Whether the edited task's list plays the power game. */
  powerEnabled?: boolean;
  /** The caller, so the holder pills can say «Mine». */
  userId?: string;
  initial: TaskFormInitial;
  labels: TaskFormLabels;
  emoji: EmojiLabels;
  cancelHref?: string;
  onCancel?: () => void;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(saveTaskAction, INITIAL_STATE);
  const [recurrence, setRecurrence] = useState<TodoRecurrence>(initial.recurrence);
  const [selectedGroupId, setSelectedGroupId] = useState(groupId ?? groups?.[0]?.id ?? "");
  const [title, setTitle] = useState(initial.title);
  const [power, setPower] = useState<number | null>(initial.power);
  const [assignee, setAssignee] = useState<string | null>(initial.assigneeId);
  const [keepAssignee, setKeepAssignee] = useState(initial.keepAssignee);

  useEffect(() => {
    if (state.status === "success") onSuccess?.();
  }, [state, onSuccess]);

  const creating = groups !== undefined;
  const { canPower, members, showHolder } = resolveGroup(groups, selectedGroupId, powerEnabled);

  return (
    <form action={formAction} className="app-todo-form">
      {taskId ? <input type="hidden" name="task" value={taskId} /> : null}
      <FormBody
        creating={creating}
        canPower={canPower}
        members={members}
        showHolder={showHolder}
        periodic={recurrence !== "none"}
        groups={groups}
        groupId={groupId}
        selectedGroupId={selectedGroupId}
        onSelect={(value) => {
          setSelectedGroupId(value);
          setAssignee(null);
        }}
        userId={userId}
        initial={initial}
        labels={labels}
        emoji={emoji}
        title={title}
        onTitle={setTitle}
        recurrence={recurrence}
        onRecurrence={setRecurrence}
        selectedPower={power}
        onPower={setPower}
        assignee={assignee}
        onAssignee={setAssignee}
        keepAssignee={keepAssignee}
        onKeepAssignee={setKeepAssignee}
      />

      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {failureText(state, labels)}
        </p>
      ) : null}

      {cancelHref ? (
        <ActionDock>
          <ActionDockStart>
            <Link className="app-btn app-btn--text" href={cancelHref}>
              {labels.cancel}
            </Link>
          </ActionDockStart>
          <ActionDockActions>
            <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
              {labels.save}
            </button>
          </ActionDockActions>
        </ActionDock>
      ) : (
        <DialogActions>
          <button type="button" className="app-btn app-btn--text" onClick={onCancel}>
            {labels.cancel}
          </button>
          <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
            {labels.save}
          </button>
        </DialogActions>
      )}
    </form>
  );
}
