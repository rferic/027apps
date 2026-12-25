"use client";

import { useEffect, useState } from "react";

import { ExitIcon } from "@/components/app/settings/icons";
import { DialogActions } from "@/components/ui/action-dock";

export interface SignOutLabels {
  signOut: string;
  /** The app's `confirmQuestion`: what the sheet asks before leaving. */
  question: string;
  cancel: string;
}

/**
 * The app's confirm sheet before ending the session: a title, the question, a
 * quiet cancel and the destructive primary. Presentational, so the static
 * tests can render it without a browser.
 */
export function SignOutSheet({
  action,
  labels,
  onClose,
}: {
  action: () => Promise<void>;
  labels: SignOutLabels;
  onClose: () => void;
}) {
  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={labels.cancel}
        onClick={onClose}
      />
      <div role="dialog" aria-modal="true" aria-label={labels.signOut} className="app-sheet-panel">
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{labels.signOut}</h2>
        <p className="app-sheet-sub">{labels.question}</p>
        <DialogActions>
          <button type="button" className="app-btn app-btn--text" onClick={onClose}>
            {labels.cancel}
          </button>
          <form action={action}>
            <button type="submit" className="app-btn app-btn--danger">
              {labels.signOut}
            </button>
          </form>
        </DialogActions>
      </div>
    </div>
  );
}

/**
 * Sign out with the confirmation the app asks for. The row is a button, not a
 * form, so a stray tap cannot end the session; the sheet's primary submits the
 * same server action the rest of Ajustes uses.
 */
export function SignOut({
  action,
  labels,
}: {
  action: () => Promise<void>;
  labels: SignOutLabels;
}) {
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!confirming) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setConfirming(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [confirming]);

  return (
    <>
      <button
        type="button"
        className="app-settings-signout"
        onClick={() => setConfirming(true)}
      >
        <ExitIcon />
        <span>{labels.signOut}</span>
      </button>

      {confirming ? (
        <SignOutSheet action={action} labels={labels} onClose={() => setConfirming(false)} />
      ) : null}
    </>
  );
}
