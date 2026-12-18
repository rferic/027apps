// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

const apiMocks = vi.hoisted(() => ({
  requestExtractStatement: vi.fn(),
  requestConfirmImport: vi.fn(),
  freshIdempotencyKey: vi.fn(() => "key-1"),
}));

vi.mock("@/lib/finances-client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/finances-client")>();
  return { ...actual, ...apiMocks };
});

import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type {
  ChecksumResult,
  ReviewRow,
  StatementReview,
} from "@027apps/finances/extraction/types.js";
import type { ImportOptions } from "@027apps/finances/movements.js";
import { FinancesImportReview, ReviewStep, UploadStep } from "./import-review";
import {
  createReviewState,
  reviewReducer,
  type ReviewAction,
  type ReviewState,
} from "./review-state";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const messages = JSON.parse(
  readFileSync(resolve(process.cwd(), "../../packages/finances/locales/es.json"), "utf8"),
) as TranslationMap;
const catalogue = localizedCatalogue("es");

const options: ImportOptions = {
  accounts: [
    {
      id: ACCOUNT,
      name: "Familia",
      base_currency: "EUR",
      role: "owner",
      bank_accounts: [
        {
          id: BANK,
          name: "Cuenta nómina",
          institution: "Banco",
          kind: "checking",
          currency: "EUR",
          iban_last4: "1234",
        },
      ],
    },
  ],
  envelopes: [{ id: ENVELOPE, account_id: ACCOUNT, name: "Coche", color_slot: "teal" }],
};

function checksum(overrides: Partial<ChecksumResult> = {}): ChecksumResult {
  return {
    status: "ok",
    ok: true,
    ack_required: false,
    opening_balance_minor: 250000,
    closing_balance_minor: 383750,
    declared: {
      opening_balance_minor: 250000,
      closing_balance_minor: 383750,
      total_in_minor: 150000,
      total_out_minor: -16250,
      period_start: "2026-11-03",
      period_end: "2026-11-17",
    },
    calculated: { sum_minor: 133750, in_minor: 150000, out_minor: -16250 },
    checks: [],
    continuity: { checked: 0, mismatches: 0, ok: null },
    differences: {},
    ...overrides,
  };
}

function row(overrides: Partial<ReviewRow> = {}): ReviewRow {
  const concept = overrides.concept ?? "COMPRA MERCADONA";
  const normalized =
    overrides.normalized_concept ?? concept.trim().toLowerCase().replace(/\s+/g, " ");
  return {
    row_id: "55555555-5555-4555-8555-555555555551",
    occurred_on: "2026-11-03",
    amount_minor: -4250,
    direction: "debit",
    concept,
    normalized_concept: normalized,
    normalization_version: 1,
    category_key: "food.groceries",
    nature: "one_off",
    recurring: "no",
    cost_type: "variable",
    beneficiary: "household",
    reimbursable: "no",
    envelope_id: null,
    matched_rule_id: null,
    rule_source: "none",
    confidence: "high",
    confidence_reasons: ["rule_matched", "checksum_ok"],
    identical_in_batch: false,
    occurrence: 1,
    category_variable: false,
    model_estimate: null,
    balance_after_minor: null,
    ...overrides,
  };
}

function review(rows: ReviewRow[]): StatementReview {
  const checksumValue = checksum();
  return {
    format: "csv",
    account_id: ACCOUNT,
    bank_account_id: BANK,
    period_start: "2026-11-03",
    period_end: "2026-11-17",
    currency: "EUR",
    rows,
    row_count: rows.length,
    checksum: checksumValue,
    checksum_ok: true,
    checksum_ack_required: false,
    profile: null,
    profile_detected: true,
    warnings: [],
    dropped_rows: 0,
    already_imported_count: 0,
    already_imported_all: false,
    review_token: "v1.payload.signature",
    token_expires_at: "2026-11-08T12:00:00.000Z",
  };
}

function Harness({
  initial,
  onState,
}: {
  initial: ReviewState;
  onState: (state: ReviewState) => void;
}) {
  const [state, setState] = useState(initial);
  function dispatch(action: ReviewAction) {
    setState((current) => {
      const next = reviewReducer(current, action);
      onState(next);
      return next;
    });
  }
  return (
    <ReviewStep
      state={state}
      catalogue={catalogue}
      envelopes={options.envelopes}
      options={options}
      messages={messages}
      locale="es"
      onAction={dispatch}
      onConfirm={() => {}}
      onReset={() => {}}
    />
  );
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
  document.body.style.overflow = "";
  apiMocks.requestExtractStatement.mockReset();
  apiMocks.requestConfirmImport.mockReset();
  apiMocks.freshIdempotencyKey.mockReset();
  apiMocks.freshIdempotencyKey.mockReturnValue("key-1");
});

afterEach(() => {
  if (root) {
    act(() => root?.unmount());
    root = null;
  }
  container?.remove();
  container = null;
  document.body.innerHTML = "";
  document.body.style.overflow = "";
});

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

function changeSelect(select: HTMLSelectElement | null, value: string) {
  expect(select, "select target").not.toBeNull();
  act(() => {
    select!.value = value;
    select!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function dialogOf(element: Element | null): HTMLDialogElement {
  const dialog = element?.closest("dialog") ?? null;
  expect(dialog, "dialog ancestor").not.toBeNull();
  return dialog as HTMLDialogElement;
}

describe("Finances import blocking progress modals (panel)", () => {
  it("shows a full-screen blocking progress dialog while extracting and ignores cancel/back", () => {
    render(
      <UploadStep
        options={options}
        messages={messages}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        file={null}
        busy
        failure={null}
        onAccountChange={() => {}}
        onBankChange={() => {}}
        onFileChange={() => {}}
        onExtract={() => {}}
      />,
    );

    const progress = byTestId("finances-extract-progress");
    expect(progress).not.toBeNull();
    const dialog = dialogOf(progress);
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.open).toBe(true);
    expect(dialog.className).toContain("h-[100dvh]");
    expect(dialog.className).toContain("w-screen");
    expect(progress!.textContent).toContain("Analizando extracto…");
    expect(byTestId("finances-extract-hint")?.textContent).toContain(
      "La IA está leyendo el extracto y clasificando los movimientos.",
    );
    expect(document.body.style.overflow).toBe("hidden");

    act(() => {
      dialog.dispatchEvent(new Event("cancel", { bubbles: true, cancelable: true }));
    });
    expect(byTestId("finances-extract-progress")).not.toBeNull();
    expect(dialog.open).toBe(true);
  });

  it("shows no progress modal when idle and keeps the failure visible after it closes", () => {
    render(
      <UploadStep
        options={options}
        messages={messages}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        file={null}
        busy={false}
        failure={{ code: "validation_failed", reason: "pdf_encrypted", requestId: "req-1" }}
        onAccountChange={() => {}}
        onBankChange={() => {}}
        onFileChange={() => {}}
        onExtract={() => {}}
      />,
    );

    expect(byTestId("finances-extract-progress")).toBeNull();
    expect(byTestId("finances-failure")?.textContent).toContain(
      "El PDF está protegido con contraseña",
    );
    expect(document.body.style.overflow).toBe("");
  });

  it("shows a blocking confirm modal while submitting and closes it on error", () => {
    let state = createReviewState(review([row()]));
    state = reviewReducer(reviewReducer(state, { type: "setStep", step: 2 }), {
      type: "startSubmit",
    });
    render(<ReviewStep state={state} catalogue={catalogue} envelopes={options.envelopes} options={options} messages={messages} locale="es" onAction={() => {}} onConfirm={() => {}} onReset={() => {}} />);

    const progress = byTestId("finances-confirm-progress");
    expect(progress).not.toBeNull();
    expect(dialogOf(progress).open).toBe(true);
    expect(progress!.textContent).toContain("Confirmando…");

    const failed = reviewReducer(state, {
      type: "submitFailed",
      failure: { code: "conflict", reason: "review_expired", requestId: null },
    });
    act(() => {
      root?.render(<ReviewStep state={failed} catalogue={catalogue} envelopes={options.envelopes} options={options} messages={messages} locale="es" onAction={() => {}} onConfirm={() => {}} onReset={() => {}} />);
    });
    expect(byTestId("finances-confirm-progress")).toBeNull();
    expect(byTestId("finances-failure")?.textContent).toContain(
      "La revisión ha caducado. Vuelve a subir el extracto.",
    );
    expect(document.body.style.overflow).toBe("");
  });
});

describe("Finances concept and movement edit modals (panel)", () => {
  it("opens the concept edit in a modal, saves the patch to every occurrence and discards on cancel", () => {
    const first = row({ row_id: "55555555-5555-4555-8555-555555555551" });
    const second = row({ row_id: "55555555-5555-4555-8555-555555555552" });
    let latest = reviewReducer(createReviewState(review([first, second])), {
      type: "setStep",
      step: 2,
    });
    render(<Harness initial={latest} onState={(state) => { latest = state; }} />);

    const card = container!.querySelector<HTMLElement>(
      '[data-testid="finances-concept-card-debit:compra mercadona"]',
    )!;
    expect(card.querySelectorAll("select").length).toBe(0);
    expect(byTestId("finances-concept-edit-dialog")).toBeNull();

    click(card.querySelector('[data-testid="finances-concept-edit-debit:compra mercadona"]'));
    let modal = byTestId("finances-concept-edit-dialog")!;
    expect(modal).not.toBeNull();
    expect(dialogOf(modal).open).toBe(true);
    expect(modal.textContent).toContain("COMPRA MERCADONA");
    expect(modal.textContent).toContain("Movimientos: 2");
    expect(modal.textContent).toContain("Total");
    const beneficiary = modal.querySelector<HTMLSelectElement>(
      'select[id$="-beneficiary"]',
    )!;
    expect(beneficiary).not.toBeNull();
    expect(document.body.style.overflow).toBe("hidden");

    changeSelect(beneficiary, "children");
    click(byTestId("finances-edit-cancel"));
    expect(byTestId("finances-concept-edit-dialog")).toBeNull();
    expect(latest.rows.map((entry) => entry.beneficiary)).toEqual(["household", "household"]);

    click(card.querySelector('[data-testid="finances-concept-edit-debit:compra mercadona"]'));
    modal = byTestId("finances-concept-edit-dialog")!;
    changeSelect(modal.querySelector('select[id$="-beneficiary"]'), "children");
    click(byTestId("finances-edit-save"));
    expect(byTestId("finances-concept-edit-dialog")).toBeNull();
    expect(latest.rows.map((entry) => entry.beneficiary)).toEqual(["children", "children"]);
    expect(card.textContent).toContain("Hijos");
    expect(card.querySelectorAll("select").length).toBe(0);

    click(card.querySelector('[data-testid="finances-concept-edit-debit:compra mercadona"]'));
    modal = byTestId("finances-concept-edit-dialog")!;
    changeSelect(modal.querySelector('select[id$="-beneficiary"]'), "me");
    act(() => {
      dialogOf(modal).dispatchEvent(new Event("cancel", { bubbles: true, cancelable: true }));
    });
    expect(byTestId("finances-concept-edit-dialog")).toBeNull();
    expect(latest.rows.map((entry) => entry.beneficiary)).toEqual(["children", "children"]);
    expect(document.body.style.overflow).toBe("");
  });

  it("edits a step 3 movement in its own modal and never renders inline fields", () => {
    const first = row({ row_id: "55555555-5555-4555-8555-555555555551" });
    const second = row({ row_id: "55555555-5555-4555-8555-555555555552" });
    let state = createReviewState(review([first, second]));
    state = reviewReducer(state, { type: "individualizeConcept", conceptKey: "debit:compra mercadona" });
    state = reviewReducer(state, { type: "setStep", step: 2 });
    state = reviewReducer(state, { type: "setStep", step: 3 });
    let latest = state;
    render(<Harness initial={latest} onState={(next) => { latest = next; }} />);

    const rowCard = byTestId(`review-row-${first.row_id}`)!;
    expect(rowCard).not.toBeNull();
    expect(rowCard.querySelectorAll("select").length).toBe(0);

    click(byTestId(`finances-row-edit-${first.row_id}`));
    let modal = byTestId("finances-movement-edit-dialog")!;
    expect(modal.textContent).toContain("COMPRA MERCADONA");
    expect(modal.textContent).toContain("Salida");
    expect(modal.textContent).toContain("-42,50");
    changeSelect(modal.querySelector('select[id$="-beneficiary"]'), "children");
    click(byTestId("finances-edit-cancel"));
    expect(byTestId("finances-movement-edit-dialog")).toBeNull();
    expect(latest.rows[0]!.beneficiary).toBe("household");

    click(byTestId(`finances-row-edit-${first.row_id}`));
    modal = byTestId("finances-movement-edit-dialog")!;
    changeSelect(modal.querySelector('select[id$="-beneficiary"]'), "children");
    click(byTestId("finances-edit-save"));
    expect(byTestId("finances-movement-edit-dialog")).toBeNull();
    expect(latest.rows[0]!.beneficiary).toBe("children");
    expect(latest.rows[1]!.beneficiary).toBe("household");
    expect(document.body.style.overflow).toBe("");
  });
});

describe("Finances concept movements modal (panel)", () => {
  it("opens movements in a dialog, keeps selection and drop controls and closes with button, Escape or backdrop", () => {
    const first = row({
      row_id: "55555555-5555-4555-8555-555555555551",
      occurred_on: "2026-11-03",
      amount_minor: -4250,
    });
    const second = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      occurred_on: "2026-11-04",
      amount_minor: -1500,
    });
    let latest = reviewReducer(createReviewState(review([first, second])), {
      type: "setStep",
      step: 2,
    });
    render(<Harness initial={latest} onState={(state) => { latest = state; }} />);

    const card = byTestId("finances-concept-card-debit:compra mercadona")!;
    expect(card.querySelector("details")).toBeNull();
    expect(card.querySelector('[data-testid^="review-row-"]')).toBeNull();
    expect(card.textContent).toContain("Ver movimientos");

    click(card.querySelector('[data-testid="finances-concept-movements-debit:compra mercadona"]'));
    const modal = byTestId("finances-concept-movements-dialog")!;
    expect(modal).not.toBeNull();
    const dialog = dialogOf(modal);
    expect(dialog.open).toBe(true);
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(modal.textContent).toContain("COMPRA MERCADONA");
    expect(modal.textContent).toContain("Movimientos: 2");
    expect(modal.textContent).toContain("Salida");
    expect(modal.textContent).toContain("Total");
    expect(document.body.style.overflow).toBe("hidden");
    expect(document.activeElement).toBe(byTestId("finances-movements-close"));

    const firstRow = modal.querySelector<HTMLElement>(`[data-testid="review-row-${first.row_id}"]`)!;
    const secondRow = modal.querySelector<HTMLElement>(`[data-testid="review-row-${second.row_id}"]`)!;
    expect(dialogOf(firstRow).open).toBe(true);
    expect(secondRow).not.toBeNull();
    expect(firstRow.textContent).toContain("42,50");
    expect(firstRow.querySelector('[data-testid^="finances-confidence-"]')).not.toBeNull();

    click(firstRow.querySelector('input[type="checkbox"]'));
    expect(latest.rows.find((entry) => entry.row_id === first.row_id)?.selected).toBe(false);

    click(modal.querySelector(`[data-testid="finances-drop-${second.row_id}"]`));
    expect(latest.rows.map((entry) => entry.row_id)).toEqual([first.row_id]);
    expect(modal.querySelector(`[data-testid="review-row-${second.row_id}"]`)).toBeNull();
    expect(byTestId("finances-concept-movements-dialog")).not.toBeNull();

    click(byTestId("finances-movements-close"));
    expect(byTestId("finances-concept-movements-dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(card.querySelector('[data-testid^="review-row-"]')).toBeNull();

    click(card.querySelector('[data-testid="finances-concept-movements-debit:compra mercadona"]'));
    act(() => {
      dialogOf(byTestId("finances-concept-movements-dialog")).dispatchEvent(
        new Event("cancel", { bubbles: true, cancelable: true }),
      );
    });
    expect(byTestId("finances-concept-movements-dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");

    click(card.querySelector('[data-testid="finances-concept-movements-debit:compra mercadona"]'));
    click(dialogOf(byTestId("finances-concept-movements-dialog")));
    expect(byTestId("finances-concept-movements-dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });
});

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type MockResult =
  | { ok: true; value: unknown }
  | { ok: false; failure: { code: string; reason: string | null; requestId: string | null } };

describe("Finances import confirm progress (panel)", () => {
  it("shows the blocking progress before building the payload for a large review and never double submits", async () => {
    const rows = Array.from({ length: 375 }, (_, index) =>
      row({
        row_id: `55555555-5555-4555-8555-555555${String(index).padStart(6, "0")}`,
        concept: `MERCHANT ${index % 125}`,
        normalized_concept: `merchant ${index % 125}`,
        occurred_on: `2026-11-${String((index % 28) + 1).padStart(2, "0")}`,
        amount_minor: -1000 - index,
        identical_in_batch: false,
      }),
    );
    const extractPending = deferred<MockResult>();
    apiMocks.requestExtractStatement.mockReturnValue(extractPending.promise);
    render(
      <FinancesImportReview
        options={options}
        catalogue={catalogue}
        messages={messages}
        locale="es"
      />,
    );
    const fileInput = container?.querySelector<HTMLInputElement>("#finances-file") ?? null;
    expect(fileInput).not.toBeNull();
    Object.defineProperty(fileInput!, "files", {
      configurable: true,
      value: [new File(["statement"], "extracto.csv", { type: "text/csv" })],
    });
    act(() => {
      fileInput!.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await act(async () => {
      byTestId("finances-extract")!.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
    });
    await act(async () => {
      extractPending.resolve({ ok: true, value: review(rows) });
      await extractPending.promise;
    });
    click(byTestId("finances-review-continue"));
    expect(byTestId("finances-import-confirm")).not.toBeNull();

    let capturedPayload: { rows: unknown[] } | null = null;
    let progressAtRequest = false;
    const confirmPending = deferred<MockResult>();
    apiMocks.requestConfirmImport.mockImplementation((payload: { rows: unknown[] }) => {
      capturedPayload = payload;
      progressAtRequest = byTestId("finances-confirm-progress") !== null;
      return confirmPending.promise;
    });
    await act(async () => {
      byTestId("finances-import-confirm")!.dispatchEvent(
        new MouseEvent("click", { bubbles: true, cancelable: true }),
      );
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(byTestId("finances-confirm-progress")).not.toBeNull();
    expect(apiMocks.requestConfirmImport).toHaveBeenCalledTimes(1);
    expect(progressAtRequest).toBe(true);
    expect(capturedPayload!.rows).toHaveLength(375);
    expect(byTestId("finances-import-confirm")!.textContent).toContain("Confirmando…");
    expect((byTestId("finances-import-confirm") as HTMLButtonElement).disabled).toBe(true);

    click(byTestId("finances-import-confirm"));
    expect(apiMocks.requestConfirmImport).toHaveBeenCalledTimes(1);

    await act(async () => {
      confirmPending.resolve({
        ok: false,
        failure: { code: "conflict", reason: "review_expired", requestId: null },
      });
      await confirmPending.promise;
    });
    expect(byTestId("finances-confirm-progress")).toBeNull();
    expect(container!.textContent).toContain("La revisión ha caducado. Vuelve a subir el extracto.");
  });
});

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

describe("Finances review clarity (panel)", () => {
  it("shows the category icon and colour plus labelled attribute chips, and warns when uncategorised", () => {
    const categorised = row();
    let state = createReviewState(review([categorised]));
    state = reviewReducer(state, { type: "setStep", step: 2 });
    render(<Harness initial={state} onState={() => {}} />);

    const chip = byTestId(`finances-concept-${categorised.row_id}-category`)!;
    expect(chip).not.toBeNull();
    expect(chip.getAttribute("data-color-slot")).toBe("amber");
    expect(chip.textContent).toContain("Supermercado");
    expect(byTestId(`finances-concept-category-icon-${categorised.row_id}`)).not.toBeNull();
    expect(chip.querySelector('[data-icon="shopping-cart"]')).not.toBeNull();
    expect(byTestId(`finances-concept-${categorised.row_id}-attr-nature`)?.textContent).toContain(
      "Gasto ordinario",
    );
    expect(byTestId(`finances-concept-${categorised.row_id}-attr-nature`)?.textContent).toContain(
      "Naturaleza",
    );
    expect(byTestId(`finances-concept-${categorised.row_id}-attr-recurring`)?.textContent).toContain(
      "Recurrente",
    );
    expect(byTestId(`finances-concept-${categorised.row_id}-attr-cost_type`)?.textContent).toContain(
      "Tipo de coste",
    );
    expect(byTestId(`finances-concept-${categorised.row_id}-attr-beneficiary`)?.textContent).toContain(
      "Beneficiario",
    );
    expect(byTestId(`finances-concept-${categorised.row_id}-attr-reimbursable`)?.textContent).toContain(
      "Reembolsable",
    );
    expect(byTestId(`finances-concept-${categorised.row_id}-attr-envelope`)?.textContent).toContain(
      "Sobre",
    );

    const uncategorised = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      concept: "SIN CATEGORIA",
      category_key: null,
      nature: null,
      recurring: null,
      cost_type: null,
      beneficiary: null,
      reimbursable: null,
    });
    const missingState = createReviewState(review([uncategorised]));
    act(() => {
      root?.render(
        <ReviewStep
          state={missingState}
          catalogue={catalogue}
          envelopes={options.envelopes}
          options={options}
          messages={messages}
          locale="es"
          onAction={() => {}}
          onConfirm={() => {}}
          onReset={() => {}}
        />,
      );
    });
    const warning = byTestId(`finances-concept-${uncategorised.row_id}-category`)!;
    expect(warning.getAttribute("data-uncategorised")).toBe("true");
    expect(warning.textContent).toContain("Sin categoría");
    expect(warning.querySelector('[data-icon-kind="warning"]')).not.toBeNull();
  });

  it("locks subscription into recurring yes and fixed cost and unlocks it when leaving subscription", () => {
    let latest = reviewReducer(
      createReviewState(review([row({ nature: "one_off", recurring: "no", cost_type: "variable" })])),
      { type: "setStep", step: 2 },
    );
    render(<Harness initial={latest} onState={(next) => { latest = next; }} />);

    click(byTestId("finances-concept-edit-debit:compra mercadona"));
    const modal = byTestId("finances-concept-edit-dialog")!;
    expect(modal.querySelector("select[id$='-category']")).toBeNull();
    const trigger = modal.querySelector<HTMLButtonElement>('button[id$="-category"]')!;
    expect(trigger.getAttribute("role")).toBe("combobox");
    expect(trigger.getAttribute("data-color-slot")).toBe("amber");
    expect(byTestId("finances-edit-classification-category")?.textContent).toContain("Supermercado");

    changeSelect(modal.querySelector('select[id$="-nature"]'), "subscription");
    let recurring = modal.querySelector<HTMLSelectElement>('select[id$="-recurring"]')!;
    let cost = modal.querySelector<HTMLSelectElement>('select[id$="-cost"]')!;
    expect(recurring.value).toBe("yes");
    expect(cost.value).toBe("fixed");
    expect(recurring.querySelector<HTMLOptionElement>('option[value="no"]')?.disabled).toBe(true);
    expect(cost.querySelector<HTMLOptionElement>('option[value="variable"]')?.disabled).toBe(true);
    expect(recurring.textContent).toContain("Sí (suscripción)");
    expect(cost.textContent).toContain("Fijo (suscripción)");
    expect(modal.querySelector('[data-testid$="-subscription-hint"]')?.textContent).toContain(
      "Una suscripción es siempre recurrente y de coste fijo.",
    );
    expect(byTestId("finances-edit-classification-attr-recurring")?.textContent).toContain(
      "Sí (suscripción)",
    );

    changeSelect(recurring, "no");
    changeSelect(cost, "variable");
    recurring = modal.querySelector<HTMLSelectElement>('select[id$="-recurring"]')!;
    cost = modal.querySelector<HTMLSelectElement>('select[id$="-cost"]')!;
    expect(recurring.value).toBe("yes");
    expect(cost.value).toBe("fixed");

    changeSelect(modal.querySelector('select[id$="-nature"]'), "one_off");
    recurring = modal.querySelector<HTMLSelectElement>('select[id$="-recurring"]')!;
    cost = modal.querySelector<HTMLSelectElement>('select[id$="-cost"]')!;
    expect(recurring.querySelector<HTMLOptionElement>('option[value="no"]')?.disabled).toBe(false);
    expect(cost.querySelector<HTMLOptionElement>('option[value="variable"]')?.disabled).toBe(false);
    changeSelect(recurring, "no");
    changeSelect(cost, "variable");
    expect(modal.querySelector('[data-testid$="-subscription-hint"]')).toBeNull();
    click(byTestId("finances-edit-save"));
    expect(byTestId("finances-concept-edit-dialog")).toBeNull();
    expect(latest.rows[0]).toMatchObject({ nature: "one_off", recurring: "no", cost_type: "variable" });
  });

  it("searches, filters and selects a category from the panel edit modal and closes with Escape", () => {
    let latest = reviewReducer(createReviewState(review([row()])), { type: "setStep", step: 2 });
    render(<Harness initial={latest} onState={(next) => { latest = next; }} />);
    click(byTestId("finances-concept-edit-debit:compra mercadona"));
    const modal = byTestId("finances-concept-edit-dialog")!;
    click(modal.querySelector('button[id$="-category"]'));

    let picker = modal.querySelector<HTMLElement>(
      '[data-testid$="-category-picker-dialog"]',
    )!;
    expect(picker).not.toBeNull();
    const search = picker.querySelector<HTMLInputElement>('[data-testid$="-category-picker-search"]')!;
    expect(search.getAttribute("placeholder")).toBe("Buscar categoría…");
    typeInto(search, "formacion");
    expect(
      picker.querySelector('[data-testid$="-category-picker-option-trabajo.training"]'),
    ).not.toBeNull();
    expect(
      picker.querySelector('[data-testid$="-category-picker-option-food.groceries"]'),
    ).toBeNull();

    typeInto(search, "zzz");
    expect(
      picker.querySelector('[data-testid$="-category-picker-empty"]')?.textContent,
    ).toContain("Sin resultados.");
    keyDown(search, "Escape");
    expect(modal.querySelector('[data-testid$="-category-picker-dialog"]')).toBeNull();
    expect(byTestId("finances-concept-edit-dialog")).not.toBeNull();

    click(modal.querySelector('button[id$="-category"]'));
    picker = modal.querySelector<HTMLElement>('[data-testid$="-category-picker-dialog"]')!;
    const searchAgain = picker.querySelector<HTMLInputElement>(
      '[data-testid$="-category-picker-search"]',
    )!;
    typeInto(searchAgain, "formacion");
    click(picker.querySelector('[data-testid$="-category-picker-option-trabajo.training"]'));
    expect(modal.querySelector('[data-testid$="-category-picker-dialog"]')).toBeNull();
    expect(modal.querySelector('button[id$="-category"]')?.textContent).toContain("Formación");
    click(byTestId("finances-edit-save"));
    expect(latest.rows[0]!.category_key).toBe("trabajo.training");
  });
});

describe("Finances review clarity (panel step 3)", () => {
  it("shows the category chip and attribute chips on an individual movement card", () => {
    const only = row({ row_id: "55555555-5555-4555-8555-555555555553" });
    let state = createReviewState(review([only]));
    state = reviewReducer(state, { type: "individualizeConcept", conceptKey: "debit:compra mercadona" });
    state = reviewReducer(state, { type: "setStep", step: 2 });
    state = reviewReducer(state, { type: "setStep", step: 3 });
    render(<Harness initial={state} onState={() => {}} />);
    expect(byTestId(`finances-row-${only.row_id}-category`)?.textContent).toContain("Supermercado");
    expect(byTestId(`finances-row-${only.row_id}-attr-nature`)?.textContent).toContain(
      "Gasto ordinario",
    );
  });
});
