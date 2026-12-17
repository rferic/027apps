import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { RecurringSeriesView, RecurringView } from "@027apps/finances/recurring.js";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import { FinancesPwaRecurringView } from "./recurring-view";

const messages = JSON.parse(
  readFileSync(new URL("../../../../../../packages/finances/locales/es.json", import.meta.url), "utf8"),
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
    monthly_total_minor: 2999,
    annual_total_minor: 35988,
    series: [
      series(),
      series({
        series_key: "luz",
        label: "LUZ HOGAR",
        category_key: "utilities.electricity",
        group_key: "utilities",
        source: "marked",
        status: "confirmed",
        confirmed: true,
        occurrence_count: 1,
        price_changed: true,
        price_trend: "decrease",
        last_amount_minor: 1500,
        average_amount_minor: 1700,
        monthly_cost_minor: 1700,
        annual_cost_minor: 20400,
      }),
    ],
    ...overrides,
  };
}

const accounts = [{ id: ACCOUNT, name: "Familia", base_currency: "EUR", role: "owner" }];

describe("FinancesPwaRecurringView (PWA)", () => {
  it("renders the summary, row details and actions for an editor", () => {
    const html = renderToStaticMarkup(
      <FinancesPwaRecurringView
        initial={view()}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(html).toContain('data-testid="finances-pwa-recurring"');
    expect(html).toContain("Gastos recurrentes");
    expect(html).toContain(formatMoney(2999, "EUR", "es"));
    expect(html).toContain(formatMoney(35988, "EUR", "es"));
    expect(html).toContain('data-testid="finances-pwa-recurring-row-netflix"');
    expect(html).toContain('data-testid="finances-pwa-recurring-row-luz"');
    expect(html).toContain("Streaming y suscripciones");
    expect(html).toContain("Mensual");
    expect(html).toContain("Precio bajado");
    expect(html).toContain("Estimado");
    expect(html).toContain(formatCalendarDate("2026-12-15", "es"));
    expect(html).toContain('data-testid="finances-pwa-recurring-confirm-netflix"');
    expect(html).toContain('data-testid="finances-pwa-recurring-mute-netflix"');
    expect(html).not.toContain('data-testid="finances-pwa-recurring-confirm-luz"');
    expect(html).toContain("Los totales excluyen los gastos recurrentes silenciados.");
  });

  it("restores a muted series and hides all actions for a viewer", () => {
    const muted = renderToStaticMarkup(
      <FinancesPwaRecurringView
        initial={view({
          series: [series({ series_key: "agua", label: "AGUA", status: "muted", muted: true })],
        })}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(muted).toContain('data-status="muted"');
    expect(muted).toContain('data-testid="finances-pwa-recurring-restore-agua"');

    const viewer = renderToStaticMarkup(
      <FinancesPwaRecurringView
        initial={view()}
        accounts={[{ ...accounts[0]!, role: "viewer" }]}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(viewer).toContain("Un lector puede ver los gastos recurrentes, pero no puede confirmarlos ni silenciarlos.");
    expect(viewer).not.toContain('data-testid="finances-pwa-recurring-confirm-netflix"');
    expect(viewer).not.toContain('data-testid="finances-pwa-recurring-mute-netflix"');
  });

  it("shows empty and error states and the account picker when there are several groups", () => {
    const empty = renderToStaticMarkup(
      <FinancesPwaRecurringView
        initial={view({ series: [], monthly_total_minor: 0, annual_total_minor: 0 })}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(empty).toContain('data-testid="finances-pwa-recurring-empty"');
    expect(empty).toContain("Aún no se han detectado gastos recurrentes.");

    const failed = renderToStaticMarkup(
      <FinancesPwaRecurringView
        initial={null}
        accounts={accounts}
        initialAccountId={ACCOUNT}
        catalogue={catalogue}
        locale="es"
        messages={messages}
      />,
    );
    expect(failed).toContain("No se pudieron cargar los gastos recurrentes.");

    const multi = renderToStaticMarkup(
      <FinancesPwaRecurringView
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
    expect(multi).toContain('data-testid="finances-pwa-recurring-account"');
    expect(multi).toContain("Casa");
  });
});
