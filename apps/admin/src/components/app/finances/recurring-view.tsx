"use client";

import { useState } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { RecurringSeriesView, RecurringView } from "@027apps/finances/recurring.js";
import { CategoryIcon } from "@/components/finances/category-icon";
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
  recurringStatusLabel,
} from "@/lib/app/recurring";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface PwaRecurringAccount {
  id: string;
  name: string;
  base_currency: string;
  role: string | null;
}

export interface FinancesPwaRecurringViewProps {
  initial: RecurringView | null;
  accounts: readonly PwaRecurringAccount[];
  initialAccountId: string;
  /** Optional bank-account scope; reloads keep it. */
  bankAccountId?: string | null;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  messages: TranslationMap;
}

function badgeClass(status: RecurringSeriesView["status"]): string {
  if (status === "confirmed") return "app-fin-badge app-fin-badge--success";
  if (status === "muted") return "app-fin-badge app-fin-badge--neutral";
  return "app-fin-badge app-fin-badge--neutral";
}

/**
 * PWA "Gastos recurrentes" view: summary of estimated monthly/annual cost and
 * the list ordered by next estimated charge, with confirm, silence and restore
 * for owners/editors and read-only rows for viewers.
 */
// eslint-disable-next-line complexity
export function FinancesPwaRecurringView({
  initial,
  accounts,
  initialAccountId,
  bankAccountId = null,
  catalogue,
  locale,
  messages,
}: FinancesPwaRecurringViewProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [accountId, setAccountId] = useState(initialAccountId);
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
    const result = await requestListRecurring(
      nextAccountId,
      nextIncludeMuted,
      undefined,
      bankAccountId,
    );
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
    <>
      <section className="app-fin-card" data-testid="finances-pwa-recurring">
        <div className="app-fin-card-head">
          <h2 className="app-fin-card-title">{tr("Recurring expenses")}</h2>
        </div>
        <p className="app-fin-note">
          {tr("Upcoming charges detected from your confirmed movements or movements marked as recurring.")}
        </p>

        {accounts.length > 1 ? (
          <label className="app-fin-field">
            <span className="app-field-label">{tr("Group")}</span>
            <select
              className="app-input app-fin-select"
              value={accountId}
              data-testid="finances-pwa-recurring-account"
              onChange={(event) => chooseAccount(event.target.value)}
            >
              {accounts.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.name}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        <label className="app-fin-recurring-toggle">
          <input
            type="checkbox"
            checked={includeMuted}
            data-testid="finances-pwa-recurring-include-muted"
            onChange={(event) => toggleMuted(event.target.checked)}
          />
          <span>{tr("Show silenced")}</span>
        </label>

        {!canEdit ? (
          <p className="app-fin-note" data-testid="finances-pwa-recurring-viewer-note">
            {tr("A viewer can read recurring expenses but cannot confirm or silence them.")}
          </p>
        ) : null}

        {notice ? (
          <p role="status" className="app-fin-recurring-notice" data-testid="finances-pwa-recurring-notice">
            {notice}
          </p>
        ) : null}
        {error ? (
          <p role="alert" className="app-fin-recurring-error" data-testid="finances-pwa-recurring-error">
            {error}
          </p>
        ) : null}
        {loading ? (
          <p role="status" className="app-fin-note" data-testid="finances-pwa-recurring-loading">
            …
          </p>
        ) : null}

        {data === null && !loading ? (
          <p role="alert" className="app-fin-note">
            {tr("Could not load recurring expenses.")}
          </p>
        ) : (
          <>
            <div className="app-fin-recurring-summary" data-testid="finances-pwa-recurring-summary">
              <div className="app-fin-recurring-total">
                <span className="app-fin-note">{tr("Estimated monthly cost")}</span>
                <span
                  className="app-fin-recurring-total-value"
                  data-testid="finances-pwa-recurring-monthly-total"
                >
                  {money(data?.monthly_total_minor ?? 0)}
                </span>
              </div>
              <div className="app-fin-recurring-total">
                <span className="app-fin-note">{tr("Estimated annual cost")}</span>
                <span
                  className="app-fin-recurring-total-value"
                  data-testid="finances-pwa-recurring-annual-total"
                >
                  {money(data?.annual_total_minor ?? 0)}
                </span>
              </div>
            </div>
            <p className="app-fin-note">{tr("Totals exclude silenced recurring expenses.")}</p>

            {series.length === 0 ? (
              <div className="app-fin-empty" data-testid="finances-pwa-recurring-empty">
                <p className="app-fin-recurring-empty-title">{tr("No recurring expenses detected yet.")}</p>
                <p className="app-fin-note">
                  {tr("Recurring expenses appear when the same confirmed expense repeats about once a month, or when you mark a movement as recurring.")}
                </p>
              </div>
            ) : (
              <ul
                role="list"
                className="app-fin-report-list"
                data-testid="finances-pwa-recurring-list"
              >
                {series.map((entry) => {
                  const lookup = financesCategoryLookup(entry.category_key, catalogue);
                  const priceLabel = recurringPriceTrendLabel(entry, tr);
                  const muted = entry.status === "muted";
                  return (
                    <li
                      key={entry.series_key}
                      className="app-fin-report-row app-fin-budget-row app-fin-recurring-row"
                      data-testid={`finances-pwa-recurring-row-${entry.series_key}`}
                      data-status={entry.status}
                    >
                      <span className="app-fin-report-row-head">
                        <span className="app-fin-report-name app-fin-category-inline">
                          {lookup ? (
                            <CategoryIcon
                              icon={lookup.leaf.icon}
                              colorSlot={lookup.group.color_slot}
                              size={20}
                              iconSize={12}
                            />
                          ) : null}
                          <span>{entry.label}</span>
                        </span>
                        <span className="app-fin-recurring-badges">
                          <span
                            className={badgeClass(entry.status)}
                            data-testid={`finances-pwa-recurring-status-${entry.series_key}`}
                          >
                            {recurringStatusLabel(entry.status, tr)}
                          </span>
                          {recurringIsEstimated(entry) ? (
                            <span className="app-fin-badge app-fin-badge--warning">
                              {tr("Estimated")}
                            </span>
                          ) : null}
                          {priceLabel ? (
                            <span className="app-fin-badge app-fin-badge--warning">
                              {priceLabel}
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span className="app-fin-note">
                        {recurringCategoryLabel(entry, catalogue)} ·{" "}
                        {recurringFrequencyLabel(entry.frequency, tr)} ·{" "}
                        {recurringOccurrencesText(entry.occurrence_count, tr)}
                      </span>
                      <dl className="app-fin-summary-grid app-fin-recurring-grid">
                        <div>
                          <dt>{tr("Average")}</dt>
                          <dd>{money(entry.average_amount_minor)}</dd>
                        </div>
                        <div>
                          <dt>{tr("Last charge")}</dt>
                          <dd>{money(entry.last_amount_minor)}</dd>
                        </div>
                        <div>
                          <dt>{tr("Estimated monthly cost")}</dt>
                          <dd>{money(entry.monthly_cost_minor)}</dd>
                        </div>
                        <div>
                          <dt>{tr("Estimated annual cost")}</dt>
                          <dd>{money(entry.annual_cost_minor)}</dd>
                        </div>
                        <div>
                          <dt>{tr("Next estimated charge")}</dt>
                          <dd data-testid={`finances-pwa-recurring-next-${entry.series_key}`}>
                            {formatCalendarDate(entry.next_estimated_on, locale)}
                          </dd>
                        </div>
                      </dl>
                      {canEdit ? (
                        <div className="app-fin-budget-actions">
                          {muted ? (
                            <button
                              type="button"
                              className="app-btn app-btn--ghost"
                              data-testid={`finances-pwa-recurring-restore-${entry.series_key}`}
                              aria-label={tr("Restore {label}", { label: entry.label })}
                              disabled={busy}
                              onClick={() => void updateStatus(entry, "restore")}
                            >
                              {tr("Restore")}
                            </button>
                          ) : (
                            <>
                              {entry.status !== "confirmed" ? (
                                <button
                                  type="button"
                                  className="app-btn app-btn--ghost"
                                  data-testid={`finances-pwa-recurring-confirm-${entry.series_key}`}
                                  aria-label={tr("Confirm {label}", { label: entry.label })}
                                  disabled={busy}
                                  onClick={() => void updateStatus(entry, "confirmed")}
                                >
                                  {tr("Confirm")}
                                </button>
                              ) : null}
                              <button
                                type="button"
                                className="app-btn app-btn--danger-soft app-fin-recurring-mute"
                                data-testid={`finances-pwa-recurring-mute-${entry.series_key}`}
                                aria-label={tr("Silence {label}", { label: entry.label })}
                                disabled={busy}
                                onClick={() => void updateStatus(entry, "muted")}
                              >
                                {tr("Silence")}
                              </button>
                            </>
                          )}
                        </div>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        )}
      </section>
    </>
  );
}
