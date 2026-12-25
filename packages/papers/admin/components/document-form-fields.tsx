"use client";

import { useState } from "react";
import { DOCUMENT_NUMBER_MAX_LENGTH } from "../../src/numbers";
import { AlertDaysField, type AlertDaysLabels } from "./alert-days-field";
import { FIELD, INPUT } from "./helpers";

/**
 * Panel expiry date and alerts block: the alerts switch only appears once a
 * date is present (and the event port is available), and the reminder-days
 * editor only while the switch is on. The date itself is controlled so
 * clearing it hides the alerts branch and turns the switch off; server
 * validation stays the source of truth.
 */
export function DocumentAlertsFields({
  initialExpiresOn,
  initialAlertsEnabled,
  initialAlertDays,
  alertsAvailable,
  labels,
}: {
  initialExpiresOn: string;
  initialAlertsEnabled: boolean;
  initialAlertDays: readonly number[];
  alertsAvailable: boolean;
  labels: {
    expiresOn: string;
    alerts: string;
    alertsHelp: string;
    alertDays: AlertDaysLabels;
  };
}) {
  const [expiresOn, setExpiresOn] = useState(initialExpiresOn);
  const [alertsEnabled, setAlertsEnabled] = useState(initialAlertsEnabled);
  const canOfferAlerts = alertsAvailable && expiresOn.trim().length > 0;

  return (
    <>
      <label className={FIELD}>
        <span>{labels.expiresOn}</span>
        <input
          type="date"
          name="expires_on"
          value={expiresOn}
          data-expires-on="true"
          onChange={(event) => {
            const next = event.target.value;
            setExpiresOn(next);
            if (next.trim().length === 0) setAlertsEnabled(false);
          }}
          className={INPUT}
        />
      </label>
      {canOfferAlerts ? (
        <div data-alerts-switch="true" className="flex flex-col gap-1">
          <input type="hidden" name="alerts_field" value="1" />
          <label className="flex items-center gap-2 text-xs font-semibold">
            <input
              type="checkbox"
              name="alerts_enabled"
              value="true"
              checked={alertsEnabled}
              onChange={(event) => setAlertsEnabled(event.target.checked)}
            />
            {labels.alerts}
          </label>
          <span className="text-[11px] text-muted-foreground">{labels.alertsHelp}</span>
          {alertsEnabled ? (
            <AlertDaysField initial={initialAlertDays} labels={labels.alertDays} />
          ) : null}
        </div>
      ) : null}
    </>
  );
}

/**
 * Renewal fields of the panel detail: the new expiry date and the number
 * question with a real radio group. The new number input only exists while
 * "Change the number" is selected, so a keep-submit never carries a stray
 * replacement number.
 */
export function DocumentRenewalFields({
  labels,
}: {
  labels: {
    expiresOn: string;
    numberQuestion: string;
    keepNumber: string;
    changeNumber: string;
    newNumber: string;
    newNumberHistory: string;
  };
}) {
  const [numberMode, setNumberMode] = useState<"keep" | "change">("keep");

  return (
    <>
      <label className={FIELD}>
        {labels.expiresOn}
        <input type="date" name="expires_on" required className={INPUT} />
      </label>
      <fieldset className="flex min-w-56 flex-col gap-1 text-xs" data-renewal-fields="true">
        <legend className="text-xs font-semibold">{labels.numberQuestion}</legend>
        <label className="flex items-center gap-2">
          <input
            type="radio"
            name="number_mode"
            value="keep"
            checked={numberMode === "keep"}
            onChange={() => setNumberMode("keep")}
          />
          <span>{labels.keepNumber}</span>
        </label>
        <label className="flex items-center gap-2">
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
          <label className={FIELD}>
            {labels.newNumber}
            <input
              type="text"
              name="number"
              maxLength={DOCUMENT_NUMBER_MAX_LENGTH}
              autoComplete="off"
              spellCheck={false}
              required
              data-renewal-number="true"
              className={INPUT}
            />
            <span className="text-[11px] font-normal text-muted-foreground">
              {labels.newNumberHistory}
            </span>
          </label>
        ) : null}
      </fieldset>
    </>
  );
}
