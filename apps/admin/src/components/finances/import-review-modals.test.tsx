// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, useState, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type {
  ChecksumResult,
  ReviewRow,
  StatementReview,
} from "@027apps/finances/extraction/types.js";
import type { ImportOptions } from "@027apps/finances/movements.js";
import { ReviewStep, UploadStep } from "./import-review";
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
