// @vitest-environment jsdom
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

import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type {
  ChecksumResult,
  ReviewRow,
  StatementReview,
} from "@027apps/finances/extraction/types.js";
import type { ImportOptions } from "@027apps/finances/movements.js";
import {
  createReviewState,
  reviewReducer,
  type ReviewAction,
  type ReviewState,
} from "@/components/finances/review-state";
import {
  financesFailureMessages,
  financesHomeLabels,
  financesImportLabels,
} from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { FinancesImportFlow, ReviewStep, UploadStep } from "./review-flow";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const ENVELOPE = "77777777-7777-4777-8777-777777777777";

const tr = pwaTranslator("en");
const labels = financesImportLabels(tr);
const homeLabels = financesHomeLabels(tr);
const failureMessages = financesFailureMessages(tr);
const catalogue = localizedCatalogue("en");
const noopAction = vi.fn(async () => ({ status: "idle" as const }));

const OPTIONS: ImportOptions = {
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
          institution: "CaixaBank",
          kind: "checking",
          currency: "EUR",
          iban_last4: "4821",
        },
      ],
    },
  ],
  envelopes: [{ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" }],
};

function checksum(): ChecksumResult {
  return {
    status: "ok",
    ok: true,
    ack_required: false,
    opening_balance_minor: 100000,
    closing_balance_minor: 90000,
    declared: {
      opening_balance_minor: 100000,
      closing_balance_minor: 90000,
      total_in_minor: null,
      total_out_minor: -12932,
      period_start: "2026-11-01",
      period_end: "2026-11-30",
    },
    calculated: { sum_minor: -12530, in_minor: 0, out_minor: -12530 },
    checks: [],
    continuity: { checked: 0, mismatches: 0, ok: null },
    differences: {},
  };
}

function row(overrides: Partial<ReviewRow> = {}): ReviewRow {
  const concept = overrides.concept ?? "COMPRA MERCADONA";
  const normalized =
    overrides.normalized_concept ?? concept.trim().toLowerCase().replace(/\s+/g, " ");
  return {
    row_id: "55555555-5555-4555-8555-555555555551",
    occurred_on: "2026-11-04",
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
    envelope_id: ENVELOPE,
    matched_rule_id: null,
    rule_source: "none",
    confidence: "medium",
    confidence_reasons: ["no_rule"],
    identical_in_batch: false,
    occurrence: 1,
    model_estimate: 0.91,
    balance_after_minor: null,
    category_variable: false,
    ...overrides,
  };
}

function review(rows: ReviewRow[]): StatementReview {
  return {
    format: "csv",
    account_id: ACCOUNT,
    bank_account_id: BANK,
    period_start: "2026-11-01",
    period_end: "2026-11-30",
    currency: "EUR",
    rows,
    row_count: rows.length,
    checksum: checksum(),
    checksum_ok: true,
    checksum_ack_required: false,
    profile: null,
    profile_detected: false,
    warnings: [],
    dropped_rows: 0,
    already_imported_count: 0,
    already_imported_all: false,
    review_token: "token",
    token_expires_at: "2026-12-15T12:00:00Z",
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
      envelopes={OPTIONS.envelopes}
      options={OPTIONS}
      labels={labels}
      failureMessages={failureMessages}
      locale="en"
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
  apiMocks.requestExtractStatement.mockReset();
  apiMocks.requestConfirmImport.mockReset();
  apiMocks.freshIdempotencyKey.mockReset();
  apiMocks.freshIdempotencyKey.mockReturnValue("key-1");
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

function rerender(element: ReactElement) {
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

function chooseFile(input: HTMLInputElement | null, file: File) {
  expect(input, "file input").not.toBeNull();
  Object.defineProperty(input!, "files", {
    configurable: true,
    value: [file],
  });
  act(() => {
    input!.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

type MockResult = { ok: true; value: unknown } | { ok: false; failure: { code: string; reason: string | null; requestId: string | null } };

function failureResult(): MockResult {
  return {
    ok: false,
    failure: { code: "validation_failed", reason: "pdf_encrypted", requestId: null },
  };
}

function extractButton(): HTMLButtonElement | null {
  return (
    Array.from(container?.querySelectorAll("button") ?? []).find((button) =>
      button.textContent?.includes(labels.extract),
    ) as HTMLButtonElement | null
  );
}

function confirmButton(): HTMLButtonElement | null {
  return container?.querySelector<HTMLButtonElement>('[data-testid="finances-import-confirm"]') ?? null;
}

describe("Finances PWA blocking progress overlays", () => {
  it("shows a full-screen blocking overlay while extracting and ignores Escape", () => {
    render(
      <UploadStep
        options={OPTIONS}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        file={null}
        oversize={false}
        busy
        failure={null}
        labels={labels}
        homeLabels={homeLabels}
        currencies={["EUR"]}
        failureMessages={failureMessages}
        createAccountAction={noopAction}
        onAccountCreated={() => undefined}
        onRequestNewBank={() => undefined}
        onAccountChange={() => undefined}
        onBankChange={() => undefined}
        onFileChange={() => undefined}
        onExtract={() => undefined}
      />,
    );

    const overlay = byTestId("finances-extract-progress")!;
    expect(overlay).not.toBeNull();
    const dialog = overlay.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.className).toContain("app-fin-blocking-panel");
    expect(byTestId("finances-extract-progress-spinner")).not.toBeNull();
    expect(overlay.textContent).toContain(labels.extracting);
    expect(byTestId("finances-extract-hint")?.textContent).toBe(labels.extractingHint);
    expect(document.body.style.overflow).toBe("hidden");

    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(byTestId("finances-extract-progress")).not.toBeNull();
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("shows a determinate progress bar and confirms cancel on the extraction overlay", () => {
    const onCancel = vi.fn();
    render(
      <UploadStep
        options={OPTIONS}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        file={null}
        oversize={false}
        busy
        failure={null}
        labels={labels}
        homeLabels={homeLabels}
        currencies={["EUR"]}
        failureMessages={failureMessages}
        createAccountAction={noopAction}
        onAccountCreated={() => undefined}
        onRequestNewBank={() => undefined}
        onAccountChange={() => undefined}
        onBankChange={() => undefined}
        onFileChange={() => undefined}
        onExtract={() => undefined}
        extractionProgress={0.4}
        onCancel={onCancel}
      />,
    );

    expect(byTestId("finances-extract-progress-spinner")).not.toBeNull();
    const bar = byTestId("finances-extract-progress-bar")!;
    expect(bar).not.toBeNull();
    expect(bar.getAttribute("role")).toBe("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("40");
    expect(bar.querySelector("span")?.getAttribute("style")).toContain("width: 40%");

    click(byTestId("finances-cancel-import"));
    expect(byTestId("finances-cancel-import-confirm")).not.toBeNull();
    expect(byTestId("finances-cancel-import-confirm")?.textContent).toContain(labels.cancelImportConfirm);
    expect(onCancel).not.toHaveBeenCalled();
    click(byTestId("finances-cancel-import-keep"));
    expect(byTestId("finances-cancel-import-confirm")).toBeNull();

    click(byTestId("finances-cancel-import"));
    click(byTestId("finances-cancel-import-confirm-button"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("closes the extraction overlay on error and keeps the failure visible", async () => {
    const pending = deferred<MockResult>();
    apiMocks.requestExtractStatement.mockReturnValue(pending.promise);
    render(
      <FinancesImportFlow
        options={OPTIONS}
        catalogue={catalogue}
        locale="en"
        labels={labels}
        homeLabels={homeLabels}
        currencies={["EUR"]}
        failureMessages={failureMessages}
        createAccountAction={noopAction}
        createBankAccountAction={noopAction}
      />,
    );

    chooseFile(
      container?.querySelector<HTMLInputElement>("#finances-file") ?? null,
      new File(["statement"], "extracto.pdf", { type: "application/pdf" }),
    );
    await act(async () => {
      extractButton()!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(byTestId("finances-extract-progress")).not.toBeNull();
    expect(apiMocks.requestExtractStatement).toHaveBeenCalledTimes(1);

    await act(async () => {
      pending.resolve(failureResult());
      await pending.promise;
    });
    expect(byTestId("finances-extract-progress")).toBeNull();
    expect(container!.textContent).toContain(
      "The PDF is password protected. Export it without a password.",
    );
    expect(document.body.style.overflow).toBe("");
  });

  it("shows the chunk batch progress in the extraction overlay while parts run", async () => {
    const pending = deferred<MockResult>();
    apiMocks.requestExtractStatement.mockImplementation(
      async (input: { onProgress?: (progress: { completed: number; total: number; stage: string }) => void }) => {
        input.onProgress?.({ completed: 1, total: 5, stage: "parts" });
        return pending.promise;
      },
    );
    render(
      <FinancesImportFlow
        options={OPTIONS}
        catalogue={catalogue}
        locale="en"
        labels={labels}
        homeLabels={homeLabels}
        currencies={["EUR"]}
        failureMessages={failureMessages}
        createAccountAction={noopAction}
        createBankAccountAction={noopAction}
      />,
    );
    chooseFile(
      container?.querySelector<HTMLInputElement>("#finances-file") ?? null,
      new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
        type: "text/csv",
      }),
    );
    await act(async () => {
      extractButton()!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const overlay = byTestId("finances-extract-progress")!;
    expect(overlay).not.toBeNull();
    expect(overlay.textContent).toContain("Interpreting batch 2 of 5");
    await act(async () => {
      pending.resolve(failureResult());
      await pending.promise;
    });
    expect(byTestId("finances-extract-progress")).toBeNull();
  });

  it("shows the blocking confirm overlay while confirming and closes it on error", async () => {
    const extractPending = deferred<MockResult>();
    apiMocks.requestExtractStatement.mockReturnValue(extractPending.promise);
    render(
      <FinancesImportFlow
        options={OPTIONS}
        catalogue={catalogue}
        locale="en"
        labels={labels}
        homeLabels={homeLabels}
        currencies={["EUR"]}
        failureMessages={failureMessages}
        createAccountAction={noopAction}
        createBankAccountAction={noopAction}
      />,
    );
    chooseFile(
      container?.querySelector<HTMLInputElement>("#finances-file") ?? null,
      new File(["statement"], "extracto.pdf", { type: "application/pdf" }),
    );
    await act(async () => {
      extractButton()!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      extractPending.resolve({ ok: true, value: review([row()]) });
      await extractPending.promise;
    });
    click(byTestId("finances-review-continue"));
    expect(byTestId("finances-import-confirm")).not.toBeNull();

    const confirmPending = deferred<MockResult>();
    apiMocks.requestConfirmImport.mockReturnValue(confirmPending.promise);
    await act(async () => {
      confirmButton()!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const overlay = byTestId("finances-confirm-progress")!;
    expect(overlay).not.toBeNull();
    expect(overlay.textContent).toContain(labels.confirming);

    await act(async () => {
      confirmPending.resolve({
        ok: false,
        failure: { code: "conflict", reason: "review_expired", requestId: null },
      });
      await confirmPending.promise;
    });
    expect(byTestId("finances-confirm-progress")).toBeNull();
    expect(container!.textContent).toContain("The review expired. Upload the statement again.");
    expect(document.body.style.overflow).toBe("");
  });

  it("shows the blocking overlay in the confirm step while submitting", () => {
    let state = createReviewState(review([row()]));
    state = reviewReducer(reviewReducer(state, { type: "setStep", step: 2 }), {
      type: "startSubmit",
    });
    render(
      <ReviewStep
        state={state}
        catalogue={catalogue}
        envelopes={OPTIONS.envelopes}
        options={OPTIONS}
        labels={labels}
        failureMessages={failureMessages}
        locale="en"
        onAction={() => {}}
        onConfirm={() => {}}
        onReset={() => {}}
      />,
    );
    expect(byTestId("finances-confirm-progress")).not.toBeNull();
    expect(byTestId("finances-confirm-progress")!.textContent).toContain(labels.confirming);
    const failed = reviewReducer(state, {
      type: "submitFailed",
      failure: { code: "conflict", reason: "review_expired", requestId: null },
    });
    rerender(
      <ReviewStep
        state={failed}
        catalogue={catalogue}
        envelopes={OPTIONS.envelopes}
        options={OPTIONS}
        labels={labels}
        failureMessages={failureMessages}
        locale="en"
        onAction={() => {}}
        onConfirm={() => {}}
        onReset={() => {}}
      />,
    );
    expect(byTestId("finances-confirm-progress")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });
});

describe("Finances PWA concept and movement edit modals", () => {
  it("opens the concept edit in a modal, saves every occurrence and discards on cancel or Escape", () => {
    const first = row({ row_id: "55555555-5555-4555-8555-555555555551" });
    const second = row({ row_id: "55555555-5555-4555-8555-555555555552" });
    let latest = reviewReducer(createReviewState(review([first, second])), {
      type: "setStep",
      step: 2,
    });
    render(<Harness initial={latest} onState={(state) => { latest = state; }} />);

    const card = byTestId("finances-concept-card-debit:compra mercadona")!;
    expect(card).not.toBeNull();
    expect(card.querySelectorAll("select").length).toBe(0);
    expect(byTestId("finances-concept-edit-dialog")).toBeNull();

    click(card.querySelector('[data-testid="finances-concept-edit-debit:compra mercadona"]'));
    let modal = byTestId("finances-concept-edit-dialog")!;
    expect(modal).not.toBeNull();
    expect(modal.getAttribute("role")).toBe("dialog");
    expect(modal.getAttribute("aria-modal")).toBe("true");
    expect(modal.textContent).toContain("COMPRA MERCADONA");
    expect(modal.textContent).toContain("Movements: 2");
    expect(modal.textContent).toContain("Total");
    expect(document.activeElement?.tagName).toBe("SELECT");
    expect(document.body.style.overflow).toBe("hidden");

    changeSelect(modal.querySelector('select[id$="-beneficiary"]'), "children");
    click(byTestId("finances-edit-cancel"));
    expect(byTestId("finances-concept-edit-dialog")).toBeNull();
    expect(latest.rows.map((entry) => entry.beneficiary)).toEqual(["household", "household"]);

    click(card.querySelector('[data-testid="finances-concept-edit-debit:compra mercadona"]'));
    modal = byTestId("finances-concept-edit-dialog")!;
    changeSelect(modal.querySelector('select[id$="-beneficiary"]'), "children");
    click(byTestId("finances-edit-save"));
    expect(byTestId("finances-concept-edit-dialog")).toBeNull();
    expect(latest.rows.map((entry) => entry.beneficiary)).toEqual(["children", "children"]);
    expect(card.querySelectorAll("select").length).toBe(0);
    expect(document.body.style.overflow).toBe("");

    click(card.querySelector('[data-testid="finances-concept-edit-debit:compra mercadona"]'));
    modal = byTestId("finances-concept-edit-dialog")!;
    changeSelect(modal.querySelector('select[id$="-beneficiary"]'), "me");
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(byTestId("finances-concept-edit-dialog")).toBeNull();
    expect(latest.rows.map((entry) => entry.beneficiary)).toEqual(["children", "children"]);
    expect(document.body.style.overflow).toBe("");
  });

  it("edits a step 3 movement in its own full-screen modal without inline fields", () => {
    const first = row({ row_id: "55555555-5555-4555-8555-555555555551" });
    const second = row({ row_id: "55555555-5555-4555-8555-555555555552" });
    let state = createReviewState(review([first, second]));
    state = reviewReducer(state, {
      type: "individualizeConcept",
      conceptKey: "debit:compra mercadona",
    });
    state = reviewReducer(state, { type: "setStep", step: 2 });
    state = reviewReducer(state, { type: "setStep", step: 3 });
    let latest = state;
    render(<Harness initial={latest} onState={(next) => { latest = next; }} />);

    const rowCard = byTestId(`review-row-${first.row_id}`)!;
    expect(rowCard.querySelectorAll("select").length).toBe(0);

    click(byTestId(`finances-row-edit-${first.row_id}`));
    let modal = byTestId("finances-movement-edit-dialog")!;
    expect(modal.textContent).toContain("COMPRA MERCADONA");
    expect(modal.textContent).toContain("Out");
    expect(modal.textContent).toContain("-€42.50");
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

describe("Finances PWA concept movements modal", () => {
  it("opens movements in a modal, keeps selection and identical controls and closes with button, Escape or backdrop", () => {
    const first = row({
      row_id: "55555555-5555-4555-8555-555555555551",
      occurred_on: "2026-11-04",
      amount_minor: -4250,
      identical_in_batch: true,
    });
    const second = row({
      row_id: "55555555-5555-4555-8555-555555555552",
      occurred_on: "2026-11-04",
      amount_minor: -4250,
      identical_in_batch: true,
    });
    let latest = reviewReducer(createReviewState(review([first, second])), {
      type: "setStep",
      step: 2,
    });
    render(<Harness initial={latest} onState={(state) => { latest = state; }} />);

    const card = byTestId("finances-concept-card-debit:compra mercadona")!;
    expect(card.querySelector("details")).toBeNull();
    expect(card.querySelector('[data-testid^="review-row-"]')).toBeNull();
    expect(card.textContent).toContain(labels.seeMovements);

    click(card.querySelector('[data-testid="finances-concept-movements-debit:compra mercadona"]'));
    const modal = byTestId("finances-concept-movements-dialog")!;
    expect(modal).not.toBeNull();
    expect(modal.getAttribute("role")).toBe("dialog");
    expect(modal.getAttribute("aria-modal")).toBe("true");
    expect(modal.textContent).toContain("COMPRA MERCADONA");
    expect(modal.textContent).toContain("Movements: 2");
    expect(modal.textContent).toContain("Out");
    expect(modal.textContent).toContain("Total");
    expect(document.activeElement).toBe(byTestId("finances-movements-close"));
    expect(document.body.style.overflow).toBe("hidden");

    const firstRow = modal.querySelector<HTMLElement>(`[data-testid="review-row-${first.row_id}"]`)!;
    expect(firstRow).not.toBeNull();
    expect(firstRow.textContent).toContain(labels.identicalWarning);
    expect(firstRow.querySelector(".app-fin-badge")?.textContent).toContain(labels.medium);

    click(firstRow.querySelector('input[type="checkbox"]'));
    expect(latest.rows.find((entry) => entry.row_id === first.row_id)?.selected).toBe(false);

    const dropOne = Array.from(firstRow.querySelectorAll("button")).find(
      (button) => button.textContent === labels.dropOne,
    );
    click(dropOne ?? null);
    expect(latest.rows.map((entry) => entry.row_id)).toEqual([first.row_id]);
    expect(latest.rows[0]!.identical_in_batch).toBe(false);
    expect(modal.querySelector(`[data-testid="review-row-${second.row_id}"]`)).toBeNull();
    expect(byTestId("finances-concept-movements-dialog")).not.toBeNull();

    click(byTestId("finances-movements-close"));
    expect(byTestId("finances-concept-movements-dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
    expect(card.querySelector('[data-testid^="review-row-"]')).toBeNull();

    click(card.querySelector('[data-testid="finances-concept-movements-debit:compra mercadona"]'));
    act(() => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
      );
    });
    expect(byTestId("finances-concept-movements-dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");

    click(card.querySelector('[data-testid="finances-concept-movements-debit:compra mercadona"]'));
    click(container!.querySelector(".app-fin-edit-scrim"));
    expect(byTestId("finances-concept-movements-dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });

  it("opens movements from a blocking concept card as a modal", () => {
    const missing = row({
      row_id: "55555555-5555-4555-8555-555555555551",
      category_key: null,
    });
    render(
      <Harness
        initial={createReviewState(review([missing]))}
        onState={() => {}}
      />,
    );
    const card = byTestId("finances-concept-card-debit:compra mercadona")!;
    expect(card.querySelector("details")).toBeNull();
    click(card.querySelector('[data-testid="finances-concept-movements-debit:compra mercadona"]'));
    expect(byTestId("finances-concept-movements-dialog")).not.toBeNull();
  });
});

describe("Finances PWA confirm progress", () => {
  it("shows the blocking overlay before building the payload for a large review and never double submits", async () => {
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
      <FinancesImportFlow
        options={OPTIONS}
        catalogue={catalogue}
        locale="en"
        labels={labels}
        homeLabels={homeLabels}
        currencies={["EUR"]}
        failureMessages={failureMessages}
        createAccountAction={noopAction}
        createBankAccountAction={noopAction}
      />,
    );
    chooseFile(
      container?.querySelector<HTMLInputElement>("#finances-file") ?? null,
      new File(["statement"], "extracto.pdf", { type: "application/pdf" }),
    );
    await act(async () => {
      extractButton()!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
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
      confirmButton()!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(byTestId("finances-confirm-progress")).not.toBeNull();
    expect(apiMocks.requestConfirmImport).toHaveBeenCalledTimes(1);
    expect(progressAtRequest).toBe(true);
    expect(capturedPayload!.rows).toHaveLength(375);
    expect(confirmButton()!.disabled).toBe(true);
    expect(confirmButton()!.textContent).toContain(labels.confirming);

    click(confirmButton());
    expect(apiMocks.requestConfirmImport).toHaveBeenCalledTimes(1);

    await act(async () => {
      confirmPending.resolve({
        ok: false,
        failure: { code: "conflict", reason: "review_expired", requestId: null },
      });
      await confirmPending.promise;
    });
    expect(byTestId("finances-confirm-progress")).toBeNull();
    expect(container!.textContent).toContain("The review expired. Upload the statement again.");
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

describe("Finances review clarity (PWA)", () => {
  it("shows the category icon and colour, labelled attribute chips and an uncategorised warning", () => {
    const categorised = row();
    let state = createReviewState(review([categorised]));
    state = reviewReducer(state, { type: "setStep", step: 2 });
    render(<Harness initial={state} onState={() => {}} />);

    const chip = byTestId(`finances-pwa-concept-${categorised.row_id}-category`)!;
    expect(chip).not.toBeNull();
    expect(chip.getAttribute("data-color-slot")).toBe("amber");
    expect(chip.textContent).toContain("Groceries");
    expect(byTestId(`finances-pwa-concept-icon-${categorised.row_id}`)).not.toBeNull();
    expect(chip.querySelector('[data-icon="shopping-cart"]')).not.toBeNull();
    expect(byTestId(`finances-pwa-concept-${categorised.row_id}-attr-nature`)?.textContent).toContain(
      "Regular expense",
    );
    expect(byTestId(`finances-pwa-concept-${categorised.row_id}-attr-nature`)?.textContent).toContain(
      "Nature",
    );
    for (const field of ["recurring", "cost_type", "beneficiary", "reimbursable", "envelope"]) {
      expect(byTestId(`finances-pwa-concept-${categorised.row_id}-attr-${field}`)).not.toBeNull();
    }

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
          envelopes={OPTIONS.envelopes}
          options={OPTIONS}
          labels={labels}
          failureMessages={failureMessages}
          locale="en"
          onAction={() => {}}
          onConfirm={() => {}}
          onReset={() => {}}
        />,
      );
    });
    const warning = byTestId(`finances-pwa-concept-${uncategorised.row_id}-category`)!;
    expect(warning.getAttribute("data-uncategorised")).toBe("true");
    expect(warning.textContent).toContain("No category");
    expect(warning.querySelector('[data-icon-kind="warning"]')).not.toBeNull();
  });

  it("locks subscription values, shows the classification chips in the modal and keeps Escape for the picker", () => {
    let latest = reviewReducer(
      createReviewState(review([row({ nature: "one_off", recurring: "no", cost_type: "variable" })])),
      { type: "setStep", step: 2 },
    );
    render(<Harness initial={latest} onState={(next) => { latest = next; }} />);
    click(byTestId("finances-concept-edit-debit:compra mercadona"));
    const modal = byTestId("finances-concept-edit-dialog")!;
    const trigger = modal.querySelector<HTMLButtonElement>(
      'button[id="pwa-concept-edit-debit-compra-mercadona-category"]',
    )!;
    expect(trigger.getAttribute("role")).toBe("combobox");
    expect(trigger.getAttribute("data-color-slot")).toBe("amber");
    expect(byTestId("finances-edit-classification-category")?.textContent).toContain("Groceries");

    const nature = modal.querySelector<HTMLSelectElement>(
      'select[id="pwa-concept-edit-debit-compra-mercadona-nature"]',
    )!;
    const recurring = modal.querySelector<HTMLSelectElement>(
      'select[id="pwa-concept-edit-debit-compra-mercadona-recurring"]',
    )!;
    const cost = modal.querySelector<HTMLSelectElement>(
      'select[id="pwa-concept-edit-debit-compra-mercadona-cost-type"]',
    )!;
    changeSelect(nature, "subscription");
    expect(recurring.value).toBe("yes");
    expect(cost.value).toBe("fixed");
    expect(recurring.querySelector<HTMLOptionElement>('option[value="no"]')?.disabled).toBe(true);
    expect(cost.querySelector<HTMLOptionElement>('option[value="variable"]')?.disabled).toBe(true);
    expect(recurring.textContent).toContain("Yes (subscription)");
    expect(cost.textContent).toContain("Fixed (subscription)");
    expect(
      byTestId("pwa-concept-edit-debit-compra-mercadona-subscription-hint")?.textContent,
    ).toContain("A subscription is always recurring and fixed cost.");
    expect(byTestId("finances-edit-classification-attr-recurring")?.textContent).toContain(
      "Yes (subscription)",
    );
    changeSelect(recurring, "no");
    changeSelect(cost, "variable");
    expect(recurring.value).toBe("yes");
    expect(cost.value).toBe("fixed");

    click(trigger);
    const picker = modal.querySelector<HTMLElement>('[data-testid$="-category-picker-dialog"]')!;
    const search = picker.querySelector<HTMLInputElement>('[data-testid$="-category-picker-search"]')!;
    expect(search.getAttribute("placeholder")).toBe("Search category…");
    typeInto(search, "formacion");
    expect(
      picker.querySelector('[data-testid$="-category-picker-option-food.groceries"]'),
    ).toBeNull();
    keyDown(search, "Escape");
    expect(modal.querySelector('[data-testid$="-category-picker-dialog"]')).toBeNull();
    expect(byTestId("finances-concept-edit-dialog")).not.toBeNull();

    click(trigger);
    const pickerAgain = modal.querySelector<HTMLElement>('[data-testid$="-category-picker-dialog"]')!;
    const searchAgain = pickerAgain.querySelector<HTMLInputElement>(
      '[data-testid$="-category-picker-search"]',
    )!;
    typeInto(searchAgain, "train");
    click(pickerAgain.querySelector('[data-testid$="-category-picker-option-trabajo.training"]'));
    expect(modal.querySelector('[data-testid$="-category-picker-dialog"]')).toBeNull();
    expect(trigger.textContent).toContain("Training");
    click(byTestId("finances-edit-save"));
    expect(latest.rows[0]).toMatchObject({
      category_key: "trabajo.training",
      nature: "subscription",
      recurring: "yes",
      cost_type: "fixed",
    });
  });
});

describe("Finances review clarity (PWA step 3)", () => {
  it("shows the category chip and attribute chips on an individual movement card", () => {
    const only = row({ row_id: "55555555-5555-4555-8555-555555555553" });
    let state = createReviewState(review([only]));
    state = reviewReducer(state, { type: "individualizeConcept", conceptKey: "debit:compra mercadona" });
    state = reviewReducer(state, { type: "setStep", step: 2 });
    state = reviewReducer(state, { type: "setStep", step: 3 });
    render(<Harness initial={state} onState={() => {}} />);
    expect(byTestId(`finances-pwa-row-${only.row_id}-category`)?.textContent).toContain("Groceries");
    expect(byTestId(`finances-pwa-row-${only.row_id}-attr-nature`)?.textContent).toContain(
      "Regular expense",
    );
  });
});
