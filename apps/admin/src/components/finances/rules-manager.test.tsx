// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { ConceptPatternView } from "@027apps/finances/concepts.js";
import type { Rule } from "@027apps/finances/rules.js";
import { FinancesRulesManager } from "./rules-manager";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const RULE = "66666666-6666-4666-8666-666666666666";
const CONCEPT = "88888888-8888-4888-8888-888888888888";
const USER = "33333333-3333-4333-8333-333333333333";
const messages = JSON.parse(
  readFileSync(resolve(process.cwd(), "../../packages/finances/locales/es.json"), "utf8"),
) as TranslationMap;
const catalogue = localizedCatalogue("es");

function createdRule(overrides: Partial<Rule> = {}): Rule {
  return {
    id: RULE,
    account_id: ACCOUNT,
    bank_account_id: null,
    origin: "manual",
    pattern: "mercadona",
    match: "exact",
    amount_minor: null,
    category_key: "food.groceries",
    nature: "subscription",
    recurring: "yes",
    cost_type: "fixed",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: ENVELOPE,
    active: true,
    precedence: 0,
    normalization_version: 1,
    hits: 0,
    last_hit_at: null,
    learned_from: null,
    created_by: USER,
    created_at: "2026-12-16T10:00:00.000Z",
    updated_at: "2026-12-16T10:00:00.000Z",
    ...overrides,
  };
}

let container: HTMLDivElement | null = null;
let root: Root | null = null;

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
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  vi.unstubAllGlobals();
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  document.body.innerHTML = "";
});

function render(element: ReactElement) {
  act(() => root?.render(element));
}

function byTestId(id: string): HTMLElement | null {
  return container?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;
}

function byId(id: string): HTMLElement | null {
  return container?.querySelector<HTMLElement>(`#${id}`) ?? null;
}

function click(element: Element | null) {
  expect(element, "click target").not.toBeNull();
  act(() => {
    element!.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function setInput(input: HTMLInputElement | null, value: string) {
  expect(input, "input").not.toBeNull();
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!;
  act(() => {
    setter.call(input!, value);
    input!.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function setSelect(select: HTMLSelectElement | null, value: string) {
  expect(select, "select").not.toBeNull();
  const setter = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
  act(() => {
    setter.call(select!, value);
    select!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

async function submit(form: HTMLFormElement | null) {
  expect(form, "form").not.toBeNull();
  await act(async () => {
    form!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.resolve();
  });
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function renderManager() {
  render(
    <FinancesRulesManager
      rules={[]}
      accounts={[{ id: ACCOUNT, name: "Familia" }]}
      catalogue={catalogue}
      concepts={[]}
      conceptAuthors={{}}
      envelopes={[{ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" }]}
      messages={messages}
      locale="es"
    />,
  );
}

const concept: ConceptPatternView = {
  id: CONCEPT,
  pattern: "bizum",
  match: "prefix",
  category_variable: true,
  reason: "Generic bank pattern: the category is variable by default.",
  source: "seed",
  updated_by: USER,
  created_at: "2026-12-14T09:00:00.000Z",
  updated_at: "2026-12-14T10:00:00.000Z",
};

function renderManagerWithRule(canEdit: boolean) {
  render(
    <FinancesRulesManager
      rules={[createdRule()]}
      accounts={[{ id: ACCOUNT, name: "Familia" }]}
      catalogue={catalogue}
      concepts={[concept]}
      conceptAuthors={{ [USER]: "Ana" }}
      envelopes={[{ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" }]}
      messages={messages}
      locale="es"
      canEdit={canEdit}
    />,
  );
}

describe("FinancesRulesManager manual rule creation", () => {
  it("opens an empty create-rule dialog with the shared classification fields", () => {
    renderManager();
    expect(byTestId("finances-new-rule")?.textContent).toContain("Nueva regla");
    click(byTestId("finances-new-rule"));
    const dialog = container!.querySelector("dialog[open]");
    expect(dialog?.textContent).toContain("Nueva regla");
    expect(byId("finances-new-rule-pattern")).not.toBeNull();
    expect(byId("finances-new-rule-match")).not.toBeNull();
    expect(byTestId("finances-new-rule-category-picker-trigger")).not.toBeNull();
    expect(byId("finances-new-rule-nature")).not.toBeNull();
    expect(byId("finances-new-rule-envelope")).not.toBeNull();
    expect(dialog?.textContent).toContain("Cancelar");
    expect(dialog?.textContent).toContain("Crear regla");
  });

  it("validates pattern and category per field before calling the API", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    renderManager();
    click(byTestId("finances-new-rule"));
    const dialog = container!.querySelector("dialog[open]");
    await submit(dialog?.querySelector("form") ?? null);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container?.textContent).toContain("El patrón es obligatorio.");
    expect(byTestId("finances-new-rule-category-error")?.textContent).toContain(
      "Elige una categoría",
    );
    expect(
      (byId("finances-new-rule-pattern") as HTMLInputElement).getAttribute("aria-invalid"),
    ).toBe("true");
  });

  it("creates a manual rule with POST /rules, coherence and the chosen envelope", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(201, { rule: createdRule() }));
    vi.stubGlobal("fetch", fetchMock);
    renderManager();
    click(byTestId("finances-new-rule"));
    const dialog = container!.querySelector("dialog[open]");
    setInput(byId("finances-new-rule-pattern") as HTMLInputElement, "MERCADONA");
    click(byTestId("finances-new-rule-category-picker-trigger"));
    click(byTestId("finances-new-rule-category-picker-option-food.groceries"));
    setSelect(byId("finances-new-rule-nature") as HTMLSelectElement, "subscription");
    setSelect(byId("finances-new-rule-envelope") as HTMLSelectElement, ENVELOPE);
    await submit(dialog?.querySelector("form") ?? null);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/finances/rules");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBeTruthy();
    expect(JSON.parse(String(init.body))).toEqual({
      account_id: ACCOUNT,
      pattern: "MERCADONA",
      category_key: "food.groceries",
      match: "exact",
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
      beneficiary: "household",
      reimbursable: "no",
      envelope_id: ENVELOPE,
    });
    expect(container?.textContent).toContain("Regla creada.");
    expect(byTestId(`finances-rule-${RULE}`)?.textContent).toContain("mercadona");
  });

  it("shows API field errors beside the field and keeps the dialog open", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(400, {
        error: {
          code: "validation_failed",
          message: "Validation failed",
          details: { fieldErrors: { pattern: ["pattern must be 1..160 characters"] } },
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    renderManager();
    click(byTestId("finances-new-rule"));
    const dialog = container!.querySelector("dialog[open]");
    setInput(byId("finances-new-rule-pattern") as HTMLInputElement, "MERCADONA");
    click(byTestId("finances-new-rule-category-picker-trigger"));
    click(byTestId("finances-new-rule-category-picker-option-food.groceries"));
    await submit(dialog?.querySelector("form") ?? null);

    expect(container?.textContent).toContain("pattern must be 1..160 characters");
    expect(container!.querySelector("dialog[open]")).not.toBeNull();
  });
});

describe("FinancesRulesManager viewer role", () => {
  it("hides create, edit, silence and delete actions for a viewer", () => {
    renderManagerWithRule(false);
    expect(byTestId(`finances-rule-${RULE}`)?.textContent).toContain("mercadona");
    expect(byTestId("finances-new-rule")).toBeNull();
    expect(byTestId(`finances-edit-rule-${RULE}`)).toBeNull();
    expect(byTestId(`finances-toggle-rule-${RULE}`)).toBeNull();
    expect(byTestId(`finances-delete-rule-${RULE}`)).toBeNull();
  });

  it("keeps create, edit, silence and delete actions for an editor", () => {
    renderManagerWithRule(true);
    expect(byTestId("finances-new-rule")).not.toBeNull();
    expect(byTestId(`finances-edit-rule-${RULE}`)).not.toBeNull();
    expect(byTestId(`finances-toggle-rule-${RULE}`)).not.toBeNull();
    expect(byTestId(`finances-delete-rule-${RULE}`)).not.toBeNull();
  });
});
