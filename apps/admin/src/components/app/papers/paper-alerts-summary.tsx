import type { PaperLabels } from "@/lib/app/papers-labels";

export type PaperAlertsSummaryLabels = Pick<
  PaperLabels,
  | "alerts"
  | "alertsOn"
  | "alertsOff"
  | "createEventForExpiry"
  | "reminders"
  | "reminderDayTemplate"
  | "reminderDaySingle"
  | "dismissedHint"
>;

/**
 * Read-only summary of a document's alerts on the detail screen: whether the
 * expiry notice is on or off, the helper explaining alerts and reminders, the
 * configured reminder days as chips when alerts are on, and the link state.
 * Editing the switch and the days lives only in the create/edit form.
 */
export function PaperAlertsSummary({
  enabled,
  alertDays,
  status,
  statusLabel,
  labels,
}: {
  enabled: boolean;
  alertDays: readonly number[];
  status: string;
  statusLabel: string;
  labels: PaperAlertsSummaryLabels;
}) {
  const showStatus = status !== "offered" && statusLabel.trim().length > 0;
  return (
    <section
      data-alerts-summary="true"
      aria-label={labels.alerts}
      className="app-doc-alerts"
    >
      <p className="app-field-label">{labels.alerts}</p>
      <p data-alerts-state={enabled ? "on" : "off"} className="app-doc-alerts-state">
        {enabled ? labels.alertsOn : labels.alertsOff}
      </p>
      <p className="app-member-note">{labels.createEventForExpiry}</p>
      {enabled ? (
        <div data-alert-reminders="true" className="app-doc-alerts-reminders">
          <span className="app-field-label">{labels.reminders}</span>
          <ul className="app-doc-alerts-days">
            {alertDays.map((day) => (
              <li key={day} data-alert-reminder={day} className="app-doc-chip">
                {day === 1
                  ? labels.reminderDaySingle
                  : labels.reminderDayTemplate.replace("{days}", String(day))}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {status === "dismissed" ? (
        <p data-dismissed-hint="true" className="app-member-note">
          {labels.dismissedHint}
        </p>
      ) : null}
      {showStatus ? (
        <p data-link-status={status} className="app-member-note">
          {statusLabel}
        </p>
      ) : null}
    </section>
  );
}
