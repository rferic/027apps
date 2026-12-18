// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactElement } from "react";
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
import { failureLabel } from "@/lib/finances-errors";
import { FinancesImportReview } from "./import-review";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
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
  envelopes: [],
};

function checksum(): ChecksumResult {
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
  };
}

function row(): ReviewRow {
  return {
    row_id: "55555555-5555-4555-8555-555555555551",
    occurred_on: "2026-11-03",
    amount_minor: -4250,
    direction: "debit",
    concept: "COMPRA MERCADONA",
    normalized_concept: "compra mercadona",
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
  };
}

function review(): StatementReview {
  return {
    format: "csv",
    account_id: ACCOUNT,
    bank_account_id: BANK,
    period_start: "2026-11-03",
    period_end: "2026-11-17",
    currency: "EUR",
    rows: [row()],
    row_count: 1,
    checksum: checksum(),
    checksum_ok: true,
    checksum_ack_required: false,
    profile: null,
    profile_detected: true,
    warnings: [],
    dropped_rows: 0,
    already_imported_count: 0,
    already_imported_all: false,
    review_token: "token",
    token_expires_at: "2026-11-08T12:00:00.000Z",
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

function byTestId(id: string): HTMLElement | null {
  return container?.querySelector<HTMLElement>(`[data-testid="${id}"]`) ?? null;
}

function chooseFile(input: HTMLInputElement | null, file: File) {
  expect(input).not.toBeNull();
  Object.defineProperty(input!, "files", { configurable: true, value: [file] });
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

function renderFlow() {
  render(
    <FinancesImportReview
      options={options}
      catalogue={catalogue}
      messages={messages}
      locale="es"
    />,
  );
}

describe("Finances import progress wiring (panel)", () => {
  it("shows the blocking extraction modal while pending and closes it on error", async () => {
    const pending = deferred<unknown>();
    apiMocks.requestExtractStatement.mockReturnValue(pending.promise);
    renderFlow();
    chooseFile(
      container?.querySelector<HTMLInputElement>("#finances-file") ?? null,
      new File(["statement"], "extracto.pdf", { type: "application/pdf" }),
    );
    await act(async () => {
      byTestId("finances-extract")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const progress = byTestId("finances-extract-progress")!;
    expect(progress).not.toBeNull();
    expect(progress.closest("dialog")?.open).toBe(true);
    expect(progress.textContent).toContain("Analizando extracto…");
    expect(document.body.style.overflow).toBe("hidden");

    const failure = { code: "validation_failed", reason: "pdf_encrypted", requestId: null };
    await act(async () => {
      pending.resolve({ ok: false, failure });
      await pending.promise;
    });
    expect(byTestId("finances-extract-progress")).toBeNull();
    expect(container!.textContent).toContain(failureLabel(failure, messages));
    expect(document.body.style.overflow).toBe("");
  });

  it("shows the chunk batch progress in the blocking modal while parts run", async () => {
    const pending = deferred<unknown>();
    apiMocks.requestExtractStatement.mockImplementation(
      async (input: { onProgress?: (progress: { completed: number; total: number; stage: string }) => void }) => {
        input.onProgress?.({ completed: 1, total: 5, stage: "parts" });
        return pending.promise;
      },
    );
    renderFlow();
    chooseFile(
      container?.querySelector<HTMLInputElement>("#finances-file") ?? null,
      new File(["Concepto;Fecha;Importe;Saldo\nA;01/09/2026;-1.00;0.00"], "extracto.csv", {
        type: "text/csv",
      }),
    );
    await act(async () => {
      byTestId("finances-extract")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const progress = byTestId("finances-extract-progress")!;
    expect(progress).not.toBeNull();
    expect(progress.textContent).toContain("Interpretando lote 2 de 5");
    await act(async () => {
      pending.resolve({
        ok: false,
        failure: { code: "validation_failed", reason: "parser_error", requestId: null },
      });
      await pending.promise;
    });
    expect(byTestId("finances-extract-progress")).toBeNull();
  });

  it("shows the blocking confirm modal while pending and closes it on error", async () => {
    apiMocks.requestExtractStatement.mockResolvedValue({ ok: true, value: review() });
    const confirmPending = deferred<unknown>();
    apiMocks.requestConfirmImport.mockReturnValue(confirmPending.promise);
    renderFlow();
    chooseFile(
      container?.querySelector<HTMLInputElement>("#finances-file") ?? null,
      new File(["statement"], "extracto.pdf", { type: "application/pdf" }),
    );
    await act(async () => {
      byTestId("finances-extract")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(byTestId("finances-review-continue")).not.toBeNull();
    act(() => {
      byTestId("finances-review-continue")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(byTestId("finances-import-confirm")).not.toBeNull();
    await act(async () => {
      byTestId("finances-import-confirm")!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    const progress = byTestId("finances-confirm-progress")!;
    expect(progress).not.toBeNull();
    expect(progress.textContent).toContain("Confirmando…");
    expect(document.body.style.overflow).toBe("hidden");

    const failure = { code: "conflict", reason: "review_expired", requestId: null };
    await act(async () => {
      confirmPending.resolve({ ok: false, failure });
      await confirmPending.promise;
    });
    expect(byTestId("finances-confirm-progress")).toBeNull();
    expect(container!.textContent).toContain(failureLabel(failure, messages));
    expect(document.body.style.overflow).toBe("");
  });
});
