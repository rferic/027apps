import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinancesGroupBar, FinancesImportButton, FinancesTabs, financesImportHref } from "./header";
import { financesTabLabels } from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";

describe("Finances PWA tabs", () => {
  it("shows the six group tabs in order, never Import, with no Overview", () => {
    const html = renderToStaticMarkup(
      <FinancesTabs
        current="movements"
        accountId={ACCOUNT}
        labels={financesTabLabels(pwaTranslator("es"))}
      />,
    );
    const labels = [
      "Movimientos",
      "Informe",
      "Presupuestos",
      "Recurrente",
      "Cuentas bancarias",
      "Miembros",
    ];
    let previous = -1;
    for (const label of labels) {
      const index = html.indexOf(`>${label}<`);
      expect(index, label).toBeGreaterThan(previous);
      previous = index;
    }
    expect(html).toContain("app-fin-tabs");
    expect(html).toContain(`href="/app/finances/movements?account=${ACCOUNT}"`);
    expect(html).toContain(`href="/app/finances/bank-accounts?account=${ACCOUNT}"`);
    expect(html).toContain(`href="/app/finances/members?account=${ACCOUNT}"`);
    expect(html).not.toContain("/app/finances/import");
    expect(html).not.toContain(">Importar<");
    expect(html).not.toContain("Resumen");
    expect(html).not.toContain("Overview");
    expect(html).toContain('aria-current="page"');
  });

  it("builds the import destination link with the group and optional bank filter", () => {
    expect(financesImportHref(ACCOUNT)).toBe(`/app/finances/import?account=${ACCOUNT}`);
    expect(financesImportHref(ACCOUNT, "bank-1")).toBe(
      `/app/finances/import?account=${ACCOUNT}&bank_account=bank-1`,
    );
  });

  it("offers a general Import statement action inside the group bar", () => {
    const html = renderToStaticMarkup(
      <FinancesGroupBar
        groupName="Familia"
        changeLabel="Cambiar de grupo"
        importHref={financesImportHref(ACCOUNT, "bank-1")}
        importLabel="Importar extracto"
      >
        <span data-testid="finances-bank-filter">Filtro</span>
      </FinancesGroupBar>,
    );
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain("Importar extracto");
    expect(html).toContain(
      `href="/app/finances/import?account=${ACCOUNT}&amp;bank_account=bank-1"`,
    );
    expect(html).toContain('data-testid="finances-bank-filter"');
    expect(html).toContain("app-fin-import-action");
  });

  it("renders the import button alone when the group bar has no filter", () => {
    const html = renderToStaticMarkup(
      <FinancesImportButton href={financesImportHref(ACCOUNT)} label="Import statement" />,
    );
    expect(html).toContain('data-testid="finances-open-import"');
    expect(html).toContain(`href="/app/finances/import?account=${ACCOUNT}"`);
    expect(html).toContain("Import statement");
  });
});
