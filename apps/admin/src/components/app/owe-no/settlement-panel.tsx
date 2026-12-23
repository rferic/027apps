"use client";

import { useRef, useState } from "react";
import {
  savePaymentAction,
  settleAllAction,
  settleTransferAction,
} from "@/app/app/owe-no/actions";
import { EmptyState } from "@/components/app/states";
import {
  PaymentSheet,
  type PaymentInitial,
  type PaymentLabels,
  type PaymentMember,
} from "./payment-sheet";
import { ActionRow, DialogActions } from "@/components/ui/action-dock";

export interface SettlementTransferView {
  from: string;
  to: string;
  fromName: string;
  toName: string;
  amountMinor: number;
  amountLabel: string;
}

export interface SettlementLabels {
  title: string;
  simplified: string;
  allSettled: string;
  registerPayment: string;
  settleAll: string;
  /** Already composed: "N payments will be recorded for a total of X." */
  settleAllBody: string;
  settle: string;
  /** Description stored on every settlement this panel writes. */
  description: string;
  failed: string;
  /** The plan changed between painting it and confirming it. */
  planChanged: string;
  payment: PaymentLabels;
}

function SettlementRow({
  transfer,
  currentMemberId,
  busy,
  settleLabel,
  onSettle,
}: {
  transfer: SettlementTransferView;
  currentMemberId: string | null;
  busy: boolean;
  settleLabel: string;
  onSettle: (transfer: SettlementTransferView) => void;
}) {
  const mine = transfer.from === currentMemberId;
  return (
    <li className="app-settlement-row">
      <span className="app-settlement-names">
        {transfer.fromName} → {transfer.toName}
      </span>
      <span className="app-member-balance">{transfer.amountLabel}</span>
      {mine ? (
        <button
          type="button"
          className="app-btn app-btn--ghost"
          onClick={() => onSettle(transfer)}
          disabled={busy}
        >
          {settleLabel}
        </button>
      ) : null}
    </li>
  );
}

function SettleAllConfirm({
  body,
  cancelLabel,
  confirmLabel,
  busy,
  onCancel,
  onConfirm,
}: {
  body: string;
  cancelLabel: string;
  confirmLabel: string;
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="app-settle-confirm">
      <p className="app-member-note">{body}</p>
      <DialogActions>
        <button type="button" className="app-btn app-btn--text" onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className="app-btn app-btn--primary"
          onClick={onConfirm}
          disabled={busy}
        >
          {confirmLabel}
        </button>
      </DialogActions>
    </div>
  );
}

function canSettleAll(
  isCreator: boolean,
  transfers: readonly SettlementTransferView[],
): boolean {
  return isCreator && transfers.length > 0;
}

/** A new manual payment opens with the viewer paying the first other member. */
function paymentStart(
  members: readonly PaymentMember[],
  currentMemberId: string | null,
  today: string,
  description: string,
): PaymentInitial {
  const receiver = members.find((member) => member.id !== currentMemberId)?.id ?? null;
  return { from: currentMemberId, to: receiver, amount: "", occurredOn: today, description };
}

function SettlementBody({
  transfers,
  exact,
  currentMemberId,
  busy,
  labels,
  onSettle,
}: {
  transfers: readonly SettlementTransferView[];
  exact: boolean;
  currentMemberId: string | null;
  busy: boolean;
  labels: SettlementLabels;
  onSettle: (transfer: SettlementTransferView) => void;
}) {
  const showPlan = transfers.length > 0;
  return (
    <>
      <h2 className="app-settings-heading">{labels.title}</h2>
      {showPlan && !exact ? <p className="app-member-note">{labels.simplified}</p> : null}
      {showPlan ? (
        <ul role="list" className="app-balances app-settlement-list">
          {transfers.map((transfer) => (
            <SettlementRow
              key={`${transfer.from}-${transfer.to}`}
              transfer={transfer}
              currentMemberId={currentMemberId}
              busy={busy}
              settleLabel={labels.settle}
              onSettle={onSettle}
            />
          ))}
        </ul>
      ) : (
        <EmptyState message={labels.allSettled} />
      )}
    </>
  );
}

/**
 * The settlement tab's actions: the plan (who pays whom and how much), a manual
 * payment, a per-transfer "settle" for the viewer's own debt, and — for the
 * creator — "settle every balance", which writes the whole plan at once. Same
 * operations as the app's balances tab.
 */
export function SettlementPanel({
  groupId,
  transfers,
  exact,
  currentMemberId,
  isCreator,
  members,
  currency,
  today,
  labels,
}: {
  groupId: string;
  transfers: readonly SettlementTransferView[];
  exact: boolean;
  currentMemberId: string | null;
  isCreator: boolean;
  members: readonly PaymentMember[];
  currency: string;
  today: string;
  labels: SettlementLabels;
}) {
  const [paymentOpen, setPaymentOpen] = useState(false);
  const [confirmAll, setConfirmAll] = useState(false);
  // Generated when the confirmation opens and kept while it stays open: a retry
  // after a failed reply is the same intent, so it carries the same key.
  const [settleKey, setSettleKey] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<"failed" | "plan_changed" | null>(null);
  // One key per transfer and amount: clicking again after a failed reply is a
  // retry of the same payment, not a new one.
  const transferKeys = useRef(new Map<string, string>());
  function keyFor(transfer: SettlementTransferView): string {
    const id = `${transfer.from}-${transfer.to}-${transfer.amountMinor}`;
    const existing = transferKeys.current.get(id);
    if (existing) return existing;
    const created = crypto.randomUUID();
    transferKeys.current.set(id, created);
    return created;
  }

  async function settleOne(transfer: SettlementTransferView): Promise<void> {
    setFailed(null);
    setBusy(transfer.from + transfer.to);
    try {
      const state = await settleTransferAction({
        group: groupId,
        from: transfer.from,
        to: transfer.to,
        amountMinor: transfer.amountMinor,
        description: labels.description,
        occurredOn: today,
        idempotencyKey: keyFor(transfer),
      });
      if (state.status === "error") setFailed("failed");
    } finally {
      setBusy(null);
    }
  }

  async function settleEverything(): Promise<void> {
    setFailed(null);
    setBusy("all");
    try {
      const state = await settleAllAction({
        group: groupId,
        // The plan the confirmation text describes: the server compares it with
        // the one it recomputes and refuses to write a different one.
        transfers: transfers.map((transfer) => ({
          from: transfer.from,
          to: transfer.to,
          amount_minor: transfer.amountMinor,
        })),
        description: labels.description,
        occurredOn: today,
        idempotencyKey: settleKey ?? crypto.randomUUID(),
      });
      if (state.status === "error") {
        setFailed(state.failure === "plan_changed" ? "plan_changed" : "failed");
        if (state.failure === "plan_changed") setConfirmAll(false);
      } else {
        setConfirmAll(false);
      }
    } finally {
      setBusy(null);
    }
  }

  function openSettleAll(): void {
    setFailed(null);
    setSettleKey(crypto.randomUUID());
    setConfirmAll(true);
  }

  return (
    <section className="app-settlement">
      <ActionRow className="app-settlement-actions">
        <button
          type="button"
          className="app-btn app-btn--ghost"
          onClick={() => setPaymentOpen(true)}
        >
          {labels.registerPayment}
        </button>
        {canSettleAll(isCreator, transfers) ? (
          <button
            type="button"
            className="app-btn app-btn--primary"
            onClick={openSettleAll}
            disabled={busy !== null}
          >
            {labels.settleAll}
          </button>
        ) : null}
      </ActionRow>

      <SettlementBody
        transfers={transfers}
        exact={exact}
        currentMemberId={currentMemberId}
        busy={busy !== null}
        labels={labels}
        onSettle={settleOne}
      />

      {failed ? (
        <p role="alert" className="app-form-error">
          {failed === "plan_changed" ? labels.planChanged : labels.failed}
        </p>
      ) : null}

      {confirmAll ? (
        <SettleAllConfirm
          body={labels.settleAllBody}
          cancelLabel={labels.payment.cancel}
          confirmLabel={labels.settle}
          busy={busy !== null}
          onCancel={() => setConfirmAll(false)}
          onConfirm={settleEverything}
        />
      ) : null}

      {paymentOpen ? (
        <PaymentSheet
          groupId={groupId}
          members={members}
          currency={currency}
          initial={paymentStart(members, currentMemberId, today, labels.description)}
          labels={labels.payment}
          action={savePaymentAction}
          onClose={() => setPaymentOpen(false)}
        />
      ) : null}
    </section>
  );
}
