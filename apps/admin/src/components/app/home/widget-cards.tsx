import Link from "next/link";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import type { OweHomeSummary } from "@/lib/app/owe-no";
import type { AppModule, AppWidget, Translator } from "@/lib/app/types";
import type { BudgetsResult } from "@/lib/finances-client";
import { formatMoney } from "@/lib/app/format";
import {
  budgetBarWidth,
  budgetGroupLabel,
  budgetHomeRows,
  budgetStatusText,
} from "@/lib/app/budgets";
import { OweNoCard } from "./owe-no-card";

interface WidgetCopy {
  title: string;
  label: string | null;
  detail: string | null;
  /** Overrides the raw server value when the presentation adds a unit or hides zero. */
  value?: string | null;
}

function localizedDetail(widget: AppWidget, tr: Translator): string | null {
  const detail = widget.data?.detail;
  if (!detail) return null;
  // The server returns an English key, never a sentence (`packages/todo/sql/003-widgets.sql`):
  // translate the ones the app knows and leave any other value untouched.
  return DETAIL_KEYS.has(detail) ? tr(detail) : detail;
}

const DETAIL_KEYS: ReadonlySet<string> = new Set([
  "With a date",
  "Nothing pending",
  "No due dates",
]);

/**
 * The module's own copy wins over the manifest's English text, as in the
 * Android app: the server resolves a number and a key, not a sentence.
 */
function oweNoCopy(title: string, value: string, tr: Translator): WidgetCopy {
  return { title, label: value === "1" ? tr("group") : tr("groups"), detail: null };
}

function todoCopy(
  widget: AppWidget,
  title: string,
  value: string,
  tr: Translator,
): WidgetCopy {
  return {
    title,
    label: value === "1" ? tr("task") : tr("tasks"),
    detail: value === "0" ? tr("Nothing pending") : localizedDetail(widget, tr),
  };
}

/**
 * Any other module widget speaks its own locale keys and params, as the panel
 * does: the server sends a number, English keys and scalar params.
 */
function moduleCopy(
  widget: AppWidget,
  appModule: AppModule | undefined,
  moduleMessages: TranslationMap | undefined,
): WidgetCopy {
  const params = widget.data?.params;
  const label = widget.data?.label;
  const detail = widget.data?.detail;
  return {
    title: appModule?.name ?? t(widget.title, moduleMessages, params),
    label: label ? t(label, moduleMessages, params) : null,
    detail: detail ? t(detail, moduleMessages, params) : null,
  };
}

function translated(
  raw: string | null | undefined,
  moduleMessages: TranslationMap | undefined,
  params: Record<string, string | number> | undefined,
): string | null {
  if (!raw) return null;
  return t(raw, moduleMessages, params);
}

function papersUnitValue(value: string, tr: Translator): string | undefined {
  if (value === "0" || value === "") return undefined;
  const days = Number(value);
  if (!(days > 0)) return value;
  return `${value} ${days === 1 ? tr("day") : tr("days")}`;
}

function papersCopy(
  widget: AppWidget,
  title: string,
  tr: Translator,
  moduleMessages: TranslationMap | undefined,
): WidgetCopy {
  const value = widget.data?.value ?? "";
  const params = widget.data?.params;
  const label = translated(widget.data?.label, moduleMessages, params);
  const detail = translated(widget.data?.detail, moduleMessages, params);
  const valueLabel = papersUnitValue(value, tr);
  if (valueLabel === undefined) {
    return {
      title,
      label: label ?? tr("No expiry date"),
      detail: null,
      value: null,
    };
  }
  return { title, label, detail, value: valueLabel };
}

function widgetCopy(
  widget: AppWidget,
  appModule: AppModule | undefined,
  tr: Translator,
  moduleMessages: TranslationMap | undefined,
): WidgetCopy {
  const value = widget.data?.value ?? "";
  const title = appModule?.name ?? widget.title;
  if (widget.moduleKey === "owe-no") return oweNoCopy(title, value, tr);
  if (widget.moduleKey === "todo") return todoCopy(widget, title, value, tr);
  if (widget.moduleKey === "papers") {
    return papersCopy(widget, title, tr, moduleMessages);
  }
  return moduleCopy(widget, appModule, moduleMessages);
}

/** The tile's own text when a module ships no icon; a widget without a module keeps its key. */
function moduleTile(appModule: AppModule | undefined, key: string): string {
  if (appModule) return moduleFallback(appModule);
  return key.startsWith("owe") ? "€" : (Array.from(key)[0]?.toUpperCase() ?? "•");
}

function Chevron() {
  return (
    <svg
      className="app-widget-chevron"
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

/** The OweNo card's title: the instance's name, or the factory one as fallback. */
function oweNoName(appModule: AppModule | undefined): string {
  return appModule?.name ?? "OweNo";
}

// The card combines the resolver's money/count fields with the budget summary.
// eslint-disable-next-line complexity
function FinancesWidgetCard({
  widget,
  appModule,
  tr,
  locale,
  budgets,
  catalogue,
}: {
  widget: AppWidget;
  appModule: AppModule | undefined;
  tr: Translator;
  locale: Locale;
  budgets: BudgetsResult | null;
  catalogue: import("@027apps/finances/catalogue.js").LocalizedCatalogue;
}) {
  const copy = widgetCopy(widget, appModule, tr, undefined);
  const rows = budgetHomeRows(budgets, 3);
  const currency = widget.data?.currency ?? widget.data?.label ?? "EUR";
  const rawAmount = widget.data?.amountMinor ?? Number(widget.data?.value);
  const valueText =
    widget.data && Number.isFinite(rawAmount)
      ? formatMoney(rawAmount, currency, locale)
      : widget.data?.value ?? "";
  const importCount =
    widget.data?.count ??
    (widget.data?.detail && Number.isFinite(Number(widget.data.detail))
      ? Number(widget.data.detail)
      : null);
  const detailText =
    importCount !== null ? tr("{count} imports this month", { count: importCount }) : null;
  return (
    <Link href="/app/finances" className="app-widget">
      <span className="app-widget-head">
        <span
          className="app-tile app-tile--xs"
          aria-hidden="true"
          style={moduleToneStyle(appModule?.color)}
        >
          {appModule?.iconSvg ? (
            <ModuleGlyph svg={appModule.iconSvg} size={18} />
          ) : (
            moduleTile(appModule, widget.moduleKey)
          )}
        </span>
        <span className="app-widget-title">{copy.title}</span>
        <span className="app-widget-badge">{tr("WIDGET")}</span>
        <Chevron />
      </span>
      {widget.data ? (
        <span className="app-widget-values">
          <span className="app-widget-value">{valueText}</span>
          <span className="app-widget-label">{tr("Spent this month")}</span>
        </span>
      ) : (
        <span className="app-widget-value app-widget-value--missing">—</span>
      )}
      {detailText ? <span className="app-widget-detail">{detailText}</span> : null}
      {rows.length > 0 && budgets ? (
        <span className="app-fin-home-budgets" data-testid="finances-home-budgets">
          <span className="app-label">{tr("Monthly budgets")}</span>
          {rows.map((budget) => (
            <span
              key={budget.group_key}
              className="app-widget-fin-budget"
              data-testid={`finances-home-budget-${budget.group_key}`}
            >
              <span className="app-widget-fin-budget-head">
                <span className="app-widget-fin-budget-name">
                  {budgetGroupLabel(budget.group_key, catalogue)}
                </span>
                <span
                  className={`app-widget-fin-budget-value app-widget-fin-budget-value--${budget.status}`}
                >
                  {budget.percent}% ·{" "}
                  {formatMoney(budget.spent_minor, budgets.currency, locale)} /{" "}
                  {formatMoney(budget.amount_minor, budgets.currency, locale)}
                </span>
              </span>
              <span
                className="app-fin-bar"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={budgetBarWidth(budget.percent)}
                aria-valuetext={`${budgetGroupLabel(budget.group_key, catalogue)}: ${budget.percent}% — ${budgetStatusText(budget.status, tr)}`}
                aria-label={budgetGroupLabel(budget.group_key, catalogue)}
              >
                <span
                  className={
                    budget.status === "exceeded"
                      ? "app-fin-bar-fill app-fin-bar-fill--exceeded"
                      : budget.status === "warning"
                        ? "app-fin-bar-fill app-fin-bar-fill--warning"
                        : "app-fin-bar-fill"
                  }
                  style={{ width: `${budgetBarWidth(budget.percent)}%` }}
                />
              </span>
            </span>
          ))}
        </span>
      ) : null}
    </Link>
  );
}

/** The server's dashboard widgets as cards, never as iOS home-screen widgets. */
export function WidgetCards({
  widgets,
  modules,
  tr,
  locale,
  oweHome,
  financesBudgets = null,
  catalogue = null,
  translations,
}: {
  widgets: readonly AppWidget[];
  modules: ReadonlyMap<string, AppModule>;
  tr: Translator;
  locale: Locale;
  /** OweNo's balances and last movement; absent when the module is off. */
  oweHome: OweHomeSummary | null;
  /** Compact monthly budget rows for the Finances card; null hides them. */
  financesBudgets?: BudgetsResult | null;
  /** Localized catalogue for budget group names; null falls back to keys. */
  catalogue?: import("@027apps/finances/catalogue.js").LocalizedCatalogue | null;
  /** Each module's own locale strings, so widget text is never left in English. */
  translations?: ReadonlyMap<string, TranslationMap>;
}) {
  if (widgets.length === 0) return null;

  return (
    <ul role="list" className="app-home-cards">
      {widgets.map(
        // eslint-disable-next-line complexity
        (widget) => {
        const appModule = modules.get(widget.moduleKey);
        // OweNo paints its own card, as the app's home does: the widget's number
        // of groups is not the two balances a family looks at.
        if (widget.moduleKey === "owe-no" && oweHome !== null) {
          return (
            <li key={widget.key}>
              <OweNoCard
                summary={oweHome}
                appModule={appModule}
                name={oweNoName(appModule)}
                href="/app/owe-no"
                addHref="/app/owe-no?new=expense"
                locale={locale}
                tr={tr}
              />
            </li>
          );
        }
        if (widget.moduleKey === "finances" && catalogue) {
          return (
            <li key={widget.key}>
              <FinancesWidgetCard
                widget={widget}
                appModule={appModule}
                tr={tr}
                locale={locale}
                budgets={financesBudgets}
                catalogue={catalogue}
              />
            </li>
          );
        }
        const copy = widgetCopy(
          widget,
          appModule,
          tr,
          translations?.get(widget.moduleKey),
        );
        return (
          <li key={widget.key}>
            <Link href={`/app/${widget.moduleKey}`} className="app-widget">
              <span className="app-widget-head">
                <span
                  className="app-tile app-tile--xs"
                  aria-hidden="true"
                  style={moduleToneStyle(appModule?.color)}
                >
                  {appModule?.iconSvg ? (
                    <ModuleGlyph svg={appModule.iconSvg} size={18} />
                  ) : (
                    moduleTile(appModule, widget.moduleKey)
                  )}
                </span>
                <span className="app-widget-title">{copy.title}</span>
                <span className="app-widget-badge">{tr("WIDGET")}</span>
                <Chevron />
              </span>
              {widget.data ? (
                <span className="app-widget-values">
                  {copy.value !== null ? (
                    <span className="app-widget-value">
                      {copy.value ?? widget.data.value}
                    </span>
                  ) : null}
                  {copy.label ? <span className="app-widget-label">{copy.label}</span> : null}
                </span>
              ) : (
                <span className="app-widget-value app-widget-value--missing">—</span>
              )}
              {copy.detail ? <span className="app-widget-detail">{copy.detail}</span> : null}
            </Link>
          </li>
        );
        },
      )}
    </ul>
  );
}
