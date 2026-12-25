"use client";

import { useEffect, useId, useRef, useState, useTransition } from "react";
import { EmojiPalette, type EmojiLabels } from "./emoji-palette";
import { insertEmojiAtSelection } from "@/lib/app/owe-no-form";
import type { CreateGroupState } from "@/app/app/owe-no/actions";
import { DialogActions } from "@/components/ui/action-dock";

export interface NewGroupLabels {
  /** Trigger and sheet title, e.g. "New group". */
  title: string;
  name: string;
  currency: string;
  create: string;
  cancel: string;
  failed: string;
  emoji: EmojiLabels;
}

const INITIAL: CreateGroupState = { status: "idle" };
const CURRENCY = /^[A-Z]{3}$/;

/**
 * The app's new-group dialog on the web: a name (the emoji is inserted into it,
 * like the rename sheet) and an ISO 4217 currency that starts at EUR. The
 * request language seeds the default categories on the server.
 */
export function NewGroup({
  action,
  labels,
}: {
  action: (state: CreateGroupState, formData: FormData) => Promise<CreateGroupState>;
  labels: NewGroupLabels;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [failed, setFailed] = useState(false);
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState("EUR");
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();

  function close(): void {
    setOpen(false);
    setName("");
    setCurrency("EUR");
    setFailed(false);
  }

  function submit(formData: FormData): void {
    setFailed(false);
    startTransition(async () => {
      const result = await action(INITIAL, formData);
      if (result.status === "success") {
        close();
      } else {
        setFailed(true);
      }
    });
  }

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  function insert(emoji: string): void {
    const field = input.current;
    const selection = field
      ? { start: field.selectionStart, end: field.selectionEnd }
      : { start: name.length, end: name.length };
    const next = insertEmojiAtSelection(name, emoji, selection.start, selection.end);
    setName(next.text);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(next.caret, next.caret);
    });
  }

  const valid = name.trim() !== "" && CURRENCY.test(currency);

  return (
    <>
      <button type="button" className="app-owe-add" onClick={() => setOpen(true)}>
        {labels.title}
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
            aria-label={labels.title}
            className="app-sheet-panel"
          >
            <span className="app-sheet-handle" aria-hidden="true" />
            <h2 className="app-form-title">{labels.title}</h2>
            <form action={submit} className="app-field app-expense-form">
              <div className="app-field">
                <label className="app-field-label" htmlFor={inputId}>
                  {labels.name}
                </label>
                <span className="app-title-row">
                  <input
                    ref={input}
                    id={inputId}
                    name="name"
                    className="app-input"
                    type="text"
                    required
                    maxLength={80}
                    autoComplete="off"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                  <EmojiPalette labels={labels.emoji} onPick={insert} />
                </span>
              </div>
              <label className="app-field">
                <span className="app-field-label">{labels.currency}</span>
                <input
                  name="currency"
                  className="app-input"
                  type="text"
                  required
                  maxLength={3}
                  autoComplete="off"
                  value={currency}
                  onChange={(event) =>
                    setCurrency(event.target.value.toUpperCase().slice(0, 3))
                  }
                />
              </label>
              {failed ? (
                <p role="alert" className="app-form-error">
                  {labels.failed}
                </p>
              ) : null}
              <DialogActions>
                <button
                  type="button"
                  className="app-btn app-btn--text"
                  onClick={() => setOpen(false)}
                >
                  {labels.cancel}
                </button>
                <button
                  type="submit"
                  className="app-btn app-btn--primary"
                  disabled={pending || !valid}
                >
                  {labels.create}
                </button>
              </DialogActions>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
