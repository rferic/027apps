// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { paperLabels } from "@/lib/app/papers-labels";

const actions = vi.hoisted(() => ({
  archiveDocumentAction: vi.fn(),
  deleteDocumentAction: vi.fn(),
  renewDocumentAction: vi.fn(),
}));

vi.mock("@/app/app/papers/actions", () => actions);

import { PaperDetailActions } from "./paper-detail-actions";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const LABELS = paperLabels((text) => text);
const DOCUMENT = "11111111-1111-4111-8111-111111111111";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  actions.archiveDocumentAction.mockReset();
  actions.deleteDocumentAction.mockReset();
  actions.renewDocumentAction.mockReset();
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function render(state?: "pending" | "in_progress" | "renewed", archived = false) {
  act(() =>
    root.render(
      <PaperDetailActions
        documentId={DOCUMENT}
        state={state ?? "pending"}
        expiresOn="2030-01-01"
        archived={archived}
        labels={LABELS}
      />,
    ),
  );
}

function button(text: string): HTMLButtonElement {
  const found = [...container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent?.trim() === text,
  );
  if (!found) throw new Error(`button not found: ${text}`);
  return found;
}

describe("PaperDetailActions status banners", () => {
  it("announces a completed archive with role=status", async () => {
    actions.archiveDocumentAction.mockResolvedValue({ status: "success", outcome: "archived" });
    render();
    const form = button("Archive").closest("form")!;
    await act(async () => {
      form.requestSubmit();
    });
    await flush();
    const status = container.querySelector('[role="status"][data-paper-action-status="true"]');
    expect(status?.textContent).toBe("Document archived");
  });

  it("announces renewal outcomes with role=status", async () => {
    actions.renewDocumentAction.mockResolvedValue({
      status: "success",
      outcome: "renewal_finished",
    });
    render("in_progress");
    const form = container.querySelector<HTMLFormElement>('form[id^="paper-renew-"]')!;
    const expiry = form.querySelector<HTMLInputElement>('input[name="expires_on"]')!;
    const setter = Object.getOwnPropertyDescriptor(
      window.HTMLInputElement.prototype,
      "value",
    )?.set;
    act(() => {
      setter?.call(expiry, "2035-01-01");
      expiry.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await act(async () => {
      form.requestSubmit();
    });
    await flush();
    const status = container.querySelector('[role="status"][data-paper-action-status="true"]');
    expect(status?.textContent).toBe("Renewal completed");
  });
});
