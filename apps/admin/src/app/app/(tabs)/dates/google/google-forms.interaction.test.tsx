// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DisconnectForm } from "./google-forms";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LABELS = {
  disconnect: "Disconnect Google Calendar",
  disconnecting: "Disconnecting…",
  confirmTitle: "Disconnect Google Calendar?",
  confirmBody: "Your synced events stay in Dates, and sync stops until you connect again.",
  cancel: "Cancel",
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

describe("DisconnectForm", () => {
  it("asks for confirmation before submitting the disconnect action", async () => {
    const action = vi.fn(async () => {});
    act(() =>
      root.render(<DisconnectForm action={action} labels={LABELS} />),
    );
    const form = container.querySelector<HTMLFormElement>(
      '[data-google-disconnect-form="true"]',
    )!;
    act(() => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    expect(action).not.toHaveBeenCalled();
    const dialog = container.querySelector<HTMLDialogElement>("dialog")!;
    expect(dialog.hasAttribute("open")).toBe(true);
    expect(dialog.textContent).toContain(LABELS.confirmTitle);
    expect(dialog.textContent).toContain(LABELS.confirmBody);

    const confirm = [...dialog.querySelectorAll<HTMLButtonElement>("button")].find(
      (button) => button.textContent?.trim() === LABELS.disconnect,
    )!;
    await act(async () => {
      confirm.click();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("does not submit when the confirmation is cancelled", () => {
    const action = vi.fn(async () => {});
    act(() =>
      root.render(<DisconnectForm action={action} labels={LABELS} />),
    );
    const form = container.querySelector<HTMLFormElement>(
      '[data-google-disconnect-form="true"]',
    )!;
    act(() => {
      form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    const cancel = [...container.querySelectorAll<HTMLButtonElement>("dialog button")].find(
      (button) => button.textContent?.trim() === LABELS.cancel,
    )!;
    act(() => cancel.click());
    expect(action).not.toHaveBeenCalled();
  });
});
