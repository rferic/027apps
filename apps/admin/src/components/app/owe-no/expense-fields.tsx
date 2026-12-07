"use client";

import { useState } from "react";
import type { Locale } from "@027apps/i18n/types.js";
import { formatMoney, parseAmountToMinor, parseShareToMinor } from "@/lib/app/format";

/** One member as the expense form offers them. */
export interface ExpenseMember {
  id: string;
  displayName: string;
}

/** The copy the form needs, already translated by the server page. */
export interface ExpenseFormLabels {
  addExpense: string;
  editExpense: string;
  description: string;
  amount: string;
  date: string;
  paidBy: string;
  members: string;
  split: string;
  splitEqually: string;
  exactAmounts: string;
  save: string;
  cancel: string;
  failed: string;
}

export type ExpenseSplit = "equal" | "exact";

export interface ExpenseInitialValues {
  description: string;
  amount: string;
  occurredOn: string;
  paidById: string | null;
  participantIds: readonly string[];
  split: ExpenseSplit;
  /** Prefilled exact shares, keyed by member id, when `split` is exact. */
  exactAmounts: Readonly<Record<string, string>>;
}

/** An empty exact field is a zero share; anything else must parse. */
function shareValue(raw: string | undefined): number | null {
  if (raw === undefined || raw.trim() === "") return 0;
  return parseShareToMinor(raw);
}

function sumExact(
  selected: readonly string[],
  exact: Readonly<Record<string, string>>,
): { total: number; valid: boolean } {
  const values = selected.map((memberId) => shareValue(exact[memberId]));
  return {
    valid: values.every((value) => value !== null),
    total: values.reduce<number>((sum, value) => sum + (value ?? 0), 0),
  };
}

function toggleSelected(list: readonly string[], memberId: string): string[] {
  return list.includes(memberId)
    ? list.filter((candidate) => candidate !== memberId)
    : [...list, memberId];
}

function submitEnabled(
  pending: boolean,
  selectedCount: number,
  split: ExpenseSplit,
  exactReady: boolean,
): boolean {
  return !pending && selectedCount > 0 && (split === "equal" || exactReady);
}

function SplitPicker({
  split,
  labels,
  onChange,
}: {
  split: ExpenseSplit;
  labels: ExpenseFormLabels;
  onChange: (next: ExpenseSplit) => void;
}) {
  return (
    <fieldset className="app-field app-fieldset">
      <legend className="app-field-label">{labels.split}</legend>
      <div className="app-split-options">
        <label className="app-check">
          <input
            type="radio"
            name="split"
            value="equal"
            checked={split === "equal"}
            onChange={() => onChange("equal")}
          />
          <span>{labels.splitEqually}</span>
        </label>
        <label className="app-check">
          <input
            type="radio"
            name="split"
            value="exact"
            checked={split === "exact"}
            onChange={() => onChange("exact")}
          />
          <span>{labels.exactAmounts}</span>
        </label>
      </div>
    </fieldset>
  );
}

function ExactShares({
  members,
  selected,
  exact,
  currency,
  locale,
  total,
  exactTotal,
  ready,
  onChange,
}: {
  members: readonly ExpenseMember[];
  selected: readonly string[];
  exact: Readonly<Record<string, string>>;
  currency: string;
  locale: Locale;
  total: number;
  exactTotal: number;
  ready: boolean;
  onChange: (memberId: string, value: string) => void;
}) {
  const chosen = members.filter((member) => selected.includes(member.id));
  return (
    <>
      <div className="app-exact-list">
        {chosen.map((member) => (
          <label key={member.id} className="app-field app-exact-row">
            <span className="app-field-label">{member.displayName}</span>
            <span className="app-input-wrap">
              <input
                name={`exact_${member.id}`}
                className="app-input"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={exact[member.id] ?? ""}
                onChange={(event) => onChange(member.id, event.target.value)}
              />
              <span className="app-input-suffix" aria-hidden="true">
                {currency}
              </span>
            </span>
          </label>
        ))}
      </div>
      <p
        role="status"
        aria-live="polite"
        className={`app-form-sum${ready ? "" : " app-form-sum--bad"}`}
      >
        {formatMoney(exactTotal, currency, locale)} / {formatMoney(total, currency, locale)}
      </p>
    </>
  );
}

/**
 * The expense form's fields. It is presentational on purpose: the client
 * wrapper owns the sheet, the action state and the close behavior. The form
 * keeps an exact distribution when editing one: switching to equal is a
 * deliberate act, never a side effect of opening the sheet.
 */
export function ExpenseFields({
  action,
  groupId,
  movementId,
  currency,
  locale,
  members,
  initial,
  labels,
  pending,
  error,
  onCancel,
}: {
  action: (formData: FormData) => void;
  groupId: string;
  movementId?: string;
  currency: string;
  locale: Locale;
  members: readonly ExpenseMember[];
  initial: ExpenseInitialValues;
  labels: ExpenseFormLabels;
  pending: boolean;
  error: boolean;
  onCancel: () => void;
}) {
  const [amount, setAmount] = useState(initial.amount);
  const [split, setSplit] = useState<ExpenseSplit>(initial.split);
  const [selected, setSelected] = useState<string[]>([...initial.participantIds]);
  const [exact, setExact] = useState<Record<string, string>>({ ...initial.exactAmounts });

  const total = parseAmountToMinor(amount) ?? 0;
  const exactSum = sumExact(selected, exact);
  const exactReady = exactSum.valid && total > 0 && exactSum.total === total;
  const canSubmit = submitEnabled(pending, selected.length, split, exactReady);

  const toggleMember = (memberId: string) => {
    setSelected((current) => toggleSelected(current, memberId));
  };

  return (
    <form action={action} className="app-expense-form">
      <h2 className="app-form-title">
        {movementId ? labels.editExpense : labels.addExpense}
      </h2>

      <input type="hidden" name="group" value={groupId} />
      {movementId ? <input type="hidden" name="movement" value={movementId} /> : null}

      <label className="app-field">
        <span className="app-field-label">{labels.description}</span>
        <input
          name="description"
          className="app-input"
          type="text"
          required
          maxLength={200}
          autoComplete="off"
          defaultValue={initial.description}
        />
      </label>

      <div className="app-field-row">
        <label className="app-field">
          <span className="app-field-label">{labels.amount}</span>
          <span className="app-input-wrap">
            <input
              name="amount"
              className="app-input"
              type="text"
              inputMode="decimal"
              required
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <span className="app-input-suffix" aria-hidden="true">
              {currency}
            </span>
          </span>
        </label>

        <label className="app-field">
          <span className="app-field-label">{labels.date}</span>
          <input
            name="occurred_on"
            className="app-input"
            type="date"
            required
            defaultValue={initial.occurredOn}
          />
        </label>
      </div>

      <label className="app-field">
        <span className="app-field-label">{labels.paidBy}</span>
        <select name="paid_by" className="app-input" defaultValue={initial.paidById ?? undefined}>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.displayName}
            </option>
          ))}
        </select>
      </label>

      <fieldset className="app-field app-fieldset">
        <legend className="app-field-label">{labels.members}</legend>
        <div className="app-check-list">
          {members.map((member) => (
            <label key={member.id} className="app-check">
              <input
                type="checkbox"
                name="participants"
                value={member.id}
                checked={selected.includes(member.id)}
                onChange={() => toggleMember(member.id)}
              />
              <span>{member.displayName}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <SplitPicker split={split} labels={labels} onChange={setSplit} />

      {split === "exact" ? (
        <ExactShares
          members={members}
          selected={selected}
          exact={exact}
          currency={currency}
          locale={locale}
          total={total}
          exactTotal={exactSum.total}
          ready={exactReady}
          onChange={(memberId, value) =>
            setExact((current) => ({ ...current, [memberId]: value }))
          }
        />
      ) : null}

      {error ? (
        <p role="alert" className="app-form-error">
          {labels.failed}
        </p>
      ) : null}

      <div className="app-form-actions">
        <button type="button" className="app-btn app-btn--ghost" onClick={onCancel}>
          {labels.cancel}
        </button>
        <button type="submit" className="app-btn app-btn--primary" disabled={!canSubmit}>
          {labels.save}
        </button>
      </div>
    </form>
  );
}
