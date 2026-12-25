// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { documentListCatalogueOptions, appDocumentListLabels } from "@/lib/document-expiry";
import { DocumentListFilters } from "./document-list-filters";

const LABELS = appDocumentListLabels((text) => text);
const CATALOGUE = documentListCatalogueOptions("en");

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

describe("PWA DocumentListFilters", () => {
  it("shows the active count, clear link and collapses advanced filters behind Filters (n)", () => {
    act(() => {
      root.render(
        <DocumentListFilters
          action="/app/papers"
          labels={LABELS}
          groups={CATALOGUE.groups}
          categories={CATALOGUE.categories}
          value={{ state: "pending", expiry_status: "due_7" }}
        />,
      );
    });

    const summary = container.querySelector<HTMLButtonElement>(
      ".app-doc-filters__summary",
    )!;
    expect(summary.textContent).toContain("Filters (2)");
    expect(summary.getAttribute("aria-expanded")).toBe("false");
    const panel = container.querySelector<HTMLElement>(".app-doc-filters__panel")!;
    expect(panel.getAttribute("data-open")).toBe("false");
    const clear = container.querySelector<HTMLAnchorElement>(
      ".app-doc-filters__clear",
    )!;
    expect(clear.getAttribute("href")).toBe("/app/papers?view=all");

    act(() => summary.click());
    expect(summary.getAttribute("aria-expanded")).toBe("true");
    expect(panel.getAttribute("data-open")).toBe("true");
  });

  it("keeps the search always visible and auto-submits when a select changes", () => {
    let submitted = 0;
    act(() => {
      root.render(
        <DocumentListFilters
          action="/app/papers"
          labels={LABELS}
          groups={CATALOGUE.groups}
          categories={CATALOGUE.categories}
        />,
      );
    });
    const form = container.querySelector<HTMLFormElement>("form")!;
    form.requestSubmit = () => {
      submitted += 1;
    };
    const search = container.querySelector<HTMLInputElement>('input[name="q"]')!;
    expect(search).not.toBeNull();
    const state = container.querySelector<HTMLSelectElement>('select[name="state"]')!;
    act(() => {
      state.value = "pending";
      state.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(submitted).toBe(1);
  });
});
