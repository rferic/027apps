import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FinancesTabs } from "./header";
import { financesTabLabels } from "@/lib/app/finances-labels";
import { pwaTranslator } from "@/lib/pwa/i18n";

const ACCOUNT = "11111111-1111-4111-8111-111111111111";

describe("Finances PWA tabs", () => {
  it("shows every group tab in order, including Bank accounts and Members, with no Overview", () => {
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
      "Importar",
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
    expect(html).not.toContain("Resumen");
    expect(html).not.toContain("Overview");
    expect(html).toContain('aria-current="page"');
  });
});
