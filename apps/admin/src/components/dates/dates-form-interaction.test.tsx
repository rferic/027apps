// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  EventTimeFields,
  type EventTimeLabels,
} from "@027apps/dates/admin/components/event-time-fields";
import {
  ReminderRows,
  type ReminderLabels,
} from "@027apps/dates/admin/components/reminder-rows";

const TIME_LABELS: EventTimeLabels = {
  time: "Time",
  allDayEvent: "All day event",
  atATime: "At a time",
  timeRange: "Time range",
  startsOn: "Starts on",
  endsOnOptional: "Ends on (optional)",
  startDate: "Start date",
  startTime: "Start time",
  endDate: "End date",
  endTime: "End time",
};

const REMINDER_LABELS: ReminderLabels = {
  reminders: "Reminders",
  reminderN: "Reminder {n}",
  unit: "Unit",
  days: "Days",
  hours: "Hours",
  remove: "Remove",
  removeReminderN: "Remove reminder {n}",
  addReminder: "Add reminder",
  empty: "No reminders.",
  maxRemindersNote: "At most 2 reminders.",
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

function changeSelect(select: HTMLSelectElement, value: string) {
  act(() => {
    select.value = value;
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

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

function button(text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent?.trim() === text,
  );
  if (!found) throw new Error(`button not found: ${text}`);
  return found;
}

describe("EventTimeFields", () => {
  it("shows only the fields of the selected time shape and updates live", () => {
    act(() =>
      root.render(
        <EventTimeFields
          initialShape="all_day"
          initialValues={{
            startsOn: "2026-04-12",
            endsOn: "2026-04-14",
            startsDate: "",
            startsTime: "",
            endsDate: "",
            endsTime: "",
          }}
          labels={TIME_LABELS}
        />,
      ),
    );
    expect(container.querySelector('input[name="startsOn"]')).not.toBeNull();
    expect(container.querySelector('input[name="endsOn"]')).not.toBeNull();
    expect(container.querySelector('input[name="startsDate"]')).toBeNull();
    expect(container.querySelector('input[name="endsDate"]')).toBeNull();

    setInputValue(container.querySelector<HTMLInputElement>('input[name="startsOn"]')!, "2026-06-01");
    const select = container.querySelector<HTMLSelectElement>('select[name="timeShape"]')!;
    changeSelect(select, "timed");
    expect(container.querySelector('input[name="startsOn"]')).toBeNull();
    expect(container.querySelector('input[name="endsOn"]')).toBeNull();
    expect(container.querySelector('input[name="startsDate"]')).not.toBeNull();
    expect(container.querySelector('input[name="startsTime"]')).not.toBeNull();
    expect(container.querySelector('input[name="endsDate"]')).toBeNull();
    expect(container.querySelector('input[name="endsTime"]')).toBeNull();

    changeSelect(select, "range");
    expect(container.querySelector('input[name="endsDate"]')).not.toBeNull();
    expect(container.querySelector('input[name="endsTime"]')).not.toBeNull();

    // Switching back restores what the user had typed in the all-day fields.
    changeSelect(select, "all_day");
    expect(container.querySelector('input[name="startsOn"]')).not.toBeNull();
    expect(container.querySelector<HTMLInputElement>('input[name="startsOn"]')!.value).toBe(
      "2026-06-01",
    );
    expect(container.querySelector('input[name="startsDate"]')).toBeNull();
  });
});

describe("ReminderRows", () => {
  it("lists existing reminders, adds up to the maximum and removes rows", () => {
    act(() =>
      root.render(
        <form>
          <ReminderRows
            reminders={[{ value: 2, unit: "days" }]}
            maxReminders={2}
            defaultReminderValue={1}
            defaultReminderUnit="days"
            labels={REMINDER_LABELS}
          />
        </form>,
      ),
    );
    expect(container.textContent).toContain("Reminder 1");
    expect(container.textContent).toContain("At most 2 reminders.");
    expect(container.querySelectorAll('input[name="reminder_value"]')).toHaveLength(1);
    expect(container.querySelector<HTMLInputElement>('input[name="reminder_value"]')!.value).toBe(
      "2",
    );
    expect(container.querySelector('select[name="reminder_unit"]')).not.toBeNull();
    expect(button("Add reminder").disabled).toBe(false);

    act(() => button("Add reminder").click());
    const values = container.querySelectorAll<HTMLInputElement>('input[name="reminder_value"]');
    expect(values).toHaveLength(2);
    expect(values[1]!.value).toBe("1");
    expect(container.textContent).toContain("Reminder 2");
    expect(button("Add reminder").disabled).toBe(true);

    let data = new FormData(container.querySelector("form")!);
    expect(data.getAll("reminder_value")).toEqual(["2", "1"]);
    expect(data.getAll("reminder_unit")).toEqual(["days", "days"]);

    act(() => button("Remove").click());
    expect(container.querySelectorAll('input[name="reminder_value"]')).toHaveLength(1);
    expect(container.querySelector<HTMLInputElement>('input[name="reminder_value"]')!.value).toBe(
      "1",
    );
    expect(button("Add reminder").disabled).toBe(false);
    data = new FormData(container.querySelector("form")!);
    expect(data.getAll("reminder_value")).toEqual(["1"]);
    expect(data.getAll("reminder_unit")).toEqual(["days"]);
  });
});
