import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { RecurringSeriesView, RecurringView } from "@027apps/finances/recurring.js";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import { FinancesRecurringScreen } from "./recurring-screen";
import { recurringScopeKey } from "@027apps/finances/admin/recurring/page";

const messages = JSON.parse(
  readFileSync(new URL("../../../../../packages/finances/locales/es.json", import.meta.url), "utf8"),
) as TranslationMap;
const catalogue = localizedCatalogue("es");
const ACCOUNT = "11111111-1111-4111-8111-111111111111";

function series(overrides: Partial<RecurringSeriesView> = {}): RecurringSeriesView {
  return {
    series_key: "netflix",
    label: "NETFLIX.COM",
    category_key: "leisure.subscriptions",
    group_key: "leisure",
    source: "detected",
    status: "detected",
    confirmed: false,
    muted: false,
    frequency: "monthly",
    typical_interval_days: 30,
    occurrence_count: 3,
    first_seen_on: "2026-09-15",
    last_seen_on: "2026-11-15",
    next_estimated_on: "2026-12-15",
    last_amount_minor: 1299,
    average_amount_minor: 1299,
    monthly_cost_minor: 1299,
    annual_cost_minor: 15588,
    price_changed: false,
    price_trend: "stable",
    ...overrides,
  };
}

function view(overrides: Partial<RecurringView> = {}): RecurringView {
  return {
    account_id: ACCOUNT,
    currency: "EUR",
    monthly_total_minor: 2299,
    annual_total_minor: 27588,
    series: [
      series(),
      series({
        series_key: "seguro coche",
        label: "SEGURO COCHE",
        category_key: "vehicle.insurance",
        group_key: "vehicle",
        source: "marked",
        status: "confirmed",
        confirmed: true,
        occurrence_count: 1,
        frequency: "annual",
        typical_interval_days: 365,
        next_estimated_on: "2027-03-10",
        last_amount_minor: 13000,
        average_amount_minor: 12000,
        monthly_cost_minor: 1000,
        annual_cost_minor: 12000,
        price_changed: true,
        price_trend: "increase",
      }),
    ],
    ...overrides,
  };
}

const accounts = [{ id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" }];

describe("FinancesRecurringScreen (panel)", () => {
  it("builds a distinct remount key for each group and bank scope", () => {
    expect(recurringScopeKey(ACCOUNT, null)).toBe(`${ACCOUNT}:all`);
    expect(recurringScopeKey(ACCOUNT, "bank-1")).toBe(`${ACCOUNT}:bank-1`);
    expect(recurringScopeKey(ACCOUNT, "bank-1")).not.toBe(recurringScopeKey(ACCOUNT, "bank-2"));
  });
  it("renders summary totals, rows with badges and owner actions", () => {
    const html = renderToStaticMarkup(
      <FinancesRecurringScreen
        initial={view()}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain('data-testid="finances-recurring"');
    expect(html).toContain("Gastos recurrentes");
    expect(html).toContain(formatMoney(2299, "EUR", "es"));
    expect(html).toContain(formatMoney(27588, "EUR", "es"));
    expect(html).toContain('data-testid="finances-recurring-row-netflix"');
    expect(html).toContain('data-testid="finances-recurring-row-seguro coche"');
    expect(html).toContain("NETFLIX.COM");
    expect(html).toContain("Streaming y suscripciones");
    expect(html).toContain("Mensual");
    expect(html).toContain("3 ocurrencias");
    expect(html).toContain("Detectado");
    expect(html).toContain("Confirmado");
    expect(html).toContain("Precio subido");
    expect(html).toContain("Estimado");
    expect(html).toContain(formatCalendarDate("2026-12-15", "es"));
    expect(html).toContain('data-testid="finances-recurring-confirm-netflix"');
    expect(html).toContain('data-testid="finances-recurring-mute-netflix"');
    // The already confirmed series offers silence but no confirm again.
    expect(html).not.toContain('data-testid="finances-recurring-confirm-seguro coche"');
    expect(html).toContain('data-testid="finances-recurring-mute-seguro coche"');
    expect(html).toContain("Confirmar NETFLIX.COM");
    expect(html).toContain("Silenciar NETFLIX.COM");
    expect(html).toContain("Los totales excluyen los gastos recurrentes silenciados.");
  });

  it("shows muted rows with a restore action and no confirm or silence", () => {
    const html = renderToStaticMarkup(
      <FinancesRecurringScreen
        initial={view({
          series: [
            series({
              series_key: "agua",
              label: "AGUA",
              category_key: "utilities.water",
              group_key: "utilities",
              status: "muted",
              muted: true,
            }),
          ],
        })}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain('data-status="muted"');
    expect(html).toContain("Silenciada");
    expect(html).toContain('data-testid="finances-recurring-restore-agua"');
    expect(html).toContain("Restaurar AGUA");
    expect(html).not.toContain('data-testid="finances-recurring-confirm-agua"');
    expect(html).not.toContain('data-testid="finances-recurring-mute-agua"');
  });

  it("gives a viewer a read-only list with the viewer note and no actions", () => {
    const html = renderToStaticMarkup(
      <FinancesRecurringScreen
        initial={view()}
        accounts={[{ ...accounts[0]!, role: "viewer" }]}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain("Un lector puede ver los gastos recurrentes, pero no puede confirmarlos ni silenciarlos.");
    expect(html).toContain('data-testid="finances-recurring-row-netflix"');
    expect(html).not.toContain('data-testid="finances-recurring-confirm-netflix"');
    expect(html).not.toContain('data-testid="finances-recurring-mute-netflix"');
  });

  it("shows the empty state, the account picker and a load error", () => {
    const empty = renderToStaticMarkup(
      <FinancesRecurringScreen
        initial={view({ series: [], monthly_total_minor: 0, annual_total_minor: 0 })}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(empty).toContain('data-testid="finances-recurring-empty"');
    expect(empty).toContain("Aún no se han detectado gastos recurrentes.");

    const multi = renderToStaticMarkup(
      <FinancesRecurringScreen
        initial={view()}
        accounts={[
          ...accounts,
          { id: "22222222-2222-4222-8222-222222222222", name: "Casa", base_currency: "EUR", role: "member" },
        ]}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(multi).toContain('data-testid="finances-recurring-account"');
    expect(multi).toContain("Casa");

    const failed = renderToStaticMarkup(
      <FinancesRecurringScreen
        initial={null}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(failed).toContain("No se pudieron cargar los gastos recurrentes.");

    const noAccounts = renderToStaticMarkup(
      <FinancesRecurringScreen
        initial={null}
        accounts={[]}
        initialAccountId={null}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(noAccounts).toContain("Aún no hay grupos. Crea antes un grupo y una cuenta bancaria.");
  });
});
