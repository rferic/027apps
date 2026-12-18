import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
}));
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { MovementBulkResult } from "@/lib/finances-client";
import {
  financesFailureMessages,
  financesMovementsLabels,
} from "@/lib/app/finances-labels";
import { emptyFinancesFilters } from "@/lib/app/finances-filters";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { FinancesBulkPreview } from "./bulk-sheet";

const tr = pwaTranslator("en");
const labels = financesMovementsLabels(tr);
const failureMessages = financesFailureMessages(tr);
const catalogue = localizedCatalogue("en");

function result(overrides: Partial<MovementBulkResult> = {}): MovementBulkResult {
  return {
    dry_run: true,
    matched_count: 2,
    updated_count: 0,
    rule_updated: false,
    distinct_concepts: 1,
    learn_rule_possible: true,
    truncated: false,
    sample: [
      {
        id: "44444444-4444-4444-8444-444444444444",
        occurred_on: "2026-11-03",
        concept: "COMPRA MERCADONA",
        amount_minor: -4250,
        currency: "EUR",
        category_key: "food.groceries",
        normalized_concept: "mercadona",
      },
    ],
    ...overrides,
  };
}

describe("PWA bulk sheet preview", () => {
  it("renders the count, sample, enabled rule checkbox and confirmation", () => {
    const html = renderToStaticMarkup(
      <FinancesBulkPreview
        preview={result()}
        learnRule={false}
        busy={false}
        failure={null}
        catalogue={catalogue}
        labels={labels}
        failureMessages={failureMessages}
        locale="en"
        onLearnRuleChange={() => undefined}
        onBack={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(html).toContain("2 movements will be updated");
    expect(html).toContain("COMPRA MERCADONA");
    expect(html).toContain("Also update this merchant&#x27;s rule");
    expect(html).not.toMatch(/data-testid="finances-pwa-bulk-learn-rule"[^>]*disabled/);
    expect(html).toContain("Apply to 2 movements");
  });

  it("disables the rule checkbox when several concepts are matched", () => {
    const html = renderToStaticMarkup(
      <FinancesBulkPreview
        preview={result({ distinct_concepts: 2, learn_rule_possible: false })}
        learnRule={false}
        busy={false}
        failure={null}
        catalogue={catalogue}
        labels={labels}
        failureMessages={failureMessages}
        locale="en"
        onLearnRuleChange={() => undefined}
        onBack={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(html).toMatch(/data-testid="finances-pwa-bulk-learn-rule"[^>]*disabled/);
    expect(html).toContain(
      "The filtered movements have several concepts; narrow the filter to one merchant to update its rule",
    );
  });

  it("shows zero warnings and disables confirmation", () => {
    const html = renderToStaticMarkup(
      <FinancesBulkPreview
        preview={result({ matched_count: 0, distinct_concepts: 0, learn_rule_possible: false, sample: [] })}
        learnRule={false}
        busy={false}
        failure={null}
        catalogue={catalogue}
        labels={labels}
        failureMessages={failureMessages}
        locale="en"
        onLearnRuleChange={() => undefined}
        onBack={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(html).toContain('data-testid="finances-pwa-bulk-zero"');
    expect(html).toMatch(/data-testid="finances-pwa-bulk-confirm"[^>]*disabled/);
  });

  it("shows server failures inline", () => {
    const html = renderToStaticMarkup(
      <FinancesBulkPreview
        preview={result()}
        learnRule={false}
        busy={false}
        failure={{ code: "validation_failed", reason: "too_many_movements", requestId: "req-2" }}
        catalogue={catalogue}
        labels={labels}
        failureMessages={failureMessages}
        locale="en"
        onLearnRuleChange={() => undefined}
        onBack={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(html).toContain('data-testid="finances-pwa-bulk-failure"');
    expect(html).toContain("Too many movements match this filter. Narrow the dates or filters.");
  });
});

describe("PWA bulk entry point", () => {
  it("renders the bulk button only for editors", async () => {
    const { FinancesMovementsView } = await import("./movements-view");
    const baseProps = {
      initialMovements: [],
      catalogue,
      envelopes: [],
      labels,
      failureMessages,
      locale: "en" as const,
      filters: emptyFinancesFilters(),
      accountId: "11111111-1111-4111-8111-111111111111",
    };
    const writable = renderToStaticMarkup(<FinancesMovementsView {...baseProps} writable />);
    expect(writable).toContain('data-testid="finances-pwa-open-bulk"');
    expect(writable).toContain("Bulk action");
    const viewer = renderToStaticMarkup(<FinancesMovementsView {...baseProps} writable={false} />);
    expect(viewer).not.toContain('data-testid="finances-pwa-open-bulk"');
  });
});
