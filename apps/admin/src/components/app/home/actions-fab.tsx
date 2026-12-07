"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

/** One localized row of the FAB sheet, already bound to its module route. */
export interface AppActionItem {
  key: string;
  href: string;
  label: string;
}

export interface AppActionLabels {
  add: string;
  close: string;
}

function PlusIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M12 5v14M5 12h14" />
    </svg>
  );
}

/**
 * The Material 3 `ModalBottomSheet` of the app: 28 top radius, a 36 × 4
 * handle, one 60 px row per module action. It is presentational so the
 * static tests can render it without a browser.
 */
export function ActionSheet({
  actions,
  labels,
  onClose,
}: {
  actions: readonly AppActionItem[];
  labels: AppActionLabels;
  onClose: () => void;
}) {
  if (actions.length === 0) return null;

  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={labels.close}
        onClick={onClose}
      />
      <div role="dialog" aria-modal="true" aria-label={labels.add} className="app-sheet-panel">
        <span className="app-sheet-handle" aria-hidden="true" />
        {actions.map((action) => (
          <Link
            key={action.key}
            href={action.href}
            className="app-action-row"
            onClick={onClose}
          >
            <span className="app-action-tile" aria-hidden="true">
              <PlusIcon />
            </span>
            <span className="app-action-label">{action.label}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

/**
 * Inicio's only FAB. It exists only while an active module offers an action,
 * as `AppRoot.kt` does with `state.modules.flatMap { it.appActions }`.
 */
export function AppActionsFab({
  actions,
  labels,
}: {
  actions: readonly AppActionItem[];
  labels: AppActionLabels;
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

  if (actions.length === 0) return null;

  return (
    <>
      <button
        type="button"
        className="app-fab"
        aria-label={labels.add}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <PlusIcon />
      </button>
      {open ? (
        <ActionSheet actions={actions} labels={labels} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}
