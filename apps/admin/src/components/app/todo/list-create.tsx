"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { createListAction, type ListState } from "@/app/app/todo/actions";
import {
  EmojiPalette,
  type EmojiLabels,
} from "@/components/app/owe-no/emoji-palette";

import { DialogActions } from "@/components/ui/action-dock";

const INITIAL_STATE: ListState = { status: "idle" };

export interface ListCreateLabels {
  newList: string;
  name: string;
  power: string;
  season: string;
  endless: string;
  weekly: string;
  monthly: string;
  yearly: string;
  save: string;
  cancel: string;
  failed: string;
}

type Period = "infinite" | "weekly" | "monthly" | "yearly";

export function CreateListForm({
  labels,
  emoji,
  onClose,
}: {
  labels: ListCreateLabels;
  emoji: EmojiLabels;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(createListAction, INITIAL_STATE);
  const [name, setName] = useState("");
  const [power, setPower] = useState(false);
  const [period, setPeriod] = useState<Period>("infinite");
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (state.status === "success") onClose();
  }, [state, onClose]);

  function insertEmoji(character: string) {
    const field = input.current;
    if (field === null) {
      setName((current) => current + character);
      return;
    }
    const start = field.selectionStart ?? name.length;
    const end = field.selectionEnd ?? name.length;
    setName(`${name.slice(0, start)}${character}${name.slice(end)}`);
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + character.length, start + character.length);
    });
  }

  return (
    <form action={formAction} className="app-todo-form">
      <h2 className="app-form-title">{labels.newList}</h2>
      <div className="app-field">
        <label className="app-field-label" htmlFor="todo-list-create-name">
          {labels.name}
        </label>
        <span className="app-title-row">
          <input
            ref={input}
            id="todo-list-create-name"
            name="name"
            className="app-input"
            type="text"
            required
            maxLength={60}
            autoComplete="off"
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
          <EmojiPalette labels={emoji} onPick={insertEmoji} />
        </span>
      </div>

      <label className="app-todo-switchline">
        <span className="app-todo-switch-label">{labels.power}</span>
        <input
          type="checkbox"
          name="power_enabled"
          checked={power}
          onChange={(event) => setPower(event.target.checked)}
        />
        <span className="app-todo-switch" aria-hidden="true" />
      </label>

      {power ? (
        <label className="app-field">
          <span className="app-field-label">{labels.season}</span>
          <select
            name="power_period"
            className="app-input"
            value={period}
            onChange={(event) => setPeriod(event.target.value as Period)}
          >
            <option value="infinite">{labels.endless}</option>
            <option value="weekly">{labels.weekly}</option>
            <option value="monthly">{labels.monthly}</option>
            <option value="yearly">{labels.yearly}</option>
          </select>
        </label>
      ) : (
        <input type="hidden" name="power_period" value="infinite" />
      )}

      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : null}
      <DialogActions>
        <button type="button" className="app-btn app-btn--text" onClick={onClose}>
          {labels.cancel}
        </button>
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {labels.save}
        </button>
      </DialogActions>
    </form>
  );
}

/** «New list» opens the only form this screen adds: a name, the power game. */
export function ListCreate({
  labels,
  emoji,
}: {
  labels: ListCreateLabels;
  emoji: EmojiLabels;
}) {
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
            <CreateListForm labels={labels} emoji={emoji} onClose={() => setOpen(false)} />
          </div>
        </div>
      ) : null}
    </>
  );
}
