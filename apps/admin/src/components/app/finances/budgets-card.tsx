"use client";

import { useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { BudgetProgress, BudgetsResult } from "@/lib/finances-client";
import {
  requestDeleteBudget,
  requestListBudgets,
  requestUpsertBudget,
} from "@/lib/finances-client";
import { amountInputValue, formatMoney, parseAmountToMinor } from "@/lib/app/format";
import {
  availableBudgetGroups,
  budgetBarWidth,
  budgetGroupChoices,
  budgetGroupLabel,
  budgetRemainingText,
  budgetSpentText,
  budgetStatusText,
} from "@/lib/app/budgets";
import { CategoryIcon } from "@/components/finances/category-icon";
import { DialogActions } from "@/components/ui/action-dock";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface PwaBudgetAccount {
  id: string;
  name: string;
  base_currency: string;
  role: string | null;
}

export interface FinancesPwaBudgetsCardProps {
  initial: BudgetsResult | null;
  accounts: readonly PwaBudgetAccount[];
  initialAccountId: string;
  /** Optional bank-account scope; reloads keep it. */
  bankAccountId?: string | null;
  initialMonth: string;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  messages: TranslationMap;
  defaultFormOpen?: boolean;
}

function statusClass(status: BudgetProgress["status"]): string {
  if (status === "exceeded") return "app-fin-budget-status--exceeded";
  if (status === "warning") return "app-fin-budget-status--warning";
  return "app-fin-budget-status--ok";
}

function barClass(status: BudgetProgress["status"]): string {
  if (status === "exceeded") return "app-fin-bar-fill app-fin-bar-fill--exceeded";
  if (status === "warning") return "app-fin-bar-fill app-fin-bar-fill--warning";
  return "app-fin-bar-fill";
}

/**
 * PWA "Presupuestos mensuales" card on the report screen. Same behaviour and
 * thresholds as the panel section: progress with warning at 80 % and exceeded
 * at 100 %, add/edit/remove for owners and editors, read-only for viewers.
 */
// eslint-disable-next-line complexity
export function FinancesPwaBudgetsCard({
  initial,
  accounts,
  initialAccountId,
  bankAccountId = null,
  initialMonth,
  catalogue,
  locale,
  messages,
  defaultFormOpen = false,
}: FinancesPwaBudgetsCardProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [accountId, setAccountId] = useState(initialAccountId);
  const [month, setMonth] = useState(initialMonth);
  const [data, setData] = useState<BudgetsResult | null>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [formOpen, setFormOpen] = useState(defaultFormOpen);
  const [formGroup, setFormGroup] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const account = accounts.find((entry) => entry.id === accountId) ?? null;
  const canEdit = account !== null && account.role !== "viewer";
  const budgets = data?.budgets ?? [];
  const addable = availableBudgetGroups(catalogue, budgets);
  const choices = budgetGroupChoices(catalogue);
  const currency = data?.currency ?? account?.base_currency ?? "EUR";
  const money = (minor: number) => formatMoney(minor, currency, locale);

  async function reload(nextAccountId: string, nextMonth: string): Promise<void> {
    if (!nextAccountId || !nextMonth) return;
    setLoading(true);
    setError(null);
    const result = await requestListBudgets(
      nextAccountId,
      nextMonth,
      undefined,
      bankAccountId,
    );
    setLoading(false);
    if (result.ok) {
      setData(result.value);
    } else {
      setError(tr("Could not load budgets."));
    }
  }

  function chooseAccount(next: string): void {
    setAccountId(next);
    setNotice(null);
    setFormOpen(false);
    void reload(next, month);
  }

  function chooseMonth(next: string): void {
    setMonth(next);
    setNotice(null);
    void reload(accountId, next);
  }

  function openAdd(): void {
    setFormGroup(addable[0]?.key ?? "");
    setFormAmount("");
    setFormError(null);
    setNotice(null);
    setFormOpen(true);
  }

  function openEdit(budget: BudgetProgress): void {
    setFormGroup(budget.group_key);
    setFormAmount(amountInputValue(budget.amount_minor, locale));
    setFormError(null);
    setNotice(null);
    setFormOpen(true);
  }

  async function save(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const minor = parseAmountToMinor(formAmount);
    if (minor === null) {
      setFormError(tr("The amount must be greater than zero."));
      return;
    }
    if (!formGroup) {
      setFormError(tr("Choose a group"));
      return;
    }
    setBusy(true);
    setFormError(null);
    const result = await requestUpsertBudget(accountId, formGroup, minor);
    setBusy(false);
    if (!result.ok) {
      setFormError(
        result.failure.reason === "invalid_group"
          ? tr("This group cannot have a budget.")
          : tr("Could not save the budget."),
      );
      return;
    }
    setFormOpen(false);
    setNotice(tr("Budget saved."));
    await reload(accountId, month);
  }

  async function remove(groupKey: string): Promise<void> {
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await requestDeleteBudget(accountId, groupKey);
    setBusy(false);
    if (!result.ok) {
      setError(tr("Could not remove the budget."));
      return;
    }
    setNotice(tr("Budget removed."));
    await reload(accountId, month);
  }

  const editingExisting = budgets.some((budget) => budget.group_key === formGroup);
  const formChoices = editingExisting
    ? choices.filter((choice) => choice.key === formGroup)
    : addable;

  return (
    <section className="app-fin-card" data-testid="finances-pwa-budgets">
      <div className="app-fin-card-head">
        <h2 className="app-fin-card-title">{tr("Monthly budgets")}</h2>
        {canEdit && !formOpen ? (
          <button
            type="button"
            className="app-btn app-btn--ghost"
            data-testid="finances-pwa-budget-add"
            disabled={loading || busy || addable.length === 0}
            onClick={openAdd}
          >
            {tr("Add budget")}
          </button>
        ) : null}
      </div>
      <p className="app-fin-note">
        {tr("Set a monthly amount for a personal-spending category group and follow its progress.")}
      </p>

      <div className="app-fin-field-row">
        {accounts.length > 1 ? (
          <label className="app-fin-field">
            <span className="app-field-label">{tr("Group")}</span>
            <select
              className="app-input app-fin-select"
              value={accountId}
              data-testid="finances-pwa-budget-account"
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
        <label className="app-fin-field">
          <span className="app-field-label">{tr("Month")}</span>
          <input
            type="month"
            className="app-input"
            value={month}
            data-testid="finances-pwa-budget-month"
            onChange={(event) => chooseMonth(event.target.value)}
          />
        </label>
      </div>

      {!canEdit && account ? (
        <p className="app-fin-note" data-testid="finances-pwa-budget-viewer-note">
          {tr("A viewer can read budgets but cannot change them.")}
        </p>
      ) : null}
      {notice ? (
        <p className="app-fin-note" role="status" data-testid="finances-pwa-budget-notice">
          {notice}
        </p>
      ) : null}
      {error ? (
        <div className="app-fin-alert" role="alert" data-testid="finances-pwa-budget-error">
          <span className="app-fin-alert-title">{error}</span>
        </div>
      ) : null}

      {formOpen && canEdit ? (
        <form
          className="app-fin-budget-form"
          data-testid="finances-pwa-budget-form"
          onSubmit={(event) => void save(event)}
        >
          <label className="app-fin-field">
            <span className="app-field-label">{tr("Choose a group")}</span>
            <select
              className="app-input app-fin-select"
              value={formGroup}
              data-testid="finances-pwa-budget-form-group"
              disabled={editingExisting}
              onChange={(event) => setFormGroup(event.target.value)}
            >
              {formChoices.map((choice) => (
                <option key={choice.key} value={choice.key}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
          <label className="app-fin-field">
            <span className="app-field-label">
              {tr("Monthly amount")} ({currency})
            </span>
            <input
              type="text"
              inputMode="decimal"
              className="app-input"
              autoComplete="off"
              value={formAmount}
              data-testid="finances-pwa-budget-form-amount"
              onChange={(event) => setFormAmount(event.target.value)}
            />
          </label>
          {formError ? (
            <p className="app-fin-note" role="alert" data-testid="finances-pwa-budget-form-error">
              {formError}
            </p>
          ) : null}
          <DialogActions>
            <button
              type="button"
              className="app-btn app-btn--text"
              disabled={busy}
              data-testid="finances-pwa-budget-cancel"
              onClick={() => {
                setFormOpen(false);
                setFormError(null);
              }}
            >
              {tr("Cancel")}
            </button>
            <button
              type="submit"
              className="app-btn app-btn--primary"
              disabled={busy}
              data-testid="finances-pwa-budget-save"
            >
              {tr("Save budget")}
            </button>
          </DialogActions>
        </form>
      ) : null}

      {data === null && !loading ? (
        <p className="app-fin-note">{tr("Could not load budgets.")}</p>
      ) : budgets.length === 0 ? (
        <p className="app-fin-note" data-testid="finances-pwa-budgets-empty">
          {tr("No budgets yet.")}
        </p>
      ) : (
        <ul role="list" className="app-fin-report-list">
          {budgets.map((budget) => {
            const group = catalogue.groups.find((entry) => entry.key === budget.group_key);
            const label = budgetGroupLabel(budget.group_key, catalogue);
            const width = budgetBarWidth(budget.percent);
            const status = budgetStatusText(budget.status, tr);
            return (
              <li
                key={budget.group_key}
                className="app-fin-report-row app-fin-budget-row"
                data-testid={`finances-pwa-budget-row-${budget.group_key}`}
              >
                <span className="app-fin-report-row-head">
                  <span className="app-fin-report-name app-fin-category-inline">
                    {group ? (
                      <CategoryIcon
                        icon={group.icon}
                        colorSlot={group.color_slot}
                        size={20}
                        iconSize={12}
                      />
                    ) : null}
                    <span>{label}</span>
                  </span>
                  <span className={`app-fin-budget-status ${statusClass(budget.status)}`}>
                    {budget.percent}% · {status}
                  </span>
                </span>
                <span
                  className="app-fin-bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={width}
                  aria-valuetext={`${label}: ${budget.percent}% — ${budgetSpentText(budget, money, tr)}`}
                  aria-label={label}
                  data-testid={`finances-pwa-budget-bar-${budget.group_key}`}
                  data-status={budget.status}
                >
                  <span className={barClass(budget.status)} style={{ width: `${width}%` }} />
                </span>
                <span className="app-fin-budget-meta">
                  <span>{budgetSpentText(budget, money, tr)}</span>
                  <span>{budgetRemainingText(budget, money, tr)}</span>
                </span>
                {canEdit ? (
                  <span className="app-fin-budget-actions">
                    <button
                      type="button"
                      className="app-btn app-btn--ghost"
                      disabled={busy}
                      data-testid={`finances-pwa-budget-edit-${budget.group_key}`}
                      onClick={() => openEdit(budget)}
                    >
                      {tr("Edit budget")}
                    </button>
                    <button
                      type="button"
                      className="app-btn app-btn--danger-soft"
                      disabled={busy}
                      data-testid={`finances-pwa-budget-remove-${budget.group_key}`}
                      onClick={() => void remove(budget.group_key)}
                    >
                      {tr("Remove budget")}
                    </button>
                  </span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
