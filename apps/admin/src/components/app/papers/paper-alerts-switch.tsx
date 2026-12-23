"use client";

import { useActionState, useState } from "react";
import {
  setPaperAlertsAction,
  type PaperActionState,
} from "@/app/app/papers/actions";
import { AlertDaysField } from "@027apps/papers/admin/components/alert-days-field";
import { paperFailureText, type PaperLabels } from "@/lib/app/papers-labels";

const INITIAL_STATE: PaperActionState = { status: "idle" };

export type PaperAlertsSwitchLabels = Pick<
  PaperLabels,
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
  | "save"
  | "errors"
>;

/**
 * The per-document alerts switch shown only when the document has an expiry
 * date, is not archived and the event port is available. Saving turns the
 * linked event on or off through the same use case as the API; on a dismissed
 * link saving recreates it.
 */
export function PaperAlertsSwitch({
  documentId,
  enabled,
  alertDays,
  status,
  statusLabel,
  labels,
}: {
  documentId: string;
  enabled: boolean;
  alertDays: number[];
  status: string;
  statusLabel: string;
  labels: PaperAlertsSwitchLabels;
}) {
  const [state, formAction, pending] = useActionState(
    setPaperAlertsAction,
    INITIAL_STATE,
  );
  const [checked, setChecked] = useState(enabled);

  return (
    <form action={formAction} data-alerts-switch="true" className="app-doc-alerts">
      <input type="hidden" name="document" value={documentId} />
      <input type="hidden" name="alerts_field" value="1" />
      <label className="app-check">
        <input
          type="checkbox"
          name="alerts_enabled"
          value="true"
          checked={checked}
          onChange={(event) => setChecked(event.target.checked)}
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
      <p data-link-status={status} className="app-member-note">
        {statusLabel}
      </p>
      {state.status === "error" ? (
        <p role="alert" className="app-form-error">
          {paperFailureText(state.failure, labels.errors)}
        </p>
      ) : null}
      <button type="submit" className="app-btn app-btn--ghost" disabled={pending}>
        {labels.save}
      </button>
    </form>
  );
}
