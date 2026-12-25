// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  DocumentAlertsFields,
  DocumentRenewalFields,
} from "@027apps/papers/admin/components/document-form-fields";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ALERT_LABELS = {
  legend: "Days before expiry",
  help: "Choose the days.",
  presets: "Quick presets",
  inputLabel: "Days before",
  add: "Add reminder",
  removeTemplate: "Remove {days}",
  dayTemplate: "Days before: {days}",
  errors: {
    range: "Enter a whole number from 1 to 365.",
    duplicate: "That reminder is already added.",
    max: "You can add up to 10 reminders.",
  },
};

const ALERTS_LABELS = {
  expiresOn: "Expires on",
  alerts: "Alerts",
  alertsHelp: "Turn on alerts so Dates reminds you before expiry.",
  alertDays: ALERT_LABELS,
};

const RENEWAL_LABELS = {
  expiresOn: "New expiry date",
  numberQuestion: "Does the number change?",
  keepNumber: "Keep the same number (•••• 1234)",
  changeNumber: "Change the number",
  newNumber: "New number",
  newNumberHistory: "The current number will be saved in the history.",
};

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function setInputValue(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLInputElement.prototype,
    "value",
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("Panel DocumentAlertsFields", () => {
  it("reveals the alerts switch with a date and the reminder editor only while alerts are on", () => {
    act(() =>
      root.render(
        <form>
          <DocumentAlertsFields
            initialExpiresOn=""
            initialAlertsEnabled={false}
            initialAlertDays={[60, 30, 7]}
            alertsAvailable
            labels={ALERTS_LABELS}
          />
        </form>,
      ),
    );
    expect(container.querySelector('input[name="expires_on"]')).not.toBeNull();
    expect(container.querySelector('[data-alerts-switch="true"]')).toBeNull();
    expect(container.querySelector('input[name="alert_days"]')).toBeNull();

    const date = container.querySelector<HTMLInputElement>('input[name="expires_on"]')!;
    setInputValue(date, "2030-01-01");
    expect(container.querySelector('[data-alerts-switch="true"]')).not.toBeNull();
    expect(container.querySelector('input[name="alerts_field"]')).not.toBeNull();
    expect(container.querySelector('input[name="alerts_enabled"]')).not.toBeNull();
    expect(container.querySelector('[data-alert-days="true"]')).toBeNull();

    const alerts = container.querySelector<HTMLInputElement>('input[name="alerts_enabled"]')!;
    act(() => alerts.click());
    expect(container.querySelector('[data-alert-days="true"]')).not.toBeNull();
    expect(container.querySelector('input[name="alert_days"]')).not.toBeNull();
    expect(container.querySelector('input[name="alert_days"]')?.getAttribute("value")).toBe(
      "60,30,7",
    );

    act(() => alerts.click());
    expect(container.querySelector('[data-alert-days="true"]')).toBeNull();

    setInputValue(date, "");
    expect(container.querySelector('[data-alerts-switch="true"]')).toBeNull();
  });

  it("never offers alerts without the event port", () => {
    act(() =>
      root.render(
        <DocumentAlertsFields
          initialExpiresOn="2030-01-01"
          initialAlertsEnabled
          initialAlertDays={[60, 30, 7]}
          alertsAvailable={false}
          labels={ALERTS_LABELS}
        />,
      ),
    );
    expect(container.querySelector('[data-alerts-switch="true"]')).toBeNull();
    expect(container.querySelector('input[name="alerts_enabled"]')).toBeNull();
    expect(container.querySelector('input[name="alert_days"]')).toBeNull();
  });
});

describe("Panel DocumentRenewalFields", () => {
  it("only shows the new number input while Change the number is selected", () => {
    act(() =>
      root.render(
        <form>
          <DocumentRenewalFields labels={RENEWAL_LABELS} />
        </form>,
      ),
    );
    const keep = container.querySelector<HTMLInputElement>(
      'input[name="number_mode"][value="keep"]',
    )!;
    const change = container.querySelector<HTMLInputElement>(
      'input[name="number_mode"][value="change"]',
    )!;
    expect(keep.checked).toBe(true);
    expect(container.querySelector('input[name="number"]')).toBeNull();
    expect(container.querySelector('input[name="expires_on"]')).not.toBeNull();

    act(() => change.click());
    expect(change.checked).toBe(true);
    expect(container.querySelector('input[name="number"]')).not.toBeNull();

    act(() => keep.click());
    expect(keep.checked).toBe(true);
    expect(container.querySelector('input[name="number"]')).toBeNull();
  });
});
