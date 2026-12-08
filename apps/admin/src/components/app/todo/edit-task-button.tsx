"use client";

import { useEffect, useState } from "react";
import type { EmojiLabels } from "@/components/app/owe-no/emoji-palette";
import { TaskForm, type TaskFormInitial, type TaskFormLabels } from "./task-form";

function PencilIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width={20}
      height={20}
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16v4Z" />
      <path d="m13 6 5 5" />
    </svg>
  );
}

/**
 * The pencil beside the task title. It opens the same sheet the Android app's
 * detail uses; the form is a server action, so the page refreshes on save.
 */
export function EditTaskButton({
  taskId,
  editLabel,
  initial,
  labels,
  emoji,
  powerEnabled,
  userId,
}: {
  taskId: string;
  editLabel: string;
  initial: TaskFormInitial;
  labels: TaskFormLabels;
  emoji: EmojiLabels;
  powerEnabled: boolean;
  userId: string;
}) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        className="app-icon-button app-todo-edit"
        aria-label={editLabel}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <PencilIcon />
      </button>
      {open ? (
        <div className="app-sheet-overlay">
          <button
            type="button"
            className="app-sheet-scrim"
            aria-label={labels.cancel}
            onClick={() => setOpen(false)}
          />
          <div role="dialog" aria-modal="true" aria-label={editLabel} className="app-sheet-panel">
            <span className="app-sheet-handle" aria-hidden="true" />
            <TaskForm
              taskId={taskId}
              initial={initial}
              labels={labels}
              emoji={emoji}
              powerEnabled={powerEnabled}
              userId={userId}
              onCancel={() => setOpen(false)}
              onSuccess={() => setOpen(false)}
            />
          </div>
        </div>
      ) : null}
    </>
  );
}
