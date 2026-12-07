"use client";

import { useActionState, useEffect, useState } from "react";
import { createListAction, type ListState } from "@/app/app/todo/actions";

const INITIAL_STATE: ListState = { status: "idle" };

export interface ListCreateLabels {
  newList: string;
  name: string;
  save: string;
  cancel: string;
  failed: string;
}

function CreateListForm({
  labels,
  onClose,
}: {
  labels: ListCreateLabels;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(createListAction, INITIAL_STATE);

  useEffect(() => {
    if (state.status === "success") onClose();
  }, [state, onClose]);

  return (
    <form action={formAction} className="app-todo-form">
      <h2 className="app-form-title">{labels.newList}</h2>
      <label className="app-field">
        <span className="app-field-label">{labels.name}</span>
        <input
          name="name"
          className="app-input"
          type="text"
          required
          maxLength={60}
          autoComplete="off"
        />
      </label>
      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : null}
      <div className="app-form-actions">
        <button type="button" className="app-btn app-btn--ghost" onClick={onClose}>
          {labels.cancel}
        </button>
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {labels.save}
        </button>
      </div>
    </form>
  );
}

/** «New list» opens the only form this screen adds: a name and a save. */
export function ListCreate({ labels }: { labels: ListCreateLabels }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className="app-btn app-btn--ghost" onClick={() => setOpen(true)}>
        {labels.newList}
      </button>
      {open ? (
        <div className="app-sheet-overlay">
          <button
            type="button"
            className="app-sheet-scrim"
            aria-label={labels.cancel}
            onClick={() => setOpen(false)}
          />
          <div
            role="dialog"
            aria-modal="true"
            aria-label={labels.newList}
            className="app-sheet-panel"
          >
            <span className="app-sheet-handle" aria-hidden="true" />
            <CreateListForm labels={labels} onClose={() => setOpen(false)} />
          </div>
        </div>
      ) : null}
    </>
  );
}
