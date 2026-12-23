"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ActionRow, DialogActions } from "@/components/ui/action-dock";
import { FormField } from "@/components/ui/form";
import { approveInvitationRequest, rejectInvitationRequest } from "@/lib/invitation-request-mutations";

/** Maps a mutation failure to a readable message; the resolved case is explicit. */
export function requestActionFailureMessage(
  code: string | undefined,
  messages: TranslationMap,
): string {
  switch (code) {
    case "request_resolved":
      return t("This request was already resolved.", messages);
    case "rate_limited":
      return t("Wait a moment before trying again.", messages);
    case "not_found":
      return t("This request no longer exists.", messages);
    default:
      return t("We couldn't update the request.", messages);
  }
}

/**
 * The approve/reject controls of one pending request (mockup "Solicitudes").
 * Approve opens a dialog whose seat amount defaults to the requested one;
 * reject asks for an optional reason. After either mutation the page refreshes
 * so the row leaves the pending list. A second click on an already-resolved
 * request surfaces `request_resolved` instead of granting twice.
 */
export function InvitationRequestActions({
  id,
  amount,
  messages,
  layout,
}: {
  id: string;
  amount: number;
  messages: TranslationMap;
  /**
   * The same request is rendered twice (a table for wide screens, cards for
   * phones) and only one is visible, but both are in the DOM: the ids have to
   * be unique per layout or every label points at two inputs.
   */
  layout: "table" | "cards";
}) {
  const router = useRouter();
  const approveRef = useRef<HTMLDialogElement>(null);
  const rejectRef = useRef<HTMLDialogElement>(null);
  // The raw text, not a number: coercing on every keystroke turned a cleared
  // field back into "0", so typing 1 gave "01" (and 0 seats). Same rule as the
  // invitation levels editor and the API-key expiry field.
  const [approveAmount, setApproveAmount] = useState(String(amount));
  const seats = Number(approveAmount);
  const seatsValid = /^\d{1,3}$/.test(approveAmount) && seats >= 1 && seats <= 100;
  const [rejectReason, setRejectReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function approve() {
    if (!seatsValid) return;
    setBusy(true);
    setError(null);
    const result = await approveInvitationRequest(id, seats);
    setBusy(false);
    if (!result.ok) {
      setError(requestActionFailureMessage(result.code, messages));
      return;
    }
    approveRef.current?.close();
    router.refresh();
  }

  async function reject() {
    setBusy(true);
    setError(null);
    const result = await rejectInvitationRequest(id, rejectReason.trim() || undefined);
    setBusy(false);
    if (!result.ok) {
      setError(requestActionFailureMessage(result.code, messages));
      return;
    }
    rejectRef.current?.close();
    router.refresh();
  }

  return (
    <>
      <ActionRow>
        <Button
          variant="secondary"
          className="min-h-11"
          onClick={() => {
            setError(null);
            rejectRef.current?.showModal();
          }}
        >
          {t("Reject", messages)}
        </Button>
        <Button
          variant="primary"
          className="min-h-11"
          onClick={() => {
            setError(null);
            approveRef.current?.showModal();
          }}
        >
          {t("Approve", messages)}
        </Button>
      </ActionRow>

      <Dialog
        labelledBy={`approve-title-${layout}-${id}`}
        ref={approveRef}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onBackdropClick={busy ? undefined : () => approveRef.current?.close()}
      >
        <h2 id={`approve-title-${layout}-${id}`} className="text-sm font-semibold">
          {t("Approve request", messages)}
        </h2>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("Seats are added permanently and can be revoked. The level does not change.", messages)}
        </p>
        <div className="mt-3">
          <FormField id={`approve-amount-${layout}-${id}`} label={t("Seats", messages)}>
            <input
              id={`approve-amount-${layout}-${id}`}
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={3}
              value={approveAmount}
              disabled={busy}
              onChange={(event) => {
                const raw = event.target.value;
                if (!/^\d{0,3}$/.test(raw)) return;
                setApproveAmount(raw);
              }}
              onBlur={() => {
                // "01" is the same grant as "1": normalize once the field loses
                // focus, but keep an empty draft empty so it never snaps to 0.
                if (seatsValid) setApproveAmount(String(seats));
              }}
              className="min-h-11 rounded-control border border-border bg-background px-2.5 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm"
            />
          </FormField>
        </div>

        {error && (
          <p role="alert" className="mt-2 text-xs font-semibold text-destructive">
            {error}
          </p>
        )}

        <DialogActions className="mt-3">
          <Button
            variant="ghost"
            className="min-h-11"
            disabled={busy}
            onClick={() => approveRef.current?.close()}
          >
            {t("Cancel", messages)}
          </Button>
          <Button
            variant="primary"
            className="min-h-11"
            disabled={busy || !seatsValid}
            onClick={() => void approve()}
          >
            {seatsValid
              ? t("Approve {amount} seat(s)", messages, { amount: seats })
              : t("Approve", messages)}
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog
        labelledBy={`reject-title-${layout}-${id}`}
        ref={rejectRef}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
        onBackdropClick={busy ? undefined : () => rejectRef.current?.close()}
      >
        <h2 id={`reject-title-${layout}-${id}`} className="text-sm font-semibold">
          {t("Reject request", messages)}
        </h2>
        <p className="mt-2 text-xs text-muted-foreground">
          {t("The requester sees the reason and can ask again later.", messages)}
        </p>
        <div className="mt-3">
          <FormField id={`reject-reason-${layout}-${id}`} label={t("Reason (optional)", messages)}>
            <input
              id={`reject-reason-${layout}-${id}`}
              type="text"
              value={rejectReason}
              disabled={busy}
              maxLength={280}
              onChange={(event) => setRejectReason(event.target.value)}
              className="min-h-11 rounded-control border border-border bg-background px-2.5 text-base text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm"
            />
          </FormField>
        </div>

        {error && (
          <p role="alert" className="mt-2 text-xs font-semibold text-destructive">
            {error}
          </p>
        )}

        <DialogActions className="mt-3">
          <Button
            variant="ghost"
            className="min-h-11"
            disabled={busy}
            onClick={() => rejectRef.current?.close()}
          >
            {t("Cancel", messages)}
          </Button>
          <Button
            variant="danger"
            className="min-h-11"
            disabled={busy}
            onClick={() => void reject()}
          >
            {t("Reject", messages)}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
