import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import FinancesImport from "@027apps/finances/admin/import/page";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type { TranslationMap } from "@027apps/i18n/types.js";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";

const messages = JSON.parse(
  readFileSync(
    new URL("../../../../../packages/finances/locales/es.json", import.meta.url),
    "utf8",
  ),
) as TranslationMap;

function context(searchParams: Record<string, string> = {}): ModulePageContext {
  return {
    moduleKey: "finances",
    caller: { kind: "session", userId: "33333333-3333-4333-8333-333333333333", role: "admin" },
    locale: "es",
    messages,
    searchParams,
    db: {
      async query(sql: string) {
        if (sql.includes("from module_finances.accounts")) {
          return {
            rows: [{ id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" }],
          };
        }
        if (sql.includes("from module_finances.bank_accounts")) {
          return {
            rows: [
              {
                id: "22222222-2222-4222-8222-222222222222",
                account_id: ACCOUNT,
                name: "Cuenta nómina",
                institution: null,
                kind: "checking",
                currency: "EUR",
                iban_last4: null,
              },
            ],
          };
        }
        if (sql.includes("from module_finances.envelopes")) return { rows: [] };
        if (sql.includes("from public.currencies")) {
          return { rows: [{ code: "EUR" }, { code: "USD" }] };
        }
        if (sql.includes("from public.settings")) return { rows: [{ value: "EUR" }] };
        if (sql.includes("count(*)")) return { rows: [{ total: 60 }] };
        if (sql.includes("from module_finances.movements")) return { rows: [] };
        throw new Error(`unexpected query: ${sql}`);
      },
    },
  };
}

function Review({ locale, currencies }: { locale: string; currencies: string[] }) {
  return (
    <p>
      review:{locale}:{currencies.join(",")}
    </p>
  );
}

function List({ initialMovements }: { initialMovements: unknown[] }) {
  return <p>movements:{initialMovements.length}</p>;
}

describe("Finances import page", () => {
  it("injects the review and movements list and paginates the movements query", async () => {
    const html = renderToStaticMarkup(
      await FinancesImport({
        context: context({ account: ACCOUNT, mpage: "2" }),
        Review,
        MovementsList: List,
      }),
    );
    expect(html).toContain("review:es:EUR,USD");
    expect(html).toContain("movements:0");
    expect(html).toContain('aria-label="Paginación"');
    expect(html).toContain(`/panel/finances/import?account=${ACCOUNT}#movements`);
    expect(html).toContain(`/panel/finances/import?account=${ACCOUNT}&amp;mpage=3#movements`);
  });

  it("renders without the injected components when the wrapper does not provide them", async () => {
    const html = renderToStaticMarkup(await FinancesImport({ context: context() }));
    expect(html).not.toContain("review:");
    expect(html).not.toContain("movements:");
  });
});
