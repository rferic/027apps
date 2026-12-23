import Link from "next/link";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { AiUsageOutcome } from "@027apps/core/ai/usage.js";
import type { AiUsageReport } from "@027apps/core/ai/usage-report.js";
import { AI_USAGE_OUTCOMES } from "@027apps/core/ai/usage.js";
import { AiProviderLogo } from "@/components/ai-provider-logo";
import { PanelError } from "@/components/panel-error";
import { PanelForbidden } from "@/components/panel-forbidden";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { Select } from "@/components/ui/select";
import { aiProviderLabel } from "@/lib/ai-providers";
import { loadAiUsageReport } from "@/lib/ai-usage";
import {
  formatDateTime,
  formatInteger,
  formatMicros,
  moduleLabel,
  parseUsageFilters,
  usageHref,
  usagePageCount,
  type AiUsagePageFilters,
} from "@/lib/ai-usage-format";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { requirePanel } from "@/lib/panel-guard";
import { panelLocale } from "@/lib/panel-locale";
import { firstParam, parsePage } from "@/lib/panel-pagination";
import { loadPanelTimeZone } from "@/lib/panel-settings";
import { ActionRow } from "@/components/ui/action-dock";

/**
 * The page reads the session and the usage ledger while rendering; the layout's
 * opt-out is not inherited, so this segment opts out of the static shell too.
 */
export const instant = false;

function outcomeVariant(outcome: AiUsageOutcome): BadgeVariant {
  if (outcome === "ok") return "success";
  if (outcome === "cap_blocked") return "warning";
  if (outcome === "rate_limited") return "warning";
  return "destructive";
}

function FilterForm({
  filters,
  report,
  messages,
}: {
  filters: AiUsagePageFilters;
  report: AiUsageReport;
  messages: TranslationMap;
}) {
  const modules = [...report.modules];
  if (filters.moduleKey && !modules.includes(filters.moduleKey)) modules.push(filters.moduleKey);

  return (
    <form
      method="get"
      action="/panel/ai-usage"
      className="grid gap-3 rounded-card border border-border bg-surface p-4 sm:grid-cols-2 lg:grid-cols-5 lg:items-end"
    >
      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t("Module", messages)}
        <Select name="module" defaultValue={filters.moduleKey ?? ""}>
          <option value="">{t("All modules", messages)}</option>
          {modules.map((moduleKey) => (
            <option key={moduleKey} value={moduleKey}>
              {moduleLabel(moduleKey)}
            </option>
          ))}
        </Select>
      </label>

      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t("Connector", messages)}
        <Select name="connector" defaultValue={filters.connectorId ?? ""}>
          <option value="">{t("All connectors", messages)}</option>
          {report.connectors.map((connector) => (
            <option key={connector.id} value={connector.id}>
              {connector.name} · {aiProviderLabel(connector.provider)}
            </option>
          ))}
        </Select>
      </label>

      <label className="flex flex-col gap-1 text-xs font-semibold">
        {t("Outcome", messages)}
        <Select name="outcome" defaultValue={filters.outcome ?? ""}>
          <option value="">{t("All outcomes", messages)}</option>
          {AI_USAGE_OUTCOMES.map((outcome) => (
            <option key={outcome} value={outcome}>
              {outcome}
            </option>
          ))}
        </Select>
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("From", messages)}
          <input
            type="date"
            name="from"
            defaultValue={filters.from ?? ""}
            className="min-h-11 rounded-control border border-border bg-background px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-accent"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          {t("To", messages)}
          <input
            type="date"
            name="to"
            defaultValue={filters.to ?? ""}
            className="min-h-11 rounded-control border border-border bg-background px-2.5 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-accent"
          />
        </label>
      </div>

      <ActionRow>
        <Link
          href="/panel/ai-usage"
          className="inline-flex min-h-11 items-center px-2 text-xs font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {t("Clear", messages)}
        </Link>
        <button
          type="submit"
          className="min-h-11 rounded-control bg-primary px-4 text-sm font-semibold text-primary-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {t("Apply filters", messages)}
        </button>
      </ActionRow>
    </form>
  );
}

function MonthlyTotals({
  report,
  locale,
  messages,
}: {
  report: AiUsageReport;
  locale: Locale;
  messages: TranslationMap;
}) {
  return (
    <section className="grid gap-4 lg:grid-cols-2">
      <div className="rounded-card border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">{t("This month by connector", messages)}</h2>
        {report.monthly.byConnector.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {t("No AI calls this month.", messages)}
          </p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th className="py-1.5 pr-2 font-medium">{t("Connector", messages)}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{t("Calls", messages)}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{t("Reserved", messages)}</th>
                  <th className="py-1.5 text-right font-medium">{t("Real cost", messages)}</th>
                </tr>
              </thead>
              <tbody>
                {report.monthly.byConnector.map((row) => (
                  <tr key={row.connectorId} className="border-b border-border last:border-0">
                    <td className="py-1.5 pr-2">
                      <span className="inline-flex items-center gap-1.5">
                        <AiProviderLogo
                          provider={row.connectorProvider}
                          className="h-4 w-4"
                        />
                        {row.connectorName}
                      </span>
                    </td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{row.calls}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums">
                      {formatMicros(row.estimatedMicros, row.billingCurrency, locale)}
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums">
                      {formatMicros(row.costMicros, row.billingCurrency, locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-card border border-border bg-surface p-4">
        <h2 className="text-sm font-semibold">{t("This month by module", messages)}</h2>
        {report.monthly.byModule.length === 0 ? (
          <p className="mt-2 text-xs text-muted-foreground">
            {t("No AI calls this month.", messages)}
          </p>
        ) : (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border text-muted-foreground">
                <tr>
                  <th className="py-1.5 pr-2 font-medium">{t("Module", messages)}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{t("Calls", messages)}</th>
                  <th className="py-1.5 pr-2 text-right font-medium">{t("Reserved", messages)}</th>
                  <th className="py-1.5 text-right font-medium">{t("Real cost", messages)}</th>
                </tr>
              </thead>
              <tbody>
                {report.monthly.byModule.map((row) => (
                  <tr key={row.moduleKey} className="border-b border-border last:border-0">
                    <td className="py-1.5 pr-2">{moduleLabel(row.moduleKey)}</td>
                    <td className="py-1.5 pr-2 text-right tabular-nums">{row.calls}</td>
                    <td className="py-1.5 pr-2 text-right font-mono tabular-nums">
                      {formatMicros(row.estimatedMicros, "EUR", locale)}
                    </td>
                    <td className="py-1.5 text-right font-mono tabular-nums">
                      {formatMicros(row.costMicros, "EUR", locale)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}

export default async function AiUsagePage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const gate = await requirePanel("admin");
  const locale = panelLocale(gate.user);
  const messages = await loadPanelMessages(locale);

  if ("denied" in gate) {
    return <PanelForbidden locale={locale} messages={messages} user={gate.user} />;
  }

  const params = await searchParams;
  const filters = parseUsageFilters(params);
  const page = parsePage(firstParam(params.page));
  const timeZone = await loadPanelTimeZone();
  const data = await loadAiUsageReport({ ...filters, page });

  return (
    <div className="space-y-6">
      <header className="flex flex-col gap-1">
        <h1 className="text-xl font-semibold">
          {t("Platform", messages)} · {t("AI usage", messages)}
        </h1>
        <p className="max-w-3xl text-xs text-muted-foreground">
          {t(
            "Blocked calls never reach the provider. A connector that ran out of balance or failed is skipped and the call falls back to the next one. Only this metadata is kept for 13 months: never the statement content or the files.",
            messages,
          )}
        </p>
      </header>

      <FilterForm filters={filters} report={
        data.ok
          ? data.report
          : {
              rows: [],
              total: 0,
              modules: [],
              connectors: [],
              monthly: {
                since: new Date().toISOString(),
                byConnector: [],
                byModule: [],
              },
            }
      } messages={messages} />

      {!data.ok ? (
        <PanelError
          error={data}
          heading={t("We couldn't load the AI usage.", messages)}
          retryHref="/panel/ai-usage"
          messages={messages}
        />
      ) : (
        <>
          <MonthlyTotals report={data.report} locale={locale} messages={messages} />

          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-semibold">{t("Calls", messages)}</h2>
              <span className="text-xs text-muted-foreground">
                {t("Showing {shown} of {total}", messages, {
                  shown: data.report.rows.length,
                  total: data.report.total,
                })}
              </span>
            </div>

            {data.report.rows.length === 0 ? (
              <p className="rounded-card border border-border bg-surface p-4 text-sm text-muted-foreground">
                {t("No AI calls match these filters.", messages)}
              </p>
            ) : (
              <div className="overflow-x-auto rounded-card border border-border bg-surface">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-border text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 font-medium">{t("Module", messages)}</th>
                      <th className="px-3 py-2 font-medium">{t("Connector", messages)}</th>
                      <th className="px-3 py-2 font-medium">{t("Model", messages)}</th>
                      <th className="px-3 py-2 font-medium">{t("Operation", messages)}</th>
                      <th className="px-3 py-2 font-medium">{t("Outcome", messages)}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("Input tokens", messages)}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("Output tokens", messages)}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("Reserved", messages)}</th>
                      <th className="px-3 py-2 text-right font-medium">{t("Real cost", messages)}</th>
                      <th className="px-3 py-2 font-medium">{t("When", messages)}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.report.rows.map((row) => (
                      <tr key={row.id} className="border-b border-border last:border-0">
                        <td className="px-3 py-2">{moduleLabel(row.moduleKey)}</td>
                        <td className="px-3 py-2">
                          <span className="inline-flex items-center gap-2">
                            <AiProviderLogo
                              provider={row.connectorProvider}
                              className="h-4 w-4"
                            />
                            <span>{row.connectorName}</span>
                          </span>
                        </td>
                        <td className="px-3 py-2 font-mono text-xs">{row.model}</td>
                        <td className="px-3 py-2 font-mono text-xs">{row.operation}</td>
                        <td className="px-3 py-2">
                          <Badge variant={outcomeVariant(row.outcome)}>{row.outcome}</Badge>
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatInteger(row.inputTokens, locale)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {formatInteger(row.outputTokens, locale)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatMicros(row.estimatedMicros, row.billingCurrency, locale)}
                        </td>
                        <td className="px-3 py-2 text-right font-mono tabular-nums">
                          {formatMicros(row.costMicros, row.billingCurrency, locale)}
                        </td>
                        <td className="px-3 py-2 text-xs text-muted-foreground">
                          {formatDateTime(row.createdAt, { locale, timeZone })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <Pagination
              page={page}
              pages={usagePageCount(data.report.total)}
              hrefFor={(target) => usageHref(filters, target)}
              messages={messages}
            />
          </section>
        </>
      )}
    </div>
  );
}
