"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import {
  createDocumentAction,
  updateDocumentAction,
  type PaperActionState,
} from "@/app/app/papers/actions";
import type {
  DocumentCategoryFilterOption,
  DocumentFilterOption,
} from "@/lib/document-expiry";
import { paperFailureText, type PaperLabels } from "@/lib/app/papers-labels";
import { DocumentNumberField } from "./document-number-field";

const INITIAL_STATE: PaperActionState = { status: "idle" };

export interface PaperFormHolder {
  id: string;
  display_name: string;
  archived_at: string | null;
}

export interface PaperFormInitial {
  holderId: string;
  holderName: string | null;
  categoryKey: string;
  subject: string;
  issuer: string;
  issuedOn: string;
  expiresOn: string;
  visibility: "household" | "private";
  alertsEnabled: boolean;
  hasNumber: boolean;
  archived: boolean;
}

export type PaperFormLabels = Pick<
  PaperLabels,
  | "holder"
  | "chooseHolder"
  | "addHolderFirst"
  | "category"
  | "selectCategory"
  | "subject"
  | "issuer"
  | "issuedOn"
  | "expiresOn"
  | "visibility"
  | "household"
  | "private"
  | "documentNumber"
  | "numberHint"
  | "removeNumber"
  | "leaveEmptyNumber"
  | "alerts"
  | "createEventForExpiry"
  | "createDocument"
  | "saveChanges"
  | "filesNotice"
  | "cancel"
  | "errors"
>;

function CategoryOptions({
  groups,
  categories,
}: {
  groups: readonly DocumentFilterOption[];
  categories: readonly DocumentCategoryFilterOption[];
}) {
  return (
    <>
      {groups.map((group) => {
        const own = categories.filter((category) => category.groupKey === group.value);
        if (own.length === 0) return null;
        return (
          <optgroup key={group.value} label={group.label}>
            {own.map((category) => (
              <option key={category.value} value={category.value}>
                {category.label}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}

function HolderField({
  mode,
  initial,
  holders,
  labels,
}: {
  mode: "create" | "edit";
  initial: PaperFormInitial;
  holders: readonly PaperFormHolder[];
  labels: PaperFormLabels;
}) {
  if (mode === "edit") {
    return (
      <p className="app-member-note">
        {labels.holder}: <strong>{initial.holderName ?? ""}</strong>
      </p>
    );
  }
  const active = holders.filter((holder) => holder.archived_at === null);
  return (
    <label className="app-field">
      <span className="app-field-label">{labels.holder}</span>
      <select name="holder_id" required defaultValue={initial.holderId} className="app-input">
        <option value="">{labels.chooseHolder}</option>
        {active.map((holder) => (
          <option key={holder.id} value={holder.id}>
            {holder.display_name}
          </option>
        ))}
      </select>
      {active.length === 0 ? (
        <span className="app-member-note">{labels.addHolderFirst}</span>
      ) : null}
    </label>
  );
}

function CategoryField({
  initial,
  groups,
  categories,
  labels,
}: {
  initial: PaperFormInitial;
  groups: readonly DocumentFilterOption[];
  categories: readonly DocumentCategoryFilterOption[];
  labels: PaperFormLabels;
}) {
  return (
    <label className="app-field">
      <span className="app-field-label">{labels.category}</span>
      <select
        name="category_key"
        required
        defaultValue={initial.categoryKey}
        className="app-input"
      >
        <option value="">{labels.selectCategory}</option>
        <CategoryOptions groups={groups} categories={categories} />
      </select>
    </label>
  );
}

function NumberSection({
  mode,
  hasNumber,
  labels,
}: {
  mode: "create" | "edit";
  hasNumber: boolean;
  labels: PaperFormLabels;
}) {
  return (
    <>
      <DocumentNumberField
        labels={{ field: labels.documentNumber, hint: labels.numberHint }}
      />
      {mode === "edit" ? (
        <>
          <p className="app-member-note">{labels.leaveEmptyNumber}</p>
          {hasNumber ? (
            <label className="app-check">
              <input type="checkbox" name="remove_number" value="1" />
              <span>{labels.removeNumber}</span>
            </label>
          ) : null}
        </>
      ) : null}
    </>
  );
}

function DatesFields({
  initial,
  expiresOn,
  onExpiresChange,
  labels,
}: {
  initial: PaperFormInitial;
  expiresOn: string;
  onExpiresChange: (value: string) => void;
  labels: PaperFormLabels;
}) {
  return (
    <div className="app-field-row">
      <label className="app-field">
        <span className="app-field-label">{labels.issuedOn}</span>
        <input
          name="issued_on"
          type="date"
          defaultValue={initial.issuedOn}
          className="app-input"
        />
      </label>
      <label className="app-field">
        <span className="app-field-label">{labels.expiresOn}</span>
        <input
          name="expires_on"
          type="date"
          value={expiresOn}
          onChange={(event) => onExpiresChange(event.target.value)}
          className="app-input"
        />
      </label>
    </div>
  );
}

function AlertsSection({
  checked,
  onToggle,
  labels,
}: {
  checked: boolean;
  onToggle: (checked: boolean) => void;
  labels: PaperFormLabels;
}) {
  return (
    <div className="app-doc-alerts" data-alerts-switch="true">
      <input type="hidden" name="alerts_field" value="1" />
      <label className="app-check">
        <input
          type="checkbox"
          name="alerts_enabled"
          value="true"
          checked={checked}
          onChange={(event) => onToggle(event.target.checked)}
        />
        <span>{labels.alerts}</span>
      </label>
      <p className="app-member-note">{labels.createEventForExpiry}</p>
    </div>
  );
}

/**
 * The create and edit form for one paper. Category is mandatory and comes
 * from the seeded catalogue; the expiry date is optional and the alerts switch
 * only appears when the document has an expiry date and the event port is
 * available. Only metadata is edited: there is no file input.
 */
export function PaperForm({
  mode,
  documentId,
  initial,
  groups,
  categories,
  holders,
  eventLinkAvailable,
  labels,
  cancelHref,
}: {
  mode: "create" | "edit";
  documentId?: string;
  initial: PaperFormInitial;
  groups: readonly DocumentFilterOption[];
  categories: readonly DocumentCategoryFilterOption[];
  holders: readonly PaperFormHolder[];
  eventLinkAvailable: boolean;
  labels: PaperFormLabels;
  cancelHref: string;
}) {
  const [state, formAction, pending] = useActionState(
    mode === "create" ? createDocumentAction : updateDocumentAction,
    INITIAL_STATE,
  );
  const [expiresOn, setExpiresOn] = useState(initial.expiresOn);
  const [alertsEnabled, setAlertsEnabled] = useState(initial.alertsEnabled);
  const showAlerts =
    eventLinkAvailable && expiresOn.trim().length > 0 && !initial.archived;

  return (
    <form action={formAction} className="app-doc-form" data-document-form={mode}>
      {documentId ? <input type="hidden" name="document" value={documentId} /> : null}
      <p data-files-notice="true" className="app-member-note">
        {labels.filesNotice}
      </p>

      <HolderField mode={mode} initial={initial} holders={holders} labels={labels} />
      <CategoryField
        initial={initial}
        groups={groups}
        categories={categories}
        labels={labels}
      />

      <label className="app-field">
        <span className="app-field-label">{labels.subject}</span>
        <input
          name="subject"
          type="text"
          maxLength={60}
          defaultValue={initial.subject}
          className="app-input"
        />
      </label>

      <label className="app-field">
        <span className="app-field-label">{labels.issuer}</span>
        <input
          name="issuer"
          type="text"
          maxLength={80}
          defaultValue={initial.issuer}
          className="app-input"
        />
      </label>

      <NumberSection mode={mode} hasNumber={initial.hasNumber} labels={labels} />
      <DatesFields
        initial={initial}
        expiresOn={expiresOn}
        onExpiresChange={setExpiresOn}
        labels={labels}
      />

      <label className="app-field">
        <span className="app-field-label">{labels.visibility}</span>
        <select name="visibility" defaultValue={initial.visibility} className="app-input">
          <option value="household">{labels.household}</option>
          <option value="private">{labels.private}</option>
        </select>
      </label>

      {showAlerts ? (
        <AlertsSection checked={alertsEnabled} onToggle={setAlertsEnabled} labels={labels} />
      ) : null}

      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {paperFailureText(state.failure, labels.errors)}
        </p>
      ) : null}

      <div className="app-form-actions">
        <Link className="app-btn app-btn--ghost" href={cancelHref}>
          {labels.cancel}
        </Link>
        <button type="submit" className="app-btn app-btn--primary" disabled={pending}>
          {mode === "create" ? labels.createDocument : labels.saveChanges}
        </button>
      </div>
    </form>
  );
}
