// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import type { EnvelopeView } from "@027apps/finances/envelopes.js";
import { FinancesEnvelopesManager } from "./envelopes-manager";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";
const CREATED = "77777777-7777-4777-8777-888888888888";
const messages = JSON.parse(
  readFileSync(resolve(process.cwd(), "../../packages/finances/locales/es.json"), "utf8"),
) as TranslationMap;

const envelope: EnvelopeView = {
  id: ENVELOPE,
  account_id: ACCOUNT,
  name: "Coche",
  color_slot: "teal",
};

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

describe("FinancesEnvelopesManager", () => {
  it("lists envelopes with their colour and hides write actions for viewers", () => {
    render(
      <FinancesEnvelopesManager
        envelopes={[envelope]}
        account={{ id: ACCOUNT, name: "Familia" }}
        canEdit
        messages={messages}
        locale="es"
      />,
    );
    expect(byTestId(`finances-envelope-${ENVELOPE}`)?.textContent).toContain("Coche");
    expect(byTestId(`finances-envelope-${ENVELOPE}`)?.textContent).toContain("Verde azulado");
    expect(byTestId("finances-new-envelope")).not.toBeNull();
    expect(byTestId(`finances-edit-envelope-${ENVELOPE}`)).not.toBeNull();

    act(() => root?.unmount());
    root = createRoot(container!);
    render(
      <FinancesEnvelopesManager
        envelopes={[envelope]}
        account={{ id: ACCOUNT, name: "Familia" }}
        canEdit={false}
        messages={messages}
        locale="es"
      />,
    );
    expect(byTestId("finances-new-envelope")).toBeNull();
    expect(byTestId(`finances-edit-envelope-${ENVELOPE}`)).toBeNull();
    expect(byTestId(`finances-envelope-${ENVELOPE}`)?.textContent).toContain("Coche");
  });

  it("creates an envelope, capitalises the name and shows the saved row", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(201, {
        envelope: { id: CREATED, account_id: ACCOUNT, name: "Casa", color_slot: "rose" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <FinancesEnvelopesManager
        envelopes={[envelope]}
        account={{ id: ACCOUNT, name: "Familia" }}
        canEdit
        messages={messages}
        locale="es"
      />,
    );
    click(byTestId("finances-new-envelope"));
    const dialog = container!.querySelector("dialog[open]");
    expect(dialog?.textContent).toContain("Nuevo sobre");
    setInput(byId("finances-envelope-name") as HTMLInputElement, "casa");
    setSelect(byId("finances-envelope-color") as HTMLSelectElement, "rose");
    await submit(dialog?.querySelector("form") ?? null);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/v1/finances/envelopes");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["idempotency-key"]).toBeTruthy();
    expect(JSON.parse(String(init.body))).toEqual({
      account_id: ACCOUNT,
      name: "Casa",
      color_slot: "rose",
    });
    expect(byTestId(`finances-envelope-${CREATED}`)?.textContent).toContain("Casa");
    expect(byTestId(`finances-envelope-${CREATED}`)?.textContent).toContain("Rosa");
    expect(container?.textContent).toContain("Sobre guardado.");
  });

  it("edits name and colour with PATCH and prefilled fields", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(200, {
        envelope: { ...envelope, name: "Casa", color_slot: "amber" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <FinancesEnvelopesManager
        envelopes={[envelope]}
        account={{ id: ACCOUNT, name: "Familia" }}
        canEdit
        messages={messages}
        locale="es"
      />,
    );
    click(byTestId(`finances-edit-envelope-${ENVELOPE}`));
    const dialog = container!.querySelector("dialog[open]");
    expect(dialog?.textContent).toContain("Editar sobre");
    expect((byId("finances-envelope-name") as HTMLInputElement).value).toBe("Coche");
    setInput(byId("finances-envelope-name") as HTMLInputElement, "casa");
    setSelect(byId("finances-envelope-color") as HTMLSelectElement, "amber");
    await submit(dialog?.querySelector("form") ?? null);

    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(init.method).toBe("PATCH");
    expect(JSON.parse(String(init.body))).toEqual({
      id: ENVELOPE,
      name: "Casa",
      color_slot: "amber",
    });
    expect(byTestId(`finances-envelope-${ENVELOPE}`)?.textContent).toContain("Casa");
    expect(byTestId(`finances-envelope-${ENVELOPE}`)?.textContent).toContain("Ámbar");
  });

  it("shows field errors locally and from the API without closing the dialog", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(400, {
        error: {
          code: "validation_failed",
          message: "Validation failed",
          details: { fieldErrors: { name: ["Name is too long"] } },
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    render(
      <FinancesEnvelopesManager
        envelopes={[]}
        account={{ id: ACCOUNT, name: "Familia" }}
        canEdit
        messages={messages}
        locale="es"
      />,
    );
    click(byTestId("finances-new-envelope"));
    let dialog = container!.querySelector("dialog[open]");
    await submit(dialog?.querySelector("form") ?? null);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(container?.textContent).toContain("El nombre es obligatorio.");
    expect((byId("finances-envelope-name") as HTMLInputElement).getAttribute("aria-invalid")).toBe(
      "true",
    );

    setInput(byId("finances-envelope-name") as HTMLInputElement, "Casa");
    await submit(dialog?.querySelector("form") ?? null);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(container?.textContent).toContain("Name is too long");
    dialog = container!.querySelector("dialog[open]");
    expect(dialog).not.toBeNull();
  });
});
