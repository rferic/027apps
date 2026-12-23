"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { DialogActions } from "@/components/ui/action-dock";
import { FormAlert } from "@/components/ui/form";
import { revokeApiKey } from "@/lib/api-key-mutations";
import type { MutationFailure } from "@/lib/mutation-result";

interface RouterLike {
  push: (href: string) => void;
  refresh: () => void;
}

/** After a revoke: leave the current view when a target is given, then refresh. */
export async function completeRevoke(router: RouterLike, redirectTo?: string): Promise<void> {
  if (redirectTo) router.push(redirectTo);
  router.refresh();
}

/**
 * Revocation is immediate and irreversible, so the confirmation names the key
 * and its owner, states that every integration using it stops working, and
 * marks the caller's own key explicitly (revoking yourself is allowed as
 * self-service).
 */
export function ApiKeyRevokeButton({
  id,
  name,
  owner,
  isOwnKey,
  redirectTo,
  messages,
}: {
  id: string;
  name: string;
  /** Profile display name, or `null` for a service key owned by the instance. */
  owner: string | null;
  isOwnKey: boolean;
  /** Send the caller here after revoking; the detail page returns to the list. */
  redirectTo?: string;
  messages: TranslationMap;
}) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState<MutationFailure | null>(null);

  async function handleRevoke() {
    setRevoking(true);
    setError(null);
    const result = await revokeApiKey(id);
    setRevoking(false);
    if (!result.ok) {
      setError(result);
      return;
    }
    dialogRef.current?.close();
    await completeRevoke(router, redirectTo);
  }

  return (
    <>
      <Button
        variant="destructive"
        className="min-h-11"
        aria-label={t("Revoke the API key {name}", messages, { name })}
        onClick={() => {
          setError(null);
          dialogRef.current?.showModal();
        }}
      >
        {t("Revoke", messages)}
      </Button>

      <Dialog
        labelledBy={`api-key-revoke-title-${id}`}
        ref={dialogRef}
        onCancel={(event) => {
          if (revoking) event.preventDefault();
        }}
        onBackdropClick={revoking ? undefined : () => dialogRef.current?.close()}
      >
        <h2 id={`api-key-revoke-title-${id}`} className="text-sm font-semibold">
          {t("Revoke the API key {name}?", messages, { name })}
        </h2>
        <p className="mt-2 text-xs text-muted-foreground">
          {owner === null
            ? t("This is an instance key.", messages)
            : t("This key belongs to {owner}.", messages, { owner })}
        </p>
        {isOwnKey && (
          <p className="mt-2 flex items-center gap-2 text-xs">
            <Badge variant="destructive">{t("This is your key", messages)}</Badge>
            <span className="text-muted-foreground">
              {t("You are revoking your own key.", messages)}
            </span>
          </p>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          {t("Every integration that uses this key stops working immediately.", messages)}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          {t("This cannot be undone from this page.", messages)}
        </p>

        {error && (
          <FormAlert
            className="mt-3"
            message={t("We couldn't revoke the API key.", messages)}
            code={error.code}
            requestId={error.requestId}
            messages={messages}
          />
        )}

        <DialogActions className="mt-3">
          <Button
            variant="ghost"
            className="min-h-11"
            onClick={() => dialogRef.current?.close()}
            disabled={revoking}
          >
            {t("Cancel", messages)}
          </Button>
          <Button variant="danger" className="min-h-11" onClick={handleRevoke} disabled={revoking}>
            {revoking ? t("Revoking…", messages) : t("Revoke key", messages)}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
