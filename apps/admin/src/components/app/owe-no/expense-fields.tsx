"use client";

import { useId, useRef, useState } from "react";
import type { Locale } from "@027apps/i18n/types.js";
import { formatMoney, parseAmountToMinor, parseShareToMinor } from "@/lib/app/format";
import {
  chooseCreatedCategory,
  filterCategories,
  insertEmojiAtSelection,
  type OweCategoryOption,
} from "@/lib/app/owe-no-form";
import { EmojiPalette, type EmojiLabels } from "./emoji-palette";
import { DialogActions } from "@/components/ui/action-dock";

/** One member as the expense form offers them. */
export interface ExpenseMember {
  id: string;
  displayName: string;
}

/** One category the sheet offers; archived ones are filtered out upstream. */
export type ExpenseCategory = OweCategoryOption;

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
  /** The same key was saved with another body; the form must be redone. */
  idempotencyConflict: string;
  category: string;
  noCategory: string;
  searchCategories: string;
  newCategory: string;
  createCategory: string;
  categoryExists: string;
  categoryFailed: string;
  emoji: EmojiLabels;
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
  /** The movement's category, or null when it has none. */
  categoryId: string | null;
}

type CreateCategory = (
  groupId: string,
  name: string,
) => Promise<
  | { status: "success"; category: ExpenseCategory }
  | { status: "error"; failure: "failed" | "exists" }
>;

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

function CategoryField({
  groupId,
  categories,
  initialId,
  labels,
  createCategory,
}: {
  groupId: string;
  categories: readonly ExpenseCategory[];
  initialId: string | null;
  labels: ExpenseFormLabels;
  createCategory: CreateCategory;
}) {
  const [options, setOptions] = useState<ExpenseCategory[]>([...categories]);
  const [selected, setSelected] = useState(initialId ?? "");
  const [query, setQuery] = useState("");
  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<"exists" | "failed" | null>(null);
  const matches = filterCategories(options, query);

  async function create(): Promise<void> {
    const trimmed = name.trim();
    if (trimmed === "" || pending) return;
    setPending(true);
    setError(null);
    const result = await createCategory(groupId, trimmed);
    setPending(false);
    if (result.status === "error") {
      setError(result.failure);
      return;
    }
    const chosen = chooseCreatedCategory(options, {
      id: result.category.id,
      name: result.category.name,
    });
    setOptions(chosen.categories);
    setSelected(chosen.categoryId);
    setNewOpen(false);
    setName("");
    setQuery("");
  }

  return (
    <fieldset className="app-field app-fieldset">
      <legend className="app-field-label">{labels.category}</legend>
      <input type="hidden" name="category" value={selected} />
      <input
        type="search"
        className="app-input"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={labels.searchCategories}
        aria-label={labels.searchCategories}
        autoComplete="off"
      />
      <select
        className="app-input"
        value={selected}
        aria-label={labels.category}
        onChange={(event) => setSelected(event.target.value)}
      >
        <option value="">{labels.noCategory}</option>
        {matches.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </select>

      {newOpen ? (
        <div className="app-new-category">
          <input
            type="text"
            className="app-input"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={labels.newCategory}
            aria-label={labels.newCategory}
            maxLength={40}
            autoComplete="off"
          />
          <button
            type="button"
            className="app-btn app-btn--ghost"
            onClick={() => void create()}
            disabled={pending || name.trim() === ""}
          >
            {labels.createCategory}
          </button>
          <button
            type="button"
            className="app-btn app-btn--ghost"
            onClick={() => {
              setNewOpen(false);
              setName("");
              setError(null);
            }}
          >
            {labels.cancel}
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="app-movement-edit"
          onClick={() => {
            setNewOpen(true);
            setError(null);
          }}
        >
          + {labels.newCategory}
        </button>
      )}

      {error ? (
        <p role="alert" className="app-form-error">
          {error === "exists" ? labels.categoryExists : labels.categoryFailed}
        </p>
      ) : null}
    </fieldset>
  );
}

function DescriptionField({
  initial,
  labels,
}: {
  initial: string;
  labels: ExpenseFormLabels;
}) {
  const [description, setDescription] = useState(initial);
  const input = useRef<HTMLInputElement>(null);
  // A label may not contain the emoji buttons, so the input is labelled
  // explicitly and the palette is its sibling.
  const inputId = useId();

  function insert(emoji: string): void {
    const field = input.current;
    const next = insertEmojiAtSelection(
      description,
      emoji,
      field?.selectionStart ?? null,
      field?.selectionEnd ?? null,
    );
    setDescription(next.text);
    requestAnimationFrame(() => {
      field?.focus();
      field?.setSelectionRange(next.caret, next.caret);
    });
  }

  return (
    <div className="app-field">
      <label className="app-field-label" htmlFor={inputId}>
        {labels.description}
      </label>
      <span className="app-title-row">
        <input
          ref={input}
          id={inputId}
          name="description"
          className="app-input"
          type="text"
          required
          maxLength={200}
          autoComplete="off"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
        <EmojiPalette labels={labels.emoji} onPick={insert} />
      </span>
    </div>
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
  categories,
  initial,
  labels,
  createCategory,
  pending,
  failure,
  onCancel,
}: {
  action: (formData: FormData) => void;
  groupId: string;
  movementId?: string;
  currency: string;
  locale: Locale;
  members: readonly ExpenseMember[];
  categories: readonly ExpenseCategory[];
  initial: ExpenseInitialValues;
  labels: ExpenseFormLabels;
  createCategory: CreateCategory;
  pending: boolean;
  /** Why the last save failed, when a plain "save failed" would hide the cause. */
  failure?: "failed" | "idempotency";
  onCancel: () => void;
}) {
  // One key per mounted form: a retry after a lost reply reuses it, so the
  // domain returns the original expense instead of recording a second one.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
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
      <input type="hidden" name="idempotency" value={idempotencyKey} />

      <DescriptionField initial={initial.description} labels={labels} />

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

      <CategoryField
        groupId={groupId}
        categories={categories}
        initialId={initial.categoryId}
        labels={labels}
        createCategory={createCategory}
      />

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

      {failure ? (
        <p role="alert" className="app-form-error">
          {failure === "idempotency" ? labels.idempotencyConflict : labels.failed}
        </p>
      ) : null}

      <DialogActions>
        <button type="button" className="app-btn app-btn--text" onClick={onCancel}>
          {labels.cancel}
        </button>
        <button type="submit" className="app-btn app-btn--primary" disabled={!canSubmit}>
          {labels.save}
        </button>
      </DialogActions>
    </form>
  );
}
