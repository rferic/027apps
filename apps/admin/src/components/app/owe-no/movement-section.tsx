"use client";

import { useActionState, useEffect, useState } from "react";
import type { Locale } from "@027apps/i18n/types.js";
import { saveExpenseAction, type ExpenseFormState } from "@/app/app/owe-no/actions";
import { EmptyState } from "@/components/app/states";
import {
  ExpenseFields,
  type ExpenseCategory,
  type ExpenseFormLabels,
  type ExpenseMember,
  type ExpenseSplit,
} from "./expense-fields";

/** One movement already formatted by the server: the client only paints it. */
export interface MovementRow {
  id: string;
  kind: "expense" | "settlement";
  description: string;
  amountLabel: string;
  dateLabel: string;
  payerLabel: string;
  editable: boolean;
  /** Initial values of the edit form, in the request language. */
  amountInput: string;
  occurredOn: string;
  paidById: string;
  participantIds: string[];
  split: ExpenseSplit;
  exactAmounts: Record<string, string>;
  categoryId: string | null;
}

export interface MovementSectionLabels extends ExpenseFormLabels {
  edit: string;
  noMovements: string;
  close: string;
}

const INITIAL_STATE: ExpenseFormState = { status: "idle" };

function MovementTile({ kind }: { kind: MovementRow["kind"] }) {
  return (
    <span className={`app-movement-tile app-movement-tile--${kind}`} aria-hidden="true">
      {kind === "expense" ? "↑" : "·"}
    </span>
  );
}

/**
 * Activity: the add button, the movements and the expense sheet. It is a client
 * component only because opening, closing and editing are local state; no data
 * is fetched here, and every mutation goes through a server action.
 */
export function MovementSection({
  groupId,
  currency,
  locale,
  currentMemberId,
  members,
  categories,
  movements,
  defaultDate,
  labels,
  createCategory,
}: {
  groupId: string;
  currency: string;
  locale: Locale;
  currentMemberId: string | null;
  members: readonly ExpenseMember[];
  categories: readonly ExpenseCategory[];
  movements: readonly MovementRow[];
  defaultDate: string;
  labels: MovementSectionLabels;
  createCategory: (
    groupId: string,
    name: string,
  ) => Promise<
    | { status: "success"; category: ExpenseCategory }
    | { status: "error"; failure: "failed" | "exists" }
  >;
}) {
  const [editing, setEditing] = useState<MovementRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  const close = () => {
    setSheetOpen(false);
    setEditing(null);
  };

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setEditing(null);
      setSheetOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [sheetOpen]);

  const initial = editing
    ? {
        description: editing.description,
        amount: editing.amountInput,
        occurredOn: editing.occurredOn,
        paidById: editing.paidById,
        participantIds: editing.participantIds,
        split: editing.split,
        exactAmounts: editing.exactAmounts,
        categoryId: editing.categoryId,
      }
    : {
        description: "",
        amount: "",
        occurredOn: defaultDate,
        paidById: currentMemberId,
        participantIds: members.map((member) => member.id),
        split: "equal" as const,
        exactAmounts: {},
        categoryId: null,
      };

  return (
    <section className="app-owe-pane">
      <button
        type="button"
        className="app-owe-add"
        onClick={() => {
          setEditing(null);
          setSheetOpen(true);
        }}
      >
        {labels.addExpense}
      </button>

      {movements.length === 0 ? (
        <EmptyState message={labels.noMovements} />
      ) : (
        <ul role="list" className="app-movements">
          {movements.map((movement) => (
            <li key={movement.id} className="app-movement">
              <MovementTile kind={movement.kind} />
              <div className="app-movement-body">
                <p className="app-movement-title">{movement.description}</p>
                <p className="app-movement-meta">
                  {movement.payerLabel} · {movement.dateLabel}
                </p>
                {movement.editable ? (
                  <button
                    type="button"
                    className="app-movement-edit"
                    onClick={() => {
                      setEditing(movement);
                      setSheetOpen(true);
                    }}
                  >
                    {labels.edit}
                  </button>
                ) : null}
              </div>
              <span className="app-movement-amount">{movement.amountLabel}</span>
            </li>
          ))}
        </ul>
      )}

      {sheetOpen ? (
        <ExpenseSheet
          key={editing?.id ?? "new"}
          groupId={groupId}
          movementId={editing?.id}
          currency={currency}
          locale={locale}
          currentMemberId={currentMemberId}
          members={members}
          categories={categories}
          initial={initial}
          labels={labels}
          createCategory={createCategory}
          onClose={close}
        />
      ) : null}
    </section>
  );
}

function ExpenseSheet({
  groupId,
  movementId,
  currency,
  locale,
  currentMemberId,
  members,
  categories,
  initial,
  labels,
  createCategory,
  onClose,
}: {
  groupId: string;
  movementId?: string;
  currency: string;
  locale: Locale;
  currentMemberId: string | null;
  members: readonly ExpenseMember[];
  categories: readonly ExpenseCategory[];
  initial: {
    description: string;
    amount: string;
    occurredOn: string;
    paidById: string | null;
    participantIds: readonly string[];
    split: ExpenseSplit;
    exactAmounts: Readonly<Record<string, string>>;
    categoryId: string | null;
  };
  labels: MovementSectionLabels;
  createCategory: (
    groupId: string,
    name: string,
  ) => Promise<
    | { status: "success"; category: ExpenseCategory }
    | { status: "error"; failure: "failed" | "exists" }
  >;
  onClose: () => void;
}) {
  const [state, formAction, pending] = useActionState(saveExpenseAction, INITIAL_STATE);

  useEffect(() => {
    if (state.status === "success") onClose();
  }, [state, onClose]);

  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={labels.close}
        onClick={onClose}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={movementId ? labels.editExpense : labels.addExpense}
        className="app-sheet-panel"
      >
        <span className="app-sheet-handle" aria-hidden="true" />
        <ExpenseFields
          action={formAction}
          groupId={groupId}
          movementId={movementId}
          currency={currency}
          locale={locale}
          members={members}
          categories={categories}
          initial={{
            description: initial.description,
            amount: initial.amount,
            occurredOn: initial.occurredOn,
            paidById: initial.paidById ?? currentMemberId,
            participantIds: initial.participantIds,
            split: initial.split,
            exactAmounts: initial.exactAmounts,
            categoryId: initial.categoryId,
          }}
          labels={labels}
          createCategory={createCategory}
          pending={pending}
          error={state.status === "error"}
          onCancel={onClose}
        />
      </div>
    </div>
  );
}
