"use client";

import { useActionState, useId, useRef, useState } from "react";
import { EmojiPalette, type EmojiLabels } from "./emoji-palette";
import { insertEmojiAtSelection } from "@/lib/app/owe-no-form";
import { ActionRow } from "@/components/ui/action-dock";

export interface GroupTitleLabels {
  name: string;
  save: string;
  saved: string;
  failed: string;
  emoji: EmojiLabels;
}

export interface GroupState {
  status: "idle" | "success" | "error";
}

const INITIAL: GroupState = { status: "idle" };

/**
 * The editable title. The emoji is inserted into the same text the server
 * stores as the group name, exactly as the Android rename sheet does, so the
 * list shows it without a second field.
 */
export function GroupTitleForm({
  groupId,
  initialName,
  labels,
  rename,
}: {
  groupId: string;
  initialName: string;
  labels: GroupTitleLabels;
  rename: (state: GroupState, formData: FormData) => Promise<GroupState>;
}) {
  const [state, formAction, pending] = useActionState(rename, INITIAL);
  const [name, setName] = useState(initialName);
  const input = useRef<HTMLInputElement>(null);
  const inputId = useId();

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

  return (
    <form action={formAction} className="app-field app-title-form">
      <input type="hidden" name="group" value={groupId} />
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
      <ActionRow>
        {state.status === "success" ? (
          <p role="status" className="app-form-note">
            {labels.saved}
          </p>
        ) : null}
        {state.status === "error" ? (
          <p role="alert" className="app-form-error">
            {labels.failed}
          </p>
        ) : null}
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {labels.save}
        </button>
      </ActionRow>
    </form>
  );
}
