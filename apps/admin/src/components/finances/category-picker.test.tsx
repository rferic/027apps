// @vitest-environment jsdom
import { act, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import { financesClassificationLabels } from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { FinancesCategoryPicker } from "./category-picker";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const catalogue = localizedCatalogue("es");
const labels = financesClassificationLabels(pwaTranslator("es"));

let container: HTMLDivElement | null = null;
let root: Root | null = null;
let selected: string | null = null;
let changes: Array<string | null> = [];

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

beforeEach(() => {
  selected = null;
  changes = [];
});

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  document.body.innerHTML = "";
});

function Harness({
  initial,
  variant,
}: {
  initial: string | null;
  variant?: "panel" | "pwa";
}) {
  const [value, setValue] = useState<string | null>(initial);
  return (
    <FinancesCategoryPicker
      id="picker-category"
      value={value}
      catalogue={catalogue}
      labels={{
        category: labels.category,
        noCategory: labels.noCategory,
        searchPlaceholder: labels.categorySearch,
        searchEmpty: labels.categorySearchEmpty,
        clearSearch: labels.clearSearch,
      }}
      variant={variant}
      onChange={(next) => {
        setValue(next);
        selected = next;
        changes.push(next);
      }}
    />
  );
}

function render(element: ReactElement) {
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
  act(() => {
    root?.render(element);
  });
}

function byTestId(id: string): HTMLElement | null {
  return container?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;
}

function click(element: Element | null) {
  expect(element, "click target").not.toBeNull();
  act(() => {
    element!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function typeInto(input: HTMLInputElement | null, value: string) {
  expect(input, "search input").not.toBeNull();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input!, value);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function keyDown(element: Element | null, key: string) {
  expect(element, "key target").not.toBeNull();
  act(() => {
    element!.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
}

describe("FinancesCategoryPicker", () => {
  it("shows a visible uncategorised warning and a searchable grouped dialog with icons and colours", () => {
    render(<Harness initial={null} variant="panel" />);
    const trigger = byTestId("picker-category-trigger")!;
    expect(trigger.getAttribute("role")).toBe("combobox");
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(trigger.getAttribute("data-uncategorised")).toBe("true");
    expect(trigger.textContent).toContain("Sin categoría");

    click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    const dialog = byTestId("picker-category-dialog")!;
    expect(dialog).not.toBeNull();
    const search = byTestId("picker-category-search") as HTMLInputElement;
    expect(search.getAttribute("placeholder")).toBe("Buscar categoría…");
    expect(document.activeElement).toBe(search);
    expect(dialog.querySelector('[role="listbox"]')).not.toBeNull();
    const groceries = byTestId("picker-category-option-food.groceries")!;
    expect(groceries.getAttribute("role")).toBe("option");
    expect(groceries.textContent).toContain("Supermercado");
    expect(groceries.querySelector('[data-icon="shopping-cart"]')).not.toBeNull();
    expect(groceries.querySelector('[data-color-slot="amber"]')).not.toBeNull();

    click(groceries);
    expect(byTestId("picker-category-dialog")).toBeNull();
    expect(selected).toBe("food.groceries");
    expect(trigger.getAttribute("data-color-slot")).toBe("amber");
    expect(trigger.textContent).toContain("Supermercado");
    expect(trigger.querySelector('[data-icon="shopping-cart"]')).not.toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("filters accent- and case-insensitively, hides empty groups and shows the empty message", () => {
    render(<Harness initial="food.groceries" variant="pwa" />);
    click(byTestId("picker-category-trigger"));
    const search = byTestId("picker-category-search") as HTMLInputElement;

    typeInto(search, "formacion");
    expect(byTestId("picker-category-option-trabajo.training")).not.toBeNull();
    expect(byTestId("picker-category-option-food.groceries")).toBeNull();
    expect(byTestId("picker-category-option-none")).not.toBeNull();

    typeInto(search, "ALIMENTACION");
    expect(byTestId("picker-category-option-food.groceries")).not.toBeNull();
    expect(byTestId("picker-category-option-trabajo.training")).toBeNull();

    typeInto(search, "zzz");
    expect(byTestId("picker-category-empty")?.textContent).toContain("Sin resultados.");
    expect(byTestId("picker-category-option-food.groceries")).toBeNull();

    click(byTestId("picker-category-search-clear"));
    expect((byTestId("picker-category-search") as HTMLInputElement).value).toBe("");
    expect(byTestId("picker-category-option-food.groceries")).not.toBeNull();
    expect(byTestId("picker-category-empty")).toBeNull();
    expect(byTestId("picker-category-search-clear")).toBeNull();
  });

  it("moves the active option with arrows, selects with Enter and closes with Escape without changing", () => {
    render(<Harness initial={null} variant="panel" />);
    click(byTestId("picker-category-trigger"));
    let search = byTestId("picker-category-search") as HTMLInputElement;

    typeInto(search, "formacion");
    expect(search.getAttribute("aria-activedescendant")).toBe("picker-category-option-trabajo-training");
    keyDown(search, "ArrowDown");
    expect(search.getAttribute("aria-activedescendant")).toBe("picker-category-option-none");
    keyDown(search, "ArrowUp");
    expect(search.getAttribute("aria-activedescendant")).toBe("picker-category-option-trabajo-training");
    keyDown(search, "Enter");
    expect(byTestId("picker-category-dialog")).toBeNull();
    expect(selected).toBe("trabajo.training");
    expect(byTestId("picker-category-trigger")?.textContent).toContain("Formación");

    click(byTestId("picker-category-trigger"));
    search = byTestId("picker-category-search") as HTMLInputElement;
    typeInto(search, "formacion");
    keyDown(search, "Escape");
    expect(byTestId("picker-category-dialog")).toBeNull();
    expect(selected).toBe("trabajo.training");
    expect(changes).toEqual(["trabajo.training"]);

    click(byTestId("picker-category-trigger"));
    click(byTestId("picker-category-option-none"));
    expect(selected).toBeNull();
    expect(byTestId("picker-category-trigger")?.getAttribute("data-uncategorised")).toBe("true");
  });
});
