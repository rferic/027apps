"use client";

import { useState } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { RecurringSeriesView, RecurringView } from "@027apps/finances/recurring.js";
import { CategoryIcon } from "@/components/finances/category-icon";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { financesCategoryLookup } from "@/lib/finances-category";
import {
  requestClearRecurringStatus,
  requestListRecurring,
  requestSetRecurringStatus,
  type FinancesResult,
} from "@/lib/finances-client";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import {
  recurringCategoryLabel,
  recurringFrequencyLabel,
  recurringIsEstimated,
  recurringOccurrencesText,
  recurringPriceTrendLabel,
  recurringSourceLabel,
  recurringStatusLabel,
} from "@/lib/app/recurring";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface RecurringAccountOption {
  id: string;
  name: string;
  base_currency: string;
  role: string | null;
}

export interface FinancesRecurringScreenProps {
  /** Server-loaded recurring view for the initial account; null shows an error state. */
  initial: RecurringView | null;
  accounts: readonly RecurringAccountOption[];
  initialAccountId: string | null;
  /** Optional bank-account scope; reloads keep it. */
  bankAccountId?: string | null;
  catalogue: LocalizedCatalogue;
  messages: TranslationMap;
  locale: Locale;
}

function statusVariant(status: RecurringSeriesView["status"]): BadgeVariant {
  if (status === "confirmed") return "success";
  if (status === "muted") return "neutral";
  return "outline";
}

function recurringTestId(series: RecurringSeriesView): string {
  return `finances-recurring-row-${series.series_key}`;
}

function RecurringRow({
  series,
  catalogue,
  money,
  locale,
  tr,
  canEdit,
  busy,
  onConfirm,
  onMute,
  onRestore,
}: {
  series: RecurringSeriesView;
  catalogue: LocalizedCatalogue;
  money: (minor: number) => string;
  locale: Locale;
  tr: Translate;
  canEdit: boolean;
  busy: boolean;
  onConfirm: () => void;
  onMute: () => void;
  onRestore: () => void;
}) {
  const lookup = financesCategoryLookup(series.category_key, catalogue);
  const categoryLabel = recurringCategoryLabel(series, catalogue);
  const priceLabel = recurringPriceTrendLabel(series, tr);
  const estimated = recurringIsEstimated(series);
  const muted = series.status === "muted";
  return (
    <li
      className="flex min-w-0 flex-col gap-2 rounded-control border border-border bg-background p-3"
      data-testid={recurringTestId(series)}
      data-series-key={series.series_key}
      data-status={series.status}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {lookup ? (
            <CategoryIcon
              icon={lookup.leaf.icon}
              colorSlot={lookup.group.color_slot}
              size={24}
              iconSize={14}
              testId={`finances-recurring-icon-${series.series_key}`}
            />
          ) : null}
          <span className="min-w-0 break-words text-sm font-semibold">{series.label}</span>
        </span>
        <span className="flex flex-none flex-wrap items-center justify-end gap-1">
          <Badge
            variant={statusVariant(series.status)}
            data-testid={`finances-recurring-status-${series.series_key}`}
          >
            {recurringStatusLabel(series.status, tr)}
          </Badge>
          {series.source === "marked" ? (
            <Badge variant="neutral">{recurringSourceLabel(series, tr)}</Badge>
          ) : null}
          {estimated ? (
            <Badge variant="warning" data-testid={`finances-recurring-estimated-${series.series_key}`}>
              {tr("Estimated")}
            </Badge>
          ) : null}
          {priceLabel ? (
            <Badge
              variant="warning"
              data-testid={`finances-recurring-price-${series.series_key}`}
            >
              {priceLabel}
            </Badge>
          ) : null}
        </span>
      </div>

      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
        <span>{categoryLabel}</span>
        <span aria-hidden="true">·</span>
        <span>{recurringFrequencyLabel(series.frequency, tr)}</span>
        <span aria-hidden="true">·</span>
        <span>{recurringOccurrencesText(series.occurrence_count, tr)}</span>
      </p>

      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-muted-foreground">{tr("Average")}</dt>
          <dd
            className="font-mono font-semibold tabular-nums"
            data-testid={`finances-recurring-average-${series.series_key}`}
          >
            {money(series.average_amount_minor)}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-muted-foreground">{tr("Last charge")}</dt>
          <dd
            className="font-mono font-semibold tabular-nums"
            data-testid={`finances-recurring-last-${series.series_key}`}
          >
            {money(series.last_amount_minor)}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-muted-foreground">{tr("Estimated monthly cost")}</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums">
            {money(series.monthly_cost_minor)}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-muted-foreground">{tr("Estimated annual cost")}</dt>
          <dd className="font-mono text-sm font-semibold tabular-nums">
            {money(series.annual_cost_minor)}
          </dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5 sm:col-span-2">
          <dt className="text-muted-foreground">{tr("Next estimated charge")}</dt>
          <dd className="font-semibold" data-testid={`finances-recurring-next-${series.series_key}`}>
            {formatCalendarDate(series.next_estimated_on, locale)}
          </dd>
        </div>
      </dl>

      {canEdit ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          {muted ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              data-testid={`finances-recurring-restore-${series.series_key}`}
              aria-label={tr("Restore {label}", { label: series.label })}
              disabled={busy}
              onClick={onRestore}
            >
              {tr("Restore")}
            </Button>
          ) : (
            <>
              {series.status !== "confirmed" ? (
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11"
                  data-testid={`finances-recurring-confirm-${series.series_key}`}
                  aria-label={tr("Confirm {label}", { label: series.label })}
                  disabled={busy}
                  onClick={onConfirm}
                >
                  {tr("Confirm")}
                </Button>
              ) : null}
              <Button
                type="button"
                variant="destructive"
                className="min-h-11"
                data-testid={`finances-recurring-mute-${series.series_key}`}
                aria-label={tr("Silence {label}", { label: series.label })}
                disabled={busy}
                onClick={onMute}
              >
                {tr("Silence")}
              </Button>
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}

/**
 * Panel "Gastos recurrentes" screen: summary of estimated monthly/annual cost
 * and the list ordered by next estimated charge with confirm, silence and
 * restore actions. Any active member reads; only owners and editors write;
 * viewers see the list read-only.
 */
// eslint-disable-next-line complexity
export function FinancesRecurringScreen({
  initial,
  accounts,
  initialAccountId,
  bankAccountId = null,
  catalogue,
  messages,
  locale,
}: FinancesRecurringScreenProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [accountId, setAccountId] = useState(initialAccountId ?? accounts[0]?.id ?? "");
  const [data, setData] = useState<RecurringView | null>(initial);
  const [includeMuted, setIncludeMuted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const account = accounts.find((entry) => entry.id === accountId) ?? null;
  const canEdit = account !== null && account.role !== "viewer";
  const currency = data?.currency ?? account?.base_currency ?? "EUR";
  const money = (minor: number) => formatMoney(minor, currency, locale);
  const series = data?.series ?? [];

  async function reload(nextAccountId: string, nextIncludeMuted: boolean): Promise<void> {
    if (!nextAccountId) return;
    setLoading(true);
    setError(null);
    const result = await requestListRecurring(nextAccountId, nextIncludeMuted, undefined, bankAccountId);
    setLoading(false);
    if (result.ok) {
      setData(result.value);
    } else {
      setError(tr("Could not load recurring expenses."));
    }
  }

  function chooseAccount(next: string): void {
    setAccountId(next);
    setNotice(null);
    void reload(next, includeMuted);
  }

  function toggleMuted(next: boolean): void {
    setIncludeMuted(next);
    setNotice(null);
    void reload(accountId, next);
  }

  async function updateStatus(
    target: RecurringSeriesView,
    action: "confirmed" | "muted" | "restore",
  ): Promise<void> {
    if (!accountId || busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const result: FinancesResult<unknown> =
      action === "restore"
        ? await requestClearRecurringStatus(accountId, target.series_key)
        : await requestSetRecurringStatus(accountId, target.series_key, action);
    setBusy(false);
    if (!result.ok) {
      setError(tr("Could not update the recurring expense."));
      return;
    }
    setNotice(
      action === "confirmed"
        ? tr("Recurring expense confirmed.")
        : action === "muted"
          ? tr("Recurring expense silenced.")
          : tr("Recurring expense restored."),
    );
    await reload(accountId, includeMuted);
  }

  return (
    <section
      aria-labelledby="finances-recurring-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
      data-testid="finances-recurring"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="finances-recurring-title" className="text-sm font-bold">
            {tr("Recurring expenses")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {tr("Upcoming charges detected from your confirmed movements or movements marked as recurring.")}
          </p>
        </div>
      </header>

      {accounts.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="finances-recurring-no-accounts">
          {tr("There are no groups yet. Create a group and a bank account first.")}
        </p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            {accounts.length > 1 ? (
              <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold">
                {tr("Group")}
                <Select
                  value={accountId}
                  data-testid="finances-recurring-account"
                  onChange={(event) => chooseAccount(event.target.value)}
                >
                  {accounts.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.name}
                    </option>
                  ))}
                </Select>
              </label>
            ) : null}
            <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
              <input
                type="checkbox"
                checked={includeMuted}
                data-testid="finances-recurring-include-muted"
                className="h-4 w-4 accent-accent"
                onChange={(event) => toggleMuted(event.target.checked)}
              />
              {tr("Show silenced")}
            </label>
          </div>

          {!canEdit && account ? (
            <p className="text-xs text-muted-foreground" data-testid="finances-recurring-viewer-note">
              {tr("A viewer can read recurring expenses but cannot confirm or silence them.")}
            </p>
          ) : null}

          {notice ? (
            <p
              role="status"
              className="text-xs font-semibold text-success"
              data-testid="finances-recurring-notice"
            >
              {notice}
            </p>
          ) : null}
          {error ? (
            <p
              role="alert"
              className="text-xs font-semibold text-destructive"
              data-testid="finances-recurring-error"
            >
              {error}
            </p>
          ) : null}
          {loading ? (
            <p
              role="status"
              className="text-xs text-muted-foreground"
              data-testid="finances-recurring-loading"
            >
              …
            </p>
          ) : null}

          {data === null && !loading ? (
            <p role="alert" className="text-xs text-muted-foreground">
              {tr("Could not load recurring expenses.")}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="finances-recurring-summary">
                <div className="flex min-w-0 flex-col gap-1 rounded-control border border-border bg-background p-3">
                  <span className="text-xs text-muted-foreground">
                    {tr("Estimated monthly cost")}
                  </span>
                  <span
                    className="font-mono text-base font-bold tabular-nums"
                    data-testid="finances-recurring-monthly-total"
                  >
                    {money(data?.monthly_total_minor ?? 0)}
                  </span>
                </div>
                <div className="flex min-w-0 flex-col gap-1 rounded-control border border-border bg-background p-3">
                  <span className="text-xs text-muted-foreground">
                    {tr("Estimated annual cost")}
                  </span>
                  <span
                    className="font-mono text-base font-bold tabular-nums"
                    data-testid="finances-recurring-annual-total"
                  >
                    {money(data?.annual_total_minor ?? 0)}
                  </span>
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {tr("Totals exclude silenced recurring expenses.")}
              </p>

              {series.length === 0 ? (
                <div
                  className="flex flex-col gap-1 rounded-control border border-border bg-background p-3"
                  data-testid="finances-recurring-empty"
                >
                  <p className="text-xs font-semibold">{tr("No recurring expenses detected yet.")}</p>
                  <p className="text-xs text-muted-foreground">
                    {tr("Recurring expenses appear when the same confirmed expense repeats about once a month, or when you mark a movement as recurring.")}
                  </p>
                </div>
              ) : (
                <ul role="list" className="flex flex-col gap-2" data-testid="finances-recurring-list">
                  {series.map((entry) => (
                    <RecurringRow
                      key={entry.series_key}
                      series={entry}
                      catalogue={catalogue}
                      money={money}
                      locale={locale}
                      tr={tr}
                      canEdit={canEdit}
                      busy={busy}
                      onConfirm={() => void updateStatus(entry, "confirmed")}
                      onMute={() => void updateStatus(entry, "muted")}
                      onRestore={() => void updateStatus(entry, "restore")}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
