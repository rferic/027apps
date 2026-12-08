"use client";

import { useActionState, useEffect, useReducer, useState, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import type { Locale } from "@027apps/i18n/types.js";
import {
  deleteMovementAction,
  saveExpenseAction,
  savePaymentAction,
  type ExpenseFormState,
  type MovementPage,
} from "@/app/app/owe-no/actions";
import { EmptyState } from "@/components/app/states";
import {
  movementListReducer,
  type MovementRow,
} from "@/lib/app/owe-no-movements";
import { DeleteMovement, type DeleteMovementLabels } from "./delete-movement";
import {
  ExpenseFields,
  type ExpenseCategory,
  type ExpenseFormLabels,
  type ExpenseMember,
  type ExpenseSplit,
} from "./expense-fields";
import { PaymentSheet, type PaymentLabels, type PaymentMember } from "./payment-sheet";

export type { MovementRow } from "@/lib/app/owe-no-movements";

export interface MovementSectionLabels extends ExpenseFormLabels {
  edit: string;
  noMovements: string;
  close: string;
  loadMore: string;
  /** Label of the movement search field. */
  search: string;
  /** Title of the payment sheet while editing a settlement. */
  payment: PaymentLabels;
  deletion: DeleteMovementLabels;
}

const INITIAL_STATE: ExpenseFormState = { status: "idle" };

function MovementTile({ kind }: { kind: MovementRow["kind"] }) {
  return (
    <span className={`app-movement-tile app-movement-tile--${kind}`} aria-hidden="true">
      {kind === "expense" ? "↑" : "·"}
    </span>
  );
}

function MovementList({
  movements,
  labels,
  onEdit,
}: {
  movements: readonly MovementRow[];
  labels: MovementSectionLabels;
  onEdit: (movement: MovementRow) => void;
}) {
  if (movements.length === 0) return <EmptyState message={labels.noMovements} />;
  return (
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
                onClick={() => onEdit(movement)}
              >
                {labels.edit}
              </button>
            ) : null}
          </div>
          <span className="app-movement-amount">{movement.amountLabel}</span>
        </li>
      ))}
    </ul>
  );
}

/** New expense values; an existing movement prefills every field. */
function expenseInitial(
  editing: MovementRow | null,
  members: readonly ExpenseMember[],
  currentMemberId: string | null,
  defaultDate: string,
) {
  if (!editing) {
    return {
      description: "",
      amount: "",
      occurredOn: defaultDate,
      paidById: currentMemberId,
      participantIds: members.map((member) => member.id),
      split: "equal" as const,
      exactAmounts: {},
      categoryId: null,
    };
  }
  return {
    description: editing.description,
    amount: editing.amountInput,
    occurredOn: editing.occurredOn,
    paidById: editing.paidById,
    participantIds: editing.participantIds,
    split: editing.split,
    exactAmounts: editing.exactAmounts,
    categoryId: editing.categoryId,
  };
}

function MovementSheet({
  open,
  editing,
  groupId,
  currency,
  locale,
  currentMemberId,
  members,
  paymentMembers,
  categories,
  defaultDate,
  labels,
  createCategory,
  onClose,
  onMutated,
}: {
  open: boolean;
  editing: MovementRow | null;
  groupId: string;
  currency: string;
  locale: Locale;
  currentMemberId: string | null;
  members: readonly ExpenseMember[];
  paymentMembers: readonly PaymentMember[];
  categories: readonly ExpenseCategory[];
  defaultDate: string;
  labels: MovementSectionLabels;
  createCategory: (
    groupId: string,
    name: string,
  ) => Promise<
    | { status: "success"; category: ExpenseCategory }
    | { status: "error"; failure: "failed" | "exists" }
  >;
  onClose: () => void;
  onMutated: () => void;
}) {
  if (!open) return null;
  if (editing?.kind === "settlement") {
    return (
      <PaymentSheet
        key={editing.id}
        groupId={groupId}
        movementId={editing.id}
        members={paymentMembers}
        currency={currency}
        initial={{
          from: editing.paidById,
          to: editing.participantIds[0] ?? null,
          amount: editing.amountInput,
          occurredOn: editing.occurredOn,
          description: editing.description,
        }}
        labels={labels.payment}
        action={savePaymentAction}
        onClose={onClose}
        onSaved={onMutated}
        deleteControl={
          <DeleteMovement
            groupId={groupId}
            movementId={editing.id}
            labels={labels.deletion}
            action={deleteMovementAction}
            onClose={onClose}
            onDeleted={onMutated}
          />
        }
      />
    );
  }
  return (
    <ExpenseSheet
      key={editing?.id ?? "new"}
      groupId={groupId}
      movementId={editing?.id}
      currency={currency}
      locale={locale}
      currentMemberId={currentMemberId}
      members={members}
      categories={categories}
      initial={expenseInitial(editing, members, currentMemberId, defaultDate)}
      labels={labels}
      createCategory={createCategory}
      deleteControl={
        editing ? (
          <DeleteMovement
            groupId={groupId}
            movementId={editing.id}
            labels={labels.deletion}
            action={deleteMovementAction}
            onClose={onClose}
            onDeleted={onMutated}
          />
        ) : undefined
      }
      onClose={onClose}
      onSaved={onMutated}
    />
  );
}

/**
 * Activity: the add button, the movements and the sheet that creates or edits
 * one. It is a client component only because opening, closing, paging and
 * editing are local state; no data is fetched here, and every mutation goes
 * through a server action.
 */
export function MovementSection({
  groupId,
  currency,
  locale,
  currentMemberId,
  members,
  paymentMembers,
  categories,
  movements,
  hasMore,
  monthTotal = null,
  openOnLoad = false,
  defaultDate,
  labels,
  createCategory,
  loadMore,
}: {
  groupId: string;
  currency: string;
  locale: Locale;
  currentMemberId: string | null;
  members: readonly ExpenseMember[];
  paymentMembers: readonly PaymentMember[];
  categories: readonly ExpenseCategory[];
  movements: readonly MovementRow[];
  hasMore: boolean;
  /** "This month: …" already formatted by the server; null hides it. */
  monthTotal?: string | null;
  /** The «Add expense» action from Inicio: the form is open on arrival. */
  openOnLoad?: boolean;
  defaultDate: string;
  labels: MovementSectionLabels;
  createCategory: (
    groupId: string,
    name: string,
  ) => Promise<
    | { status: "success"; category: ExpenseCategory }
    | { status: "error"; failure: "failed" | "exists" }
  >;
  loadMore: (groupId: string, offset: number) => Promise<MovementPage>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [editing, setEditing] = useState<MovementRow | null>(null);
  const [sheetOpen, setSheetOpen] = useState(openOnLoad);
  const [query, setQuery] = useState("");
  // The server's first slice is the source of truth; only the pages loaded on
  // top are local. Any successful write drops them (the server refresh repaints
  // the first slice), so an edit never prefills stale values and a deleted row
  // cannot stay on screen.
  const [list, dispatch] = useReducer(movementListReducer, { extra: [], more: hasMore });
  const [loadingMore, setLoadingMore] = useState(false);

  const baseIds = new Set(movements.map((movement) => movement.id));
  const visible = [...movements, ...list.extra.filter((movement) => !baseIds.has(movement.id))];
  // The app filters the loaded rows by description, without asking the server.
  const wanted = query.trim().toLowerCase();
  const shown =
    wanted === ""
      ? visible
      : visible.filter((movement) => movement.description.toLowerCase().includes(wanted));

  const close = () => {
    setSheetOpen(false);
    setEditing(null);
    // The form was opened by the URL: closing it leaves the clean activity,
    // instead of a refresh reopening what the caller just dismissed.
    if (openOnLoad) router.replace(pathname, { scroll: false });
  };

  const open = (movement: MovementRow | null) => {
    setEditing(movement);
    setSheetOpen(true);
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

  async function onLoadMore(): Promise<void> {
    if (loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await loadMore(groupId, visible.length);
      dispatch({
        type: "append",
        rows: next.rows.filter((row) => !baseIds.has(row.id)),
        hasMore: next.hasMore,
      });
    } finally {
      setLoadingMore(false);
    }
  }

  /** A write landed: the extra pages are stale, so drop them. */
  function onMutated(): void {
    dispatch({ type: "mutated", hasMore });
  }

  return (
    <section className="app-owe-pane">
      <button type="button" className="app-owe-add" onClick={() => open(null)}>
        {labels.addExpense}
      </button>

      {movements.length > 0 ? (
        <>
          {monthTotal ? <p className="app-owe-month">{monthTotal}</p> : null}
          <label className="app-field app-owe-search">
            <span className="app-field-label">{labels.search}</span>
            <input
              type="search"
              className="app-input"
              value={query}
              autoComplete="off"
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
        </>
      ) : null}

      <MovementList movements={shown} labels={labels} onEdit={open} />

      {list.more && wanted === "" ? (
        <button
          type="button"
          className="app-btn app-btn--ghost app-movements-more"
          onClick={onLoadMore}
          disabled={loadingMore}
        >
          {labels.loadMore}
        </button>
      ) : null}

      <MovementSheet
        open={sheetOpen}
        editing={editing}
        groupId={groupId}
        currency={currency}
        locale={locale}
        currentMemberId={currentMemberId}
        members={members}
        paymentMembers={paymentMembers}
        categories={categories}
        defaultDate={defaultDate}
        labels={labels}
        createCategory={createCategory}
        onClose={close}
        onMutated={onMutated}
      />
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
  deleteControl,
  onClose,
  onSaved,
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
  deleteControl?: ReactNode;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [state, formAction, pending] = useActionState(saveExpenseAction, INITIAL_STATE);

  useEffect(() => {
    if (state.status !== "success") return;
    onSaved();
    onClose();
  }, [state, onSaved, onClose]);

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
          failure={state.status === "error" ? (state.failure ?? "failed") : undefined}
          onCancel={onClose}
        />
        {deleteControl}
      </div>
    </div>
  );
}
