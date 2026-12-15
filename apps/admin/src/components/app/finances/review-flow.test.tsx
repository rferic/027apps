import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { ReviewRow, StatementReview } from "@027apps/finances/extraction/types.js";
import type { ImportOptions } from "@027apps/finances/movements.js";
import {
  applyActions,
  buildConfirmPayload,
  createReviewState,
  type ReviewState,
} from "@/components/finances/review-state";
import {
  financesFailureMessages,
  financesHomeLabels,
  financesImportLabels,
} from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";
import {
  FinancesImportFlow,
  ResultStep,
  ReviewStep,
  MAX_STATEMENT_BYTES,
} from "./review-flow";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), refresh: vi.fn() }),
}));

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

function row(overrides: Partial<ReviewRow> = {}): ReviewRow {
  return {
    row_id: "55555555-5555-4555-8555-555555555551",
    occurred_on: "2026-11-04",
    amount_minor: -4250,
    direction: "debit",
    concept: "COMPRA MERCADONA",
    normalized_concept: "mercadona",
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
    model_estimate: 0.91,
    balance_after_minor: null,
    category_variable: false,
    ...overrides,
  };
}

function reviewState(overrides: Partial<StatementReview> = {}): ReviewState {
  const review: StatementReview = {
    format: "csv",
    account_id: ACCOUNT,
    bank_account_id: BANK,
    period_start: "2026-11-01",
    period_end: "2026-11-30",
    currency: "EUR",
    rows: [
      row(),
      row({ row_id: "55555555-5555-4555-8555-555555555552", identical_in_batch: true }),
      row({
        row_id: "55555555-5555-4555-8555-555555555553",
        identical_in_batch: true,
        concept: "CAFETERIA",
        amount_minor: -420,
      }),
    ],
    row_count: 3,
    checksum: {
      status: "mismatch",
      ok: false,
      ack_required: true,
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
      checks: [
        { key: "balance", declared: -10000, calculated: -12530, difference: -2530, ok: false },
        { key: "total_out", declared: -12932, calculated: -12530, difference: 402, ok: false },
      ],
      continuity: { checked: 0, mismatches: 0, ok: null },
      differences: { balance: -2530 },
    },
    checksum_ok: false,
    checksum_ack_required: true,
    profile: null,
    profile_detected: false,
    warnings: [],
    dropped_rows: 0,
    review_token: "token",
    token_expires_at: "2026-11-04T12:00:00.000Z",
    ...overrides,
  };
  return createReviewState(review);
}

function renderReview(state: ReviewState): string {
  return renderToStaticMarkup(
    <ReviewStep
      state={state}
      catalogue={catalogue}
      envelopes={[{ id: ENVELOPE, account_id: ACCOUNT, name: "Casa", color_slot: "teal" }]}
      options={OPTIONS}
      labels={labels}
      failureMessages={failureMessages}
      locale="en"
      onAction={() => undefined}
      onConfirm={() => undefined}
      onReset={() => undefined}
    />,
  );
}

function renderFlow(options: ImportOptions, initialAccountId?: string | null): string {
  return renderToStaticMarkup(
    <FinancesImportFlow
      options={options}
      catalogue={catalogue}
      locale="en"
      labels={labels}
      homeLabels={homeLabels}
      currencies={["EUR", "USD"]}
      failureMessages={failureMessages}
      createAccountAction={noopAction}
      createBankAccountAction={noopAction}
      initialAccountId={initialAccountId}
    />,
  );
}

describe("Finances PWA import account and bank creation", () => {
  it("offers creating an account inline when there are none", () => {
    const html = renderFlow({ accounts: [], envelopes: [] });
    expect(html).toContain('data-testid="finances-import-no-accounts"');
    expect(html).toContain("There are no accounts yet.");
    expect(html).toContain("Create account");
    expect(html).toContain('href="/app/finances"');
    expect(html).not.toContain('data-testid="finances-import-add-bank"');
  });

  it("offers adding a bank account inline when the selected account has none", () => {
    const html = renderFlow({
      accounts: [{ ...OPTIONS.accounts[0]!, bank_accounts: [] }],
      envelopes: OPTIONS.envelopes,
    });
    expect(html).toContain('data-testid="finances-import-add-bank"');
    expect(html).toContain("Add bank account");
    expect(html).toContain("No bank accounts");
    expect(html).toContain("+ New bank account");
    expect(html).toContain("Account");
    expect(html).toContain("Bank account");
  });

  it("offers adding another bank account from the selector when some already exist", () => {
    const html = renderFlow(OPTIONS);
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("+ New bank account");
    expect(html).not.toContain('data-testid="finances-import-add-bank"');
  });

  it("hides bank-account creation from a viewer and keeps the existing notice", () => {
    const html = renderFlow({
      accounts: [{ ...OPTIONS.accounts[0]!, role: "viewer", bank_accounts: [] }],
      envelopes: OPTIONS.envelopes,
    });
    expect(html).toContain("A viewer can read this account but cannot import statements.");
    expect(html).not.toContain('data-testid="finances-import-add-bank"');
    expect(html).not.toContain("+ New bank account");
  });

  it("preselects the account from ?account= and its first bank account", () => {
    const html = renderFlow(OPTIONS, ACCOUNT);
    expect(html).toMatch(/<option value="11111111-1111-4111-8111-111111111111" selected="">Familia<\/option>/);
    expect(html).toMatch(/<option value="22222222-2222-4222-8222-222222222222" selected="">Cuenta nómina · 4821<\/option>/);
  });
});

describe("Finances PWA review flow", () => {
  it("caps uploads at 4 MB and carries the exact Spanish pre-upload message", () => {
    expect(MAX_STATEMENT_BYTES).toBe(4 * 1024 * 1024);
    const es = pwaTranslator("es");
    expect(es("The file is over 4 MB. Split it by month or export it as CSV.")).toBe(
      "El fichero supera los 4 MB. Divídelo por meses o expórtalo en CSV.",
    );
  });

  it("renders the in-memory review with checksum ack, identical warning, model estimate and disabled confirm", () => {
    const html = renderReview(reviewState());
    expect(html).toContain("This review lives in memory.");
    expect(html).toContain("The statement does not add up.");
    expect(html).toContain("I have reviewed the difference");
    expect(html).toContain("Two identical movements in this extract, are they correct?");
    expect(html).toContain("Drop one");
    expect(html).toContain("Model estimate: 91%");
    expect(html).toContain("Filters");
    expect(html).toMatch(/data-testid="finances-import-confirm"[^>]*disabled/);
  });

  it("marks variable-category rows, disables their rule by default and sends the explicit toggle", () => {
    const state = reviewState({
      checksum: {
        ...reviewState().source.checksum,
        status: "ok",
        ok: true,
        ack_required: false,
        checks: [],
      },
      checksum_ok: true,
      checksum_ack_required: false,
      rows: [row({ category_variable: true, confidence: "medium" })],
    });
    expect(state.rows[0]!.learn_rule).toBe(false);
    expect(buildConfirmPayload(state).rows[0]!.category_variable).toBeUndefined();
    const html = renderReview(state);
    expect(html).toContain("Variable category: it will not be remembered");
    const es = pwaTranslator("es");
    expect(es("Variable category: it will not be remembered")).toBe(
      "Categoría variable: no se recordará",
    );

    const always = applyActions(state, [
      { type: "setCategoryVariable", rowId: state.rows[0]!.row_id, variable: false },
    ]);
    expect(always.rows[0]).toMatchObject({
      category_variable: false,
      category_variable_edited: true,
      learn_rule: true,
    });
    expect(buildConfirmPayload(always).rows[0]!.category_variable).toBe(false);

    const normal = reviewState({
      checksum: {
        ...reviewState().source.checksum,
        status: "ok",
        ok: true,
        ack_required: false,
        checks: [],
      },
      checksum_ok: true,
      checksum_ack_required: false,
      rows: [row({ category_variable: false })],
    });
    expect(normal.rows[0]!.learn_rule).toBe(true);
    const marked = applyActions(normal, [
      { type: "setCategoryVariable", rowId: normal.rows[0]!.row_id, variable: true },
    ]);
    expect(marked.rows[0]).toMatchObject({
      category_variable: true,
      category_variable_edited: true,
      learn_rule: false,
    });
    expect(buildConfirmPayload(marked).rows[0]!.category_variable).toBe(true);
  });

  it("enables Confirm once the checksum is acknowledged", () => {
    const state = applyActions(reviewState(), [{ type: "acknowledge", value: true }]);
    const html = renderReview(state);
    expect(html).not.toMatch(/data-testid="finances-import-confirm"[^>]*disabled/);
  });

  it("shows the uncategorised blocker and keeps Confirm disabled", () => {
    const state = reviewState({
      checksum: {
        ...reviewState().source.checksum,
        status: "ok",
        ok: true,
        ack_required: false,
        checks: [],
      },
      checksum_ok: true,
      checksum_ack_required: false,
      rows: [row({ category_key: null })],
    });
    const html = renderReview(state);
    expect(html).toContain("1 selected rows have no category.");
    expect(html).toMatch(/data-testid="finances-import-confirm"[^>]*disabled/);
  });

  it("shows the account and bank account explicitly in the review summary", () => {
    const html = renderReview(reviewState());
    expect(html).toContain('data-testid="finances-import-destination"');
    expect(html).toContain("Import destination");
    expect(html).toContain("Account");
    expect(html).toContain("Bank account");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
  });

  it("renders the result step with the destination, created and skipped counts and a link to the movements screen", () => {
    const html = renderToStaticMarkup(
      <ResultStep
        result={{
          import_id: "imp-1",
          created: 2,
          currency: "EUR",
          skipped: [
            {
              row_id: "55555555-5555-4555-8555-555555555551",
              reason: "already_imported",
              row: {
                ...row(),
                selected: true,
                learn_rule: false,
              },
            },
          ],
        }}
        accountId={ACCOUNT}
        bankAccountId={BANK}
        options={OPTIONS}
        labels={labels}
        locale="en"
        onReset={() => undefined}
      />,
    );
    expect(html).toContain("Import complete");
    expect(html).toContain("Import destination");
    expect(html).toContain("Familia");
    expect(html).toContain("Cuenta nómina");
    expect(html).toContain("Created 2 movements.");
    expect(html).toContain("COMPRA MERCADONA");
    expect(html).toContain("Already imported");
    expect(html).toContain(`/app/finances/movements?account=${ACCOUNT}`);
  });
});
