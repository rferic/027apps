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
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface BudgetAccountOption {
  id: string;
  name: string;
  base_currency: string;
  role: string | null;
}

/** Remount key for the budgets section when its group, bank scope or month changes. */
export function budgetsScopeKey(
  accountId: string | null | undefined,
  bankAccountId: string | null | undefined,
  month: string,
): string {
  return `${accountId ?? ""}:${bankAccountId ?? "all"}:${month}`;
}

export interface FinancesBudgetsSectionProps {
  /** Server-loaded budgets for the initial account and month; null shows an error state. */
  initial: BudgetsResult | null;
  accounts: readonly BudgetAccountOption[];
  initialAccountId: string | null;
  initialMonth: string;
  /** Optional bank-account scope for the progress; reloads keep it. */
  bankAccountId?: string | null;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  messages: TranslationMap;
  /** Tests render the form already open; production opens it from Add budget. */
  defaultFormOpen?: boolean;
}

function statusVariant(status: BudgetProgress["status"]): BadgeVariant {
  if (status === "exceeded") return "destructive";
  if (status === "warning") return "warning";
  return "success";
}

function barToneClass(status: BudgetProgress["status"]): string {
  if (status === "exceeded") return "bg-destructive";
  if (status === "warning") return "bg-warning";
  return "bg-accent";
}

function statusTextClass(status: BudgetProgress["status"]): string {
  if (status === "exceeded") return "text-destructive";
  if (status === "warning") return "text-warning";
  return "text-success";
}

function BudgetRow({
  budget,
  catalogue,
  money,
  tr,
  canEdit,
  onEdit,
  onRemove,
  busy,
}: {
  budget: BudgetProgress;
  catalogue: LocalizedCatalogue;
  money: (minor: number) => string;
  tr: Translate;
  canEdit: boolean;
  onEdit: () => void;
  onRemove: () => void;
  busy: boolean;
}) {
  const group = catalogue.groups.find((entry) => entry.key === budget.group_key);
  const label = budgetGroupLabel(budget.group_key, catalogue);
  const width = budgetBarWidth(budget.percent);
  const status = budgetStatusText(budget.status, tr);
  return (
    <li
      className="flex flex-col gap-2 rounded-control border border-border bg-background p-3"
      data-testid={`finances-budget-row-${budget.group_key}`}
    >
      <div className="flex min-w-0 flex-wrap items-start justify-between gap-2">
        <span className="flex min-w-0 items-center gap-2">
          {group ? (
            <CategoryIcon
              icon={group.icon}
              colorSlot={group.color_slot}
              size={24}
              iconSize={14}
              testId={`finances-budget-icon-${budget.group_key}`}
            />
          ) : null}
          <span className="min-w-0 break-words text-sm font-semibold">{label}</span>
        </span>
        <span className="flex flex-none items-center gap-2">
          <span
            className={`font-mono text-sm font-semibold tabular-nums ${statusTextClass(budget.status)}`}
            data-testid={`finances-budget-percent-${budget.group_key}`}
          >
            {`${budget.percent}%`}
          </span>
          <Badge variant={statusVariant(budget.status)} data-testid={`finances-budget-status-${budget.group_key}`}>
            {status}
          </Badge>
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={width}
        aria-valuetext={`${label}: ${budget.percent}% — ${budgetSpentText(budget, money, tr)}`}
        aria-label={label}
        className="block h-2 w-full overflow-hidden rounded-full bg-muted"
        data-testid={`finances-budget-bar-${budget.group_key}`}
        data-status={budget.status}
      >
        <span
          className={`block h-full rounded-full ${barToneClass(budget.status)}`}
          style={{ width: `${width}%` }}
        />
      </div>
      <p className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{budgetSpentText(budget, money, tr)}</span>
        <span data-testid={`finances-budget-remaining-${budget.group_key}`}>
          {budgetRemainingText(budget, money, tr)}
        </span>
      </p>
      {canEdit ? (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-9"
            data-testid={`finances-budget-edit-${budget.group_key}`}
            disabled={busy}
            onClick={onEdit}
          >
            {tr("Edit budget")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="min-h-9 text-destructive"
            data-testid={`finances-budget-remove-${budget.group_key}`}
            disabled={busy}
            onClick={onRemove}
          >
            {tr("Remove budget")}
          </Button>
        </div>
      ) : null}
    </li>
  );
}

/**
 * "Presupuestos mensuales" section used on the panel report screen: monthly
 * amount per personal-spending category group with spent/remaining progress.
 * Any member with the module grant can read; owners and editors can add,
 * edit or remove budgets; viewers see progress read-only.
 */
// eslint-disable-next-line complexity
export function FinancesBudgetsSection({
  initial,
  accounts,
  initialAccountId,
  initialMonth,
  bankAccountId = null,
  catalogue,
  locale,
  messages,
  defaultFormOpen = false,
}: FinancesBudgetsSectionProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [accountId, setAccountId] = useState(initialAccountId ?? accounts[0]?.id ?? "");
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
  const choices = budgetGroupChoices(catalogue);
  const budgets = data?.budgets ?? [];
  const addable = availableBudgetGroups(catalogue, budgets);
  const currency = data?.currency ?? account?.base_currency ?? "EUR";
  const money = (minor: number) => formatMoney(minor, currency, locale);

  async function reload(nextAccountId: string, nextMonth: string): Promise<void> {
    if (!nextAccountId || !nextMonth) return;
    setLoading(true);
    setError(null);
    const result = await requestListBudgets(nextAccountId, nextMonth, undefined, bankAccountId);
    setLoading(false);
    if (result.ok) {
      setData(result.value);
      setError(null);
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
    const first = addable[0]?.key ?? "";
    setFormGroup(first);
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
    if (!accountId) return;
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
    if (!accountId) return;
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
    <section
      aria-labelledby="finances-budgets-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
      data-testid="finances-budgets"
    >
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 id="finances-budgets-title" className="text-sm font-bold">
            {tr("Monthly budgets")}
          </h2>
          <p className="text-xs text-muted-foreground">
            {tr("Set a monthly amount for a personal-spending category group and follow its progress.")}
          </p>
        </div>
        {canEdit && !formOpen ? (
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            data-testid="finances-budget-add"
            disabled={loading || busy || addable.length === 0}
            onClick={openAdd}
          >
            {tr("Add budget")}
          </Button>
        ) : null}
      </header>

      <div className="flex flex-wrap items-end gap-3">
        {accounts.length > 1 ? (
          <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold">
            {tr("Group")}
            <Select
              value={accountId}
              data-testid="finances-budget-account"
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
        <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold">
          {tr("Month")}
          <input
            type="month"
            value={month}
            data-testid="finances-budget-month"
            className="min-h-11 min-w-0 rounded-control border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            onChange={(event) => chooseMonth(event.target.value)}
          />
        </label>
      </div>

      {!canEdit && account ? (
        <p className="text-xs text-muted-foreground" data-testid="finances-budget-viewer-note">
          {tr("A viewer can read budgets but cannot change them.")}
        </p>
      ) : null}

      {notice ? (
        <p role="status" className="text-xs font-semibold text-success" data-testid="finances-budget-notice">
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs font-semibold text-destructive" data-testid="finances-budget-error">
          {error}
        </p>
      ) : null}
      {loading ? (
        <p role="status" className="text-xs text-muted-foreground" data-testid="finances-budget-loading">
          …
        </p>
      ) : null}

      {formOpen && canEdit ? (
        <form
          className="flex flex-col gap-2 rounded-control border border-border bg-background p-3"
          data-testid="finances-budget-form"
          onSubmit={(event) => void save(event)}
        >
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold">
              {tr("Choose a group")}
              <Select
                value={formGroup}
                data-testid="finances-budget-form-group"
                disabled={editingExisting}
                onChange={(event) => setFormGroup(event.target.value)}
              >
                {formChoices.map((choice) => (
                  <option key={choice.key} value={choice.key}>
                    {choice.label}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex min-w-0 flex-col gap-1 text-xs font-semibold">
              {tr("Monthly amount")} ({currency})
              <input
                type="text"
                inputMode="decimal"
                value={formAmount}
                data-testid="finances-budget-form-amount"
                autoComplete="off"
                placeholder={amountInputValue(0, locale)}
                className="min-h-11 w-full min-w-0 rounded-control border border-border bg-background px-3 text-sm text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                onChange={(event) => setFormAmount(event.target.value)}
              />
            </label>
          </div>
          {formError ? (
            <p role="alert" className="text-xs font-semibold text-destructive" data-testid="finances-budget-form-error">
              {formError}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" className="min-h-11" disabled={busy} data-testid="finances-budget-save">
              {tr("Save budget")}
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="min-h-11"
              disabled={busy}
              data-testid="finances-budget-cancel"
              onClick={() => {
                setFormOpen(false);
                setFormError(null);
              }}
            >
              {tr("Cancel")}
            </Button>
          </div>
        </form>
      ) : null}

      {data === null && !loading ? (
        <p role="alert" className="text-xs text-muted-foreground">
          {tr("Could not load budgets.")}
        </p>
      ) : budgets.length === 0 ? (
        <p className="text-xs text-muted-foreground" data-testid="finances-budgets-empty">
          {tr("No budgets yet.")}
        </p>
      ) : (
        <ul role="list" className="flex flex-col gap-2" data-testid="finances-budget-list">
          {budgets.map((budget) => (
            <BudgetRow
              key={budget.group_key}
              budget={budget}
              catalogue={catalogue}
              money={money}
              tr={tr}
              canEdit={canEdit}
              busy={busy}
              onEdit={() => openEdit(budget)}
              onRemove={() => void remove(budget.group_key)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
