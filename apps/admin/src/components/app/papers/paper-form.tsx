"use client";

import Link from "next/link";
import {
  useActionState,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  createDocumentAction,
  updateDocumentAction,
  type PaperActionState,
} from "@/app/app/papers/actions";
import type {
  DocumentCategoryFilterOption,
  DocumentFilterOption,
} from "@/lib/document-expiry";
import { AlertDaysField } from "@027apps/papers/admin/components/alert-days-field";
import { CategoryChoices } from "@027apps/papers/admin/components/category-style";
import { paperFailureText, type PaperLabels } from "@/lib/app/papers-labels";
import { useUnsavedChanges } from "@/lib/use-unsaved-changes";
import { DocumentNumberField } from "./document-number-field";
import {
  ActionDock,
  ActionDockActions,
  ActionDockStart,
} from "@/components/ui/action-dock";

const INITIAL_STATE: PaperActionState = { status: "idle" };

export interface PaperFormInitial {
  categoryKey: string;
  title: string;
  subject: string;
  issuer: string;
  issuedOn: string;
  expiresOn: string;
  alertsEnabled: boolean;
  alertDays: number[];
  hasNumber: boolean;
  archived: boolean;
}

export type PaperFormLabels = Pick<
  PaperLabels,
  | "category"
  | "selectCategory"
  | "title"
  | "titleHelp"
  | "subject"
  | "subjectHelp"
  | "issuer"
  | "issuerHelp"
  | "issuedOn"
  | "expiresOn"
  | "documentNumber"
  | "numberHint"
  | "removeNumber"
  | "leaveEmptyNumber"
  | "alerts"
  | "createEventForExpiry"
  | "alertDaysLegend"
  | "alertDaysHelp"
  | "alertDaysPresets"
  | "alertDaysInput"
  | "alertDaysAdd"
  | "alertDaysRemoveTemplate"
  | "alertDaysDayTemplate"
  | "alertDaysErrors"
  | "createDocument"
  | "saveChanges"
  | "filesNotice"
  | "cancel"
  | "errors"
  | "searchCategories"
  | "unsavedChanges"
  | "saving"
>;

function boolAttr(value: boolean): true | undefined {
  return value || undefined;
}

function submitLabel(
  mode: "create" | "edit",
  pending: boolean,
  labels: PaperFormLabels,
): string {
  if (pending) return labels.saving;
  return mode === "create" ? labels.createDocument : labels.saveChanges;
}

function isDirty(
  edited: boolean,
  expiresOn: string,
  initial: PaperFormInitial,
  alertsEnabled: boolean,
): boolean {
  return (
    edited ||
    expiresOn !== initial.expiresOn ||
    alertsEnabled !== initial.alertsEnabled
  );
}

function CategoryField({
  initial,
  groups,
  categories,
  labels,
  invalid,
}: {
  initial: PaperFormInitial;
  groups: readonly DocumentFilterOption[];
  categories: readonly DocumentCategoryFilterOption[];
  labels: PaperFormLabels;
  invalid?: boolean;
}) {
  return (
    <div aria-invalid={invalid || undefined} aria-describedby={invalid ? "paper-form-error" : undefined}>
      <CategoryChoices
        name="category_key"
        legend={labels.category}
        groups={groups}
        categories={categories}
        defaultValue={initial.categoryKey}
        searchLabel={labels.searchCategories}
      />
    </div>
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
  alertDays,
  labels,
}: {
  checked: boolean;
  onToggle: (checked: boolean) => void;
  alertDays: number[];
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
      {checked ? (
        <AlertDaysField
          initial={alertDays}
          labels={{
            legend: labels.alertDaysLegend,
            help: labels.alertDaysHelp,
            presets: labels.alertDaysPresets,
            inputLabel: labels.alertDaysInput,
            add: labels.alertDaysAdd,
            removeTemplate: labels.alertDaysRemoveTemplate,
            dayTemplate: labels.alertDaysDayTemplate,
            errors: labels.alertDaysErrors,
          }}
        />
      ) : null}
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
  eventLinkAvailable,
  labels,
  cancelHref,
}: {
  mode: "create" | "edit";
  documentId?: string;
  initial: PaperFormInitial;
  groups: readonly DocumentFilterOption[];
  categories: readonly DocumentCategoryFilterOption[];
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
  const [dirtyTitle, setDirtyTitle] = useState(false);
  const submitting = useRef(false);
  const showAlerts =
    eventLinkAvailable && expiresOn.trim().length > 0 && !initial.archived;
  const dirty = isDirty(dirtyTitle, expiresOn, initial, alertsEnabled);
  const confirmLeave = useUnsavedChanges(dirty && !pending, labels.unsavedChanges);
  const failed = state.status === "error";

  useEffect(() => {
    if (!pending) submitting.current = false;
  }, [pending, state]);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    if (pending || submitting.current) {
      event.preventDefault();
      return;
    }
    submitting.current = true;
  }

  return (
    <form
      action={formAction}
      onSubmit={handleSubmit}
      onChange={() => setDirtyTitle(true)}
      className="app-doc-form"
      data-document-form={mode}
    >
      {documentId ? <input type="hidden" name="document" value={documentId} /> : null}
      <p data-files-notice="true" className="app-member-note">
        {labels.filesNotice}
      </p>

      <CategoryField
        initial={initial}
        groups={groups}
        categories={categories}
        labels={labels}
        invalid={failed}
      />

      <label className="app-field">
        <span className="app-field-label">{labels.title}</span>
        <input
          name="title"
          type="text"
          maxLength={120}
          defaultValue={initial.title}
          aria-invalid={boolAttr(failed)}
          aria-describedby="paper-title-help"
          className="app-input"
          onChange={(event) => {
            if (event.target.value !== initial.title) setDirtyTitle(true);
          }}
        />
        <span id="paper-title-help" className="app-member-note">
          {labels.titleHelp}
        </span>
      </label>

      <label className="app-field">
        <span className="app-field-label">{labels.subject}</span>
        <input
          name="subject"
          type="text"
          maxLength={60}
          defaultValue={initial.subject}
          aria-describedby="paper-subject-help"
          className="app-input"
        />
        <span id="paper-subject-help" className="app-member-note">
          {labels.subjectHelp}
        </span>
      </label>

      <label className="app-field">
        <span className="app-field-label">{labels.issuer}</span>
        <input
          name="issuer"
          type="text"
          maxLength={80}
          defaultValue={initial.issuer}
          aria-describedby="paper-issuer-help"
          className="app-input"
        />
        <span id="paper-issuer-help" className="app-member-note">
          {labels.issuerHelp}
        </span>
      </label>

      <NumberSection mode={mode} hasNumber={initial.hasNumber} labels={labels} />
      <DatesFields
        initial={initial}
        expiresOn={expiresOn}
        onExpiresChange={setExpiresOn}
        labels={labels}
      />

      {showAlerts ? (
        <AlertsSection
          checked={alertsEnabled}
          onToggle={setAlertsEnabled}
          alertDays={initial.alertDays}
          labels={labels}
        />
      ) : null}

      {failed ? (
        <p
          id="paper-form-error"
          role="alert"
          className="app-form-error app-form-error--dock"
          data-form-error-dock="true"
        >
          {paperFailureText(state.failure, labels.errors)}
        </p>
      ) : null}

      <ActionDock>
        <ActionDockStart>
          <Link
            className="app-btn app-btn--text"
            href={cancelHref}
            aria-disabled={boolAttr(pending)}
            onClick={(event) => {
              if (pending || !confirmLeave()) event.preventDefault();
            }}
          >
            {labels.cancel}
          </Link>
        </ActionDockStart>
        <ActionDockActions>
          <button
            type="submit"
            className="app-btn app-btn--primary"
            disabled={pending}
            aria-busy={boolAttr(pending)}
          >
            {submitLabel(mode, pending, labels)}
          </button>
        </ActionDockActions>
      </ActionDock>
    </form>
  );
}
