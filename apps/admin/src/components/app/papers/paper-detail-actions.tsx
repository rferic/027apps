"use client";

import { useActionState, useState } from "react";
import {
  archiveDocumentAction,
  deleteDocumentAction,
  renewDocumentAction,
  type PaperActionState,
} from "@/app/app/papers/actions";
import { maskedDocumentNumber } from "@027apps/papers/numbers.js";
import { paperFailureText, type PaperLabels } from "@/lib/app/papers-labels";

const INITIAL_STATE: PaperActionState = { status: "idle" };

export type PaperDetailActionsLabels = Pick<
  PaperLabels,
  | "startRenewal"
  | "newExpiryDate"
  | "finishRenewal"
  | "cancelRenewal"
  | "numberChange"
  | "keepNumber"
  | "changeNumber"
  | "newNumber"
  | "newNumberHistory"
  | "keepNumberHint"
  | "archive"
  | "unarchive"
  | "delete"
  | "areYouSure"
  | "cancel"
  | "errors"
>;

type FormAction = (formData: FormData) => void | Promise<void>;

function StartRenewalForm({
  documentId,
  action,
  pending,
  label,
}: {
  documentId: string;
  action: FormAction;
  pending: boolean;
  label: string;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="document" value={documentId} />
      <input type="hidden" name="action" value="start" />
      <button
        type="submit"
        className="app-btn app-btn--primary app-btn--block"
        disabled={pending}
      >
        {label}
      </button>
    </form>
  );
}

function InProgressForms({
  documentId,
  numberLast4,
  action,
  pending,
  labels,
}: {
  documentId: string;
  numberLast4: string | null;
  action: FormAction;
  pending: boolean;
  labels: PaperDetailActionsLabels;
}) {
  const [numberMode, setNumberMode] = useState<"keep" | "change">("keep");
  const currentNumber = maskedDocumentNumber(numberLast4);
  return (
    <>
      <form action={action} className="app-doc-renew">
        <input type="hidden" name="document" value={documentId} />
        <input type="hidden" name="action" value="finish" />
        <label className="app-field">
          <span className="app-field-label">{labels.newExpiryDate}</span>
          <input name="expires_on" type="date" required className="app-input" />
        </label>
        <fieldset className="app-doc-renew-number">
          <legend className="app-field-label">{labels.numberChange}</legend>
          <label className="app-check">
            <input
              type="radio"
              name="number_mode"
              value="keep"
              checked={numberMode === "keep"}
              onChange={() => setNumberMode("keep")}
            />
            <span>
              {labels.keepNumber}
              {currentNumber ? ` (${currentNumber})` : ""}
            </span>
          </label>
          <label className="app-check">
            <input
              type="radio"
              name="number_mode"
              value="change"
              checked={numberMode === "change"}
              onChange={() => setNumberMode("change")}
            />
            <span>{labels.changeNumber}</span>
          </label>
          {numberMode === "change" ? (
            <label className="app-field">
              <span className="app-field-label">{labels.newNumber}</span>
              <input
                name="number"
                type="text"
                maxLength={40}
                autoComplete="off"
                required
                className="app-input"
              />
              <span className="app-member-note">{labels.newNumberHistory}</span>
            </label>
          ) : (
            <p className="app-member-note">{labels.keepNumberHint}</p>
          )}
        </fieldset>
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {labels.finishRenewal}
        </button>
      </form>
      <form action={action}>
        <input type="hidden" name="document" value={documentId} />
        <input type="hidden" name="action" value="cancel" />
        <button
          type="submit"
          className="app-btn app-btn--ghost app-btn--block"
          disabled={pending}
        >
          {labels.cancelRenewal}
        </button>
      </form>
    </>
  );
}

function RenewalSection({
  documentId,
  documentState,
  expiresOn,
  numberLast4,
  archived,
  action,
  pending,
  labels,
}: {
  documentId: string;
  documentState: "pending" | "in_progress" | "renewed";
  expiresOn: string | null;
  numberLast4: string | null;
  archived: boolean;
  action: FormAction;
  pending: boolean;
  labels: PaperDetailActionsLabels;
}) {
  if (archived) return null;
  if (documentState === "in_progress") {
    return (
      <InProgressForms
        documentId={documentId}
        numberLast4={numberLast4}
        action={action}
        pending={pending}
        labels={labels}
      />
    );
  }
  if (expiresOn === null) return null;
  return (
    <StartRenewalForm
      documentId={documentId}
      action={action}
      pending={pending}
      label={labels.startRenewal}
    />
  );
}

function DeleteSection({
  documentId,
  action,
  pending,
  labels,
}: {
  documentId: string;
  action: FormAction;
  pending: boolean;
  labels: PaperDetailActionsLabels;
}) {
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    return (
      <div role="alertdialog" aria-label={labels.areYouSure} className="app-todo-confirm">
        <p className="app-todo-confirm-text">{labels.areYouSure}</p>
        <form action={action}>
          <input type="hidden" name="document" value={documentId} />
          <button
            type="submit"
            className="app-btn app-btn--danger app-btn--block"
            disabled={pending}
          >
            {labels.delete}
          </button>
        </form>
        <button
          type="button"
          className="app-btn app-btn--ghost app-btn--block"
          onClick={() => setConfirming(false)}
        >
          {labels.cancel}
        </button>
      </div>
    );
  }
  return (
    <button
      type="button"
      className="app-btn app-btn--ghost app-btn--block app-btn--danger"
      onClick={() => setConfirming(true)}
    >
      {labels.delete}
    </button>
  );
}

/**
 * Renewal, archive and delete for one paper. The renewal forms follow the
 * three-state machine (start, finish with a later date or cancel) and never
 * appear on an archived document; delete asks for confirmation first.
 */
export function PaperDetailActions({
  documentId,
  state: documentState,
  expiresOn,
  numberLast4 = null,
  archived,
  labels,
}: {
  documentId: string;
  state: "pending" | "in_progress" | "renewed";
  expiresOn: string | null;
  numberLast4?: string | null;
  archived: boolean;
  labels: PaperDetailActionsLabels;
}) {
  const [renewState, renewAction, renewPending] = useActionState(
    renewDocumentAction,
    INITIAL_STATE,
  );
  const [archiveState, archiveAction, archivePending] = useActionState(
    archiveDocumentAction,
    INITIAL_STATE,
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteDocumentAction,
    INITIAL_STATE,
  );
  const failed = [renewState, archiveState, deleteState].find(
    (state) => state.status === "error",
  );

  return (
    <section className="app-doc-actions" data-document-actions="true">
      <RenewalSection
        documentId={documentId}
        documentState={documentState}
        expiresOn={expiresOn}
        numberLast4={numberLast4}
        archived={archived}
        action={renewAction}
        pending={renewPending}
        labels={labels}
      />

      <form action={archiveAction}>
        <input type="hidden" name="document" value={documentId} />
        <input type="hidden" name="archived" value={archived ? "false" : "true"} />
        <button
          type="submit"
          className="app-btn app-btn--ghost app-btn--block"
          disabled={archivePending}
        >
          {archived ? labels.unarchive : labels.archive}
        </button>
      </form>

      <DeleteSection
        documentId={documentId}
        action={deleteAction}
        pending={deletePending}
        labels={labels}
      />

      {failed ? (
        <p role="alert" className="app-form-error">
          {paperFailureText(failed.failure, labels.errors)}
        </p>
      ) : null}
    </section>
  );
}
