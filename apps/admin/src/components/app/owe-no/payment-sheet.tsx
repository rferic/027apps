"use client";

import { useActionState, useEffect, useState, type ReactNode } from "react";
import { parseAmountToMinor } from "@/lib/app/format";
import type { PaymentState } from "@/app/app/owe-no/actions";
import { DialogActions } from "@/components/ui/action-dock";

export interface PaymentMember {
  id: string;
  displayName: string;
}

export interface PaymentLabels {
  title: string;
  whoPays: string;
  whoReceives: string;
  amount: string;
  date: string;
  save: string;
  cancel: string;
  failed: string;
  /** The same key arrived with a different body: the save must be redone. */
  idempotencyConflict: string;
}

export interface PaymentInitial {
  /** Payer member id; the caller's own member row is the default. */
  from: string | null;
  /** Receiver member id; the first active member who is not paying. */
  to: string | null;
  amount: string;
  occurredOn: string;
  description: string;
}

const INITIAL_STATE: PaymentState = { status: "idle" };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function firstReceiver(members: readonly PaymentMember[], from: string | null): string | null {
  return members.find((member) => member.id !== from)?.id ?? null;
}

/** The payer and receiver the sheet opens with, from the movement or the members. */
function initialPeople(
  members: readonly PaymentMember[],
  initial: PaymentInitial,
): { from: string | null; to: string | null } {
  const from = initial.from ?? members[0]?.id ?? null;
  return { from, to: initial.to ?? firstReceiver(members, from) };
}

/** Both sides of a payment must be chosen, be different, and carry a real amount. */
function isPaymentValid(
  from: string | null,
  to: string | null,
  amount: string,
  date: string,
): boolean {
  return (
    from !== null &&
    to !== null &&
    from !== to &&
    parseAmountToMinor(amount) !== null &&
    DATE.test(date)
  );
}

function PeoplePicker({
  legend,
  name,
  members,
  selected,
  onPick,
}: {
  legend: string;
  name: string;
  members: readonly PaymentMember[];
  selected: string | null;
  onPick: (id: string) => void;
}) {
  return (
    <fieldset className="app-field app-fieldset">
      <legend className="app-field-label">{legend}</legend>
      <div className="app-split-options">
        {members.map((member) => (
          <label key={member.id} className="app-check">
            <input
              type="radio"
              name={name}
              checked={selected === member.id}
              onChange={() => onPick(member.id)}
            />
            <span>{member.displayName}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

/**
 * The app's manual-payment sheet: who pays, who receives, how much and when.
 * A settlement always pays one person in full, so there is no split control.
 */
export function PaymentSheet({
  groupId,
  movementId,
  members,
  currency,
  initial,
  labels,
  action,
  onClose,
  onSaved,
  deleteControl,
}: {
  groupId: string;
  movementId?: string;
  members: readonly PaymentMember[];
  currency: string;
  initial: PaymentInitial;
  labels: PaymentLabels;
  action: (state: PaymentState, formData: FormData) => Promise<PaymentState>;
  onClose: () => void;
  /** A successful write: the caller drops any locally loaded, now-stale page. */
  onSaved?: () => void;
  /** Delete confirmation, rendered outside the form so no form nests. */
  deleteControl?: ReactNode;
}) {
  const [state, formAction, pending] = useActionState(action, INITIAL_STATE);
  // One key per mounted sheet: a retry after a failed reply reuses it, so the
  // domain returns the original payment instead of recording a second one.
  const [idempotencyKey] = useState(() => crypto.randomUUID());
  const start = initialPeople(members, initial);
  const [from, setFrom] = useState<string | null>(start.from);
  const [to, setTo] = useState<string | null>(start.to);
  const [amount, setAmount] = useState(initial.amount);
  const [date, setDate] = useState(initial.occurredOn);

  useEffect(() => {
    if (state.status !== "success") return;
    onSaved?.();
    onClose();
  }, [state, onSaved, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  function pickPayer(id: string): void {
    setFrom(id);
    // Changing who pays cannot leave the receiver paying themselves.
    if (to === id) setTo(firstReceiver(members, id));
  }

  const valid = isPaymentValid(from, to, amount, date);

  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={labels.cancel}
        onClick={onClose}
      />
      <div role="dialog" aria-modal="true" aria-label={labels.title} className="app-sheet-panel">
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{labels.title}</h2>

        <form action={formAction} className="app-expense-form">
          <input type="hidden" name="group" value={groupId} />
          {movementId ? <input type="hidden" name="movement" value={movementId} /> : null}
          <input type="hidden" name="idempotency" value={idempotencyKey} />
          <input type="hidden" name="description" value={initial.description} />
          <input type="hidden" name="from" value={from ?? ""} />
          <input type="hidden" name="to" value={to ?? ""} />

          <PeoplePicker
            legend={labels.whoPays}
            name="payer"
            members={members}
            selected={from}
            onPick={pickPayer}
          />

          <PeoplePicker
            legend={labels.whoReceives}
            name="receiver"
            members={members}
            selected={to}
            onPick={setTo}
          />

          <label className="app-field">
            <span className="app-field-label">
              {labels.amount} ({currency})
            </span>
            <input
              name="amount"
              className="app-input"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
          </label>

          <label className="app-field">
            <span className="app-field-label">{labels.date}</span>
            <input
              name="date"
              className="app-input"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>

          {state.status === "error" ? (
            <p role="alert" className="app-form-error">
              {state.failure === "idempotency" ? labels.idempotencyConflict : labels.failed}
            </p>
          ) : null}

          <DialogActions>
            <button type="button" className="app-btn app-btn--text" onClick={onClose}>
              {labels.cancel}
            </button>
            <button type="submit" className="app-btn app-btn--primary" disabled={pending || !valid}>
              {labels.save}
            </button>
          </DialogActions>
        </form>

        {deleteControl}
      </div>
    </div>
  );
}
