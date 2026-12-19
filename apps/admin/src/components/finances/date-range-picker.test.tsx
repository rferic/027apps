// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DateRangePicker, type DateRangePickerLabels } from "./date-range-picker";

const labels: DateRangePickerLabels = {
  dateRange: "Date range",
  selectDateRange: "Select date range",
  clearDates: "Clear dates",
  previousMonth: "Previous month",
  nextMonth: "Next month",
  close: "Close",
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

describe("DateRangePicker", () => {
  it("opens a calendar, selects a range and clears it", () => {
    const onChange = vi.fn();
    function Harness() {
      const [state, setState] = useState({ from: "", to: "" });
      return (
        <DateRangePicker
          value={state}
          onChange={(next) => {
            onChange(next);
            setState(next);
          }}
          locale="en"
          labels={labels}
          testId="test-range"
        />
      );
    }
    act(() => root.render(<Harness />));
    expect(container.textContent).toContain("Select date range");
    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="test-range-trigger"]')!.click();
    });
    expect(container.querySelector('[data-testid="test-range-calendar"]')).not.toBeNull();
    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="test-range-previous-month"]')!.click();
    });
    const day = container.querySelector<HTMLButtonElement>(
      '[data-testid^="test-range-day-"]',
    )!;
    const firstIso = day.getAttribute("data-testid")!.replace("test-range-day-", "");
    act(() => day.click());
    expect(onChange).toHaveBeenLastCalledWith({ from: firstIso, to: "" });
    const second = container.querySelector<HTMLButtonElement>(
      `[data-testid="test-range-day-${firstIso.slice(0, 8)}${String(Number(firstIso.slice(8)) + 1).padStart(2, "0")}"]`,
    )!;
    act(() => second.click());
    expect(onChange).toHaveBeenLastCalledWith({
      from: firstIso,
      to: second.getAttribute("data-testid")!.replace("test-range-day-", ""),
    });
    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="test-range-trigger"]')!.click();
    });
    act(() => {
      container.querySelector<HTMLButtonElement>('[data-testid="test-range-clear"]')!.click();
    });
    expect(onChange).toHaveBeenLastCalledWith({ from: "", to: "" });
  });
});
