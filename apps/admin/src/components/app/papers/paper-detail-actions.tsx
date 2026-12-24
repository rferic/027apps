"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  archiveDocumentAction,
  deleteDocumentAction,
  renewDocumentAction,
  type PaperActionOutcome,
  type PaperActionState,
} from "@/app/app/papers/actions";
import { maskedDocumentNumber } from "@027apps/papers/numbers.js";
import { paperFailureText, type PaperLabels } from "@/lib/app/papers-labels";
import {
  ActionDock,
  ActionDockActions,
  ActionDockStart,
  ActionOverflowMenu,
} from "@/components/ui/action-dock";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

function statusNotice(
  states: readonly { status: "idle" | "success" | "error"; outcome?: PaperActionOutcome }[],
  labels: PaperDetailActionsLabels,
): string | null {
  for (const state of states) {
    if (state.status === "success") {
      const label = outcomeLabel(state.outcome, labels);
      if (label) return label;
    }
  }
  return null;
}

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
  | "edit"
  | "more"
  | "archivedOk"
  | "unarchivedOk"
  | "renewalStartedOk"
  | "renewalFinishedOk"
  | "renewalCancelledOk"
>;

function outcomeLabel(
  outcome: PaperActionOutcome | undefined,
  labels: PaperDetailActionsLabels,
): string | null {
  switch (outcome) {
    case "archived":
      return labels.archivedOk;
    case "unarchived":
      return labels.unarchivedOk;
    case "renewal_started":
      return labels.renewalStartedOk;
    case "renewal_finished":
      return labels.renewalFinishedOk;
    case "renewal_cancelled":
      return labels.renewalCancelledOk;
    default:
      return null;
  }
}

type FormAction = (formData: FormData) => void | Promise<void>;

/** The in-progress renewal fields; the primary submit lives in the dock. */
function RenewalFieldsForm({
  id,
  documentId,
  numberLast4,
  action,
  labels,
}: {
  id: string;
  documentId: string;
  numberLast4: string | null;
  action: FormAction;
  labels: PaperDetailActionsLabels;
}) {
  const [numberMode, setNumberMode] = useState<"keep" | "change">("keep");
  const currentNumber = maskedDocumentNumber(numberLast4);
  return (
    <form id={id} action={action} className="app-doc-renew">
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
    </form>
  );
}

function SingleActionForm({
  documentId,
  action,
  field,
  value,
  label,
  className,
  pending,
}: {
  documentId: string;
  action: FormAction;
  field: string;
  value: string;
  label: string;
  className: string;
  pending: boolean;
}) {
  return (
    <form action={action}>
      <input type="hidden" name="document" value={documentId} />
      <input type="hidden" name={field} value={value} />
      <button type="submit" className={className} disabled={pending}>
        {label}
      </button>
    </form>
  );
}

function PaperEditLink({
  href,
  label,
  primary = false,
}: {
  href: string;
  label: string;
  primary?: boolean;
}) {
  return (
    <Link className={primary ? "app-btn app-btn--primary" : "app-btn app-btn--ghost"} href={href}>
      {label}
    </Link>
  );
}

function PaperDeleteConfirm({
  open,
  documentId,
  action,
  pending,
  labels,
  onCancel,
}: {
  open: boolean;
  documentId: string;
  action: FormAction;
  pending: boolean;
  labels: PaperDetailActionsLabels;
  onCancel: () => void;
}) {
  return (
    <ConfirmDialog
      open={open}
      title={labels.areYouSure}
      confirmLabel={labels.delete}
      cancelLabel={labels.cancel}
      pending={pending}
      onCancel={onCancel}
      action={action}
      fields={{ document: documentId }}
    />
  );
}

function PaperInProgressActions({
  documentId,
  renewFormId,
  renewAction,
  renewPending,
  archiveAction,
  archivePending,
  editHref,
  labels,
}: {
  documentId: string;
  renewFormId: string;
  renewAction: FormAction;
  renewPending: boolean;
  archiveAction: FormAction;
  archivePending: boolean;
  editHref: string;
  labels: PaperDetailActionsLabels;
}) {
  return (
    <>
      <SingleActionForm
        documentId={documentId}
        action={renewAction}
        field="action"
        value="cancel"
        label={labels.cancelRenewal}
        className="app-btn app-btn--text"
        pending={renewPending}
      />
      <ActionOverflowMenu label={labels.more}>
        <PaperEditLink href={editHref} label={labels.edit} />
        <SingleActionForm
          documentId={documentId}
          action={archiveAction}
          field="archived"
          value="true"
          label={labels.archive}
          className="app-btn app-btn--ghost"
          pending={archivePending}
        />
      </ActionOverflowMenu>
      <button
        type="submit"
        form={renewFormId}
        className="app-btn app-btn--primary"
        disabled={renewPending}
      >
        {labels.finishRenewal}
      </button>
    </>
  );
}

function PaperArchivedActions({
  documentId,
  archiveAction,
  archivePending,
  editHref,
  labels,
}: {
  documentId: string;
  archiveAction: FormAction;
  archivePending: boolean;
  editHref: string;
  labels: PaperDetailActionsLabels;
}) {
  return (
    <>
      <PaperEditLink href={editHref} label={labels.edit} />
      <SingleActionForm
        documentId={documentId}
        action={archiveAction}
        field="archived"
        value="false"
        label={labels.unarchive}
        className="app-btn app-btn--primary"
        pending={archivePending}
      />
    </>
  );
}

function PaperRenewalActions({
  documentId,
  renewAction,
  renewPending,
  archiveAction,
  archivePending,
  editHref,
  labels,
}: {
  documentId: string;
  renewAction: FormAction;
  renewPending: boolean;
  archiveAction: FormAction;
  archivePending: boolean;
  editHref: string;
  labels: PaperDetailActionsLabels;
}) {
  return (
    <>
      <PaperEditLink href={editHref} label={labels.edit} />
      <SingleActionForm
        documentId={documentId}
        action={archiveAction}
        field="archived"
        value="true"
        label={labels.archive}
        className="app-btn app-btn--ghost"
        pending={archivePending}
      />
      <SingleActionForm
        documentId={documentId}
        action={renewAction}
        field="action"
        value="start"
        label={labels.startRenewal}
        className="app-btn app-btn--primary"
        pending={renewPending}
      />
    </>
  );
}

function PaperNoRenewalActions({
  documentId,
  archiveAction,
  archivePending,
  editHref,
  labels,
}: {
  documentId: string;
  archiveAction: FormAction;
  archivePending: boolean;
  editHref: string;
  labels: PaperDetailActionsLabels;
}) {
  return (
    <>
      <SingleActionForm
        documentId={documentId}
        action={archiveAction}
        field="archived"
        value="true"
        label={labels.archive}
        className="app-btn app-btn--ghost"
        pending={archivePending}
      />
      <PaperEditLink href={editHref} label={labels.edit} primary />
    </>
  );
}

function PaperDockActions({
  archived,
  inProgress,
  hasRenewal,
  documentId,
  renewFormId,
  editHref,
  renewAction,
  renewPending,
  archiveAction,
  archivePending,
  labels,
}: {
  archived: boolean;
  inProgress: boolean;
  hasRenewal: boolean;
  documentId: string;
  renewFormId: string;
  editHref: string;
  renewAction: FormAction;
  renewPending: boolean;
  archiveAction: FormAction;
  archivePending: boolean;
  labels: PaperDetailActionsLabels;
}) {
  if (inProgress) {
    return (
      <PaperInProgressActions
        documentId={documentId}
        renewFormId={renewFormId}
        renewAction={renewAction}
        renewPending={renewPending}
        archiveAction={archiveAction}
        archivePending={archivePending}
        editHref={editHref}
        labels={labels}
      />
    );
  }
  if (archived) {
    return (
      <PaperArchivedActions
        documentId={documentId}
        archiveAction={archiveAction}
        archivePending={archivePending}
        editHref={editHref}
        labels={labels}
      />
    );
  }
  if (hasRenewal) {
    return (
      <PaperRenewalActions
        documentId={documentId}
        renewAction={renewAction}
        renewPending={renewPending}
        archiveAction={archiveAction}
        archivePending={archivePending}
        editHref={editHref}
        labels={labels}
      />
    );
  }
  return (
    <PaperNoRenewalActions
      documentId={documentId}
      archiveAction={archiveAction}
      archivePending={archivePending}
      editHref={editHref}
      labels={labels}
    />
  );
}

/**
 * Renewal, archive and delete for one paper. The renewal forms follow the
 * three-state machine (start, finish with a later date or cancel) and never
 * appear on an archived document; delete asks for confirmation first. Screen
 * actions follow the shared dock: delete isolated at the start, the primary
 * action at the far end and the secondaries grouped before it.
 */
export function PaperDetailActions({
  documentId,
  state: documentState,
  expiresOn,
  numberLast4 = null,
  archived,
  editHref,
  labels,
}: {
  documentId: string;
  state: "pending" | "in_progress" | "renewed";
  expiresOn: string | null;
  numberLast4?: string | null;
  archived: boolean;
  editHref?: string;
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
  const [confirmDelete, setConfirmDelete] = useState(false);
  const failed = [renewState, archiveState, deleteState].find(
    (state) => state.status === "error",
  );
  const notice = statusNotice([archiveState, renewState], labels);
  const inProgress = !archived && documentState === "in_progress";
  const hasRenewal = !archived && documentState !== "in_progress" && expiresOn !== null;
  const edits = editHref ?? `/app/papers/${documentId}/edit`;
  const renewFormId = `paper-renew-${documentId}`;

  return (
    <section className="app-doc-actions" data-document-actions="true">
      {inProgress ? (
        <RenewalFieldsForm
          id={renewFormId}
          documentId={documentId}
          numberLast4={numberLast4}
          action={renewAction}
          labels={labels}
        />
      ) : null}

      <PaperDeleteConfirm
        open={confirmDelete}
        documentId={documentId}
        action={deleteAction}
        pending={deletePending}
        labels={labels}
        onCancel={() => setConfirmDelete(false)}
      />

      {notice ? (
        <p role="status" className="app-form-note" data-paper-action-status="true">
          {notice}
        </p>
      ) : null}

      <ActionDock>
        <ActionDockStart>
          <button
            type="button"
            className="app-btn app-btn--danger-soft"
            aria-haspopup="dialog"
            onClick={() => setConfirmDelete(true)}
          >
            {labels.delete}
          </button>
        </ActionDockStart>
        <ActionDockActions>
          <PaperDockActions
            archived={archived}
            inProgress={inProgress}
            hasRenewal={hasRenewal}
            documentId={documentId}
            renewFormId={renewFormId}
            editHref={edits}
            renewAction={renewAction}
            renewPending={renewPending}
            archiveAction={archiveAction}
            archivePending={archivePending}
            labels={labels}
          />
        </ActionDockActions>
      </ActionDock>

      {failed ? (
        <p role="alert" className="app-form-error">
          {paperFailureText(failed.failure, labels.errors)}
        </p>
      ) : null}
    </section>
  );
}
