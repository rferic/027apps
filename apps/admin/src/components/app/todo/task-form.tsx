"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { saveTaskAction, type TaskState } from "@/app/app/todo/actions";
import type { TodoRecurrence } from "@027apps/todo/domain/types.js";

const INITIAL_STATE: TaskState = { status: "idle" };

/** The copy the task form needs, already translated by the server page. */
export interface TaskFormLabels {
  title: string;
  notes: string;
  list: string;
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

export interface TaskFormGroup {
  id: string;
  name: string;
}

export interface TaskFormInitial {
  title: string;
  notes: string;
  recurrence: TodoRecurrence;
  repeatUntil: string;
  plannedOn: string;
  plannedTime: string;
  dueOn: string;
  dueTime: string;
}

export function emptyTask(): TaskFormInitial {
  return {
    title: "",
    notes: "",
    recurrence: "none",
    repeatUntil: "",
    plannedOn: "",
    plannedTime: "",
    dueOn: "",
    dueTime: "",
  };
}

function failureText(state: TaskState, labels: TaskFormLabels): string {
  if (state.failure === "conflict") return labels.conflict;
  if (state.failure === "season_closed") return labels.seasonClosed;
  return labels.failed;
}

/**
 * The create and edit form. The server owns the use case and the translation;
 * this component only paints the fields, reveals the dates that belong to the
 * chosen recurrence and reports the action's result.
 */
export function TaskForm({
  taskId,
  groups,
  groupId,
  initial,
  labels,
  cancelHref,
  onCancel,
  onSuccess,
}: {
  /** Present when editing; absent when creating. */
  taskId?: string;
  /** The lists the task may be created in; absent when editing. */
  groups?: readonly TaskFormGroup[];
  groupId?: string;
  initial: TaskFormInitial;
  labels: TaskFormLabels;
  cancelHref?: string;
  onCancel?: () => void;
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(saveTaskAction, INITIAL_STATE);
  const [recurrence, setRecurrence] = useState<TodoRecurrence>(initial.recurrence);

  useEffect(() => {
    if (state.status === "success") onSuccess?.();
  }, [state, onSuccess]);

  return (
    <form action={formAction} className="app-todo-form">
      {taskId ? <input type="hidden" name="task" value={taskId} /> : null}
      {groups ? (
        <label className="app-field">
          <span className="app-field-label">{labels.list}</span>
          <select name="group" className="app-input" defaultValue={groupId}>
            {groups.map((group) => (
              <option key={group.id} value={group.id}>
                {group.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <input type="hidden" name="group" value={groupId ?? ""} />
      )}

      <label className="app-field">
        <span className="app-field-label">{labels.title}</span>
        <input
          name="title"
          className="app-input"
          type="text"
          required
          maxLength={120}
          autoComplete="off"
          defaultValue={initial.title}
        />
      </label>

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

      {groups ? (
        <label className="app-field">
          <span className="app-field-label">{labels.recurrence}</span>
          <select
            name="recurrence"
            className="app-input"
            value={recurrence}
            onChange={(event) => setRecurrence(event.target.value as TodoRecurrence)}
          >
            <option value="none">{labels.oneOff}</option>
            <option value="daily">{labels.daily}</option>
            <option value="weekly">{labels.weekly}</option>
            <option value="monthly">{labels.monthly}</option>
            <option value="yearly">{labels.yearly}</option>
          </select>
        </label>
      ) : (
        <input type="hidden" name="recurrence" value={initial.recurrence} />
      )}

      {recurrence === "none" ? (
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
              <input
                name="due_on"
                className="app-input"
                type="date"
                defaultValue={initial.dueOn}
              />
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
      ) : (
        <label className="app-field">
          <span className="app-field-label">{labels.repeatUntil}</span>
          <input
            name="repeat_until"
            className="app-input"
            type="date"
            defaultValue={initial.repeatUntil}
          />
        </label>
      )}

      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {failureText(state, labels)}
        </p>
      ) : null}

      <div className="app-form-actions">
        {cancelHref ? (
          <Link className="app-btn app-btn--ghost" href={cancelHref}>
            {labels.cancel}
          </Link>
        ) : (
          <button type="button" className="app-btn app-btn--ghost" onClick={onCancel}>
            {labels.cancel}
          </button>
        )}
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {labels.save}
        </button>
      </div>
    </form>
  );
}
