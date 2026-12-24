// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { AlertDaysField, type AlertDaysLabels } from "@027apps/papers/admin/components/alert-days-field";

const LABELS: AlertDaysLabels = {
  legend: "Days before expiry",
  help: "Choose the days before expiry.",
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

function render() {
  act(() => {
    root.render(<AlertDaysField initial={[60, 30, 7]} labels={LABELS} />);
  });
}

function changeInput(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  act(() => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

describe("AlertDaysField", () => {
  it("keeps an invalid custom value so the person can correct it", () => {
    render();
    const input = container.querySelector<HTMLInputElement>(
      '[data-alert-day-input="true"]',
    )!;
    changeInput(input, "999");
    act(() => {
      container
        .querySelector<HTMLButtonElement>('[data-alert-day-add="true"]')
        ?.click();
    });

    expect(container.textContent).toContain("Enter a whole number from 1 to 365.");
    expect(input.value).toBe("999");
  });

  it("clears the input only after a valid day is added", () => {
    render();
    const input = container.querySelector<HTMLInputElement>(
      '[data-alert-day-input="true"]',
    )!;
    changeInput(input, "14");
    act(() => {
      container
        .querySelector<HTMLButtonElement>('[data-alert-day-add="true"]')
        ?.click();
    });

    expect(input.value).toBe("");
    expect(container.querySelector('[data-alert-day="14"]')).not.toBeNull();
  });

  it("gives remove controls a 44 px target", () => {
    render();
    const remove = container.querySelector<HTMLButtonElement>(
      '[data-alert-day-remove="60"]',
    )!;
    expect(remove.className).toContain("min-h-11");
    expect(remove.className).toContain("min-w-11");
  });
});
