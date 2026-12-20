"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import type { AccountView, BankAccountKind, BankAccountView } from "@027apps/finances/accounts.js";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, inputClass } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import { failureLabel } from "@/lib/finances-errors";
import { capitalizeName } from "@/lib/name-case";
import {
  freshIdempotencyKey,
  requestAddBankAccount,
  requestCreateAccount,
  type FinancesFailure,
} from "@/lib/finances-client";

type Translate = (text: string, params?: Record<string, string | number>) => string;

function useModalDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return ref;
}

function DialogFailure({
  failure,
  messages,
}: {
  failure: FinancesFailure;
  messages: TranslationMap;
}) {
  return (
    <div
      role="alert"
      data-testid="finances-failure"
      className="flex flex-col gap-1 rounded-control border border-destructive bg-destructive/10 px-3 py-2 text-xs text-destructive"
    >
      <span className="font-semibold">{failureLabel(failure, messages)}</span>
      <span className="text-[11px] text-muted-foreground">
        {failure.reason ?? failure.code}
        {failure.requestId ? ` · ${failure.requestId}` : ""}
      </span>
    </div>
  );
}

export interface CreateAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currencies: string[];
  defaultCurrency: string;
  messages: TranslationMap;
  onCreated: (account: AccountView) => void;
}

function CreateAccountDialogContent({
  onOpenChange,
  currencies,
  defaultCurrency,
  messages,
  onCreated,
}: Omit<CreateAccountDialogProps, "open">) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const ref = useModalDialog();
  const [name, setName] = useState("");
  const [currency, setCurrency] = useState(
    defaultCurrency || currencies[0] || "EUR",
  );
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const options = currencies.length > 0 ? currencies : [currency];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    const normalizedName = capitalizeName(name);
    setName(normalizedName);
    const result = await requestCreateAccount(
      { name: normalizedName, base_currency: currency },
      freshIdempotencyKey(),
    );
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    onCreated(result.value);
    onOpenChange(false);
  }

  return (
    <Dialog
      ref={ref}
      labelledBy="finances-import-new-account-title"
      onClose={() => onOpenChange(false)}
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <h2 id="finances-import-new-account-title" className="text-sm font-bold">
          {tr("New group")}
        </h2>
        <FormField id="finances-import-account-name" label={tr("Name")}>
          <input
            id="finances-import-account-name"
            data-testid="finances-import-account-name"
            className={inputClass}
            value={name}
            maxLength={80}
            required
            autoCapitalize="words"
            onBlur={(event) => setName(capitalizeName(event.target.value))}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
        <FormField id="finances-import-account-currency" label={tr("Currency")}>
          <Select
            id="finances-import-account-currency"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            {options.map((entry) => (
              <option key={entry} value={entry}>
                {entry}
              </option>
            ))}
          </Select>
        </FormField>
        {failure ? <DialogFailure failure={failure} messages={messages} /> : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            {tr("Cancel")}
          </Button>
          <Button type="submit" className="min-h-11" disabled={busy} aria-busy={busy}>
            {busy ? tr("Saving…") : tr("Create group")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function CreateAccountDialog({ open, ...rest }: CreateAccountDialogProps) {
  if (!open) return null;
  return <CreateAccountDialogContent {...rest} />;
}

export interface AddBankAccountDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountId: string;
  accountName: string;
  messages: TranslationMap;
  onCreated: (bankAccount: BankAccountView) => void;
}

function AddBankAccountDialogContent({
  onOpenChange,
  accountId,
  accountName,
  messages,
  onCreated,
}: Omit<AddBankAccountDialogProps, "open">) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const ref = useModalDialog();
  const [name, setName] = useState("");
  const [institution, setInstitution] = useState("");
  const [kind, setKind] = useState<BankAccountKind>("checking");
  const [ibanLast4, setIbanLast4] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setFailure(null);
    const normalizedName = capitalizeName(name);
    const normalizedInstitution = capitalizeName(institution);
    setName(normalizedName);
    setInstitution(normalizedInstitution);
    const payload = {
      name: normalizedName,
      kind,
      ...(normalizedInstitution !== "" ? { institution: normalizedInstitution } : {}),
      ...(ibanLast4.trim() !== "" ? { iban_last4: ibanLast4.trim() } : {}),
    };
    const result = await requestAddBankAccount(accountId, payload, freshIdempotencyKey());
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    onCreated(result.value);
    onOpenChange(false);
  }

  return (
    <Dialog
      ref={ref}
      labelledBy="finances-import-add-bank-title"
      onClose={() => onOpenChange(false)}
    >
      <form onSubmit={submit} className="flex flex-col gap-3">
        <h2 id="finances-import-add-bank-title" className="text-sm font-bold">
          {tr("Add bank account")}
          {accountName ? (
            <span className="ml-2 text-xs font-normal text-muted-foreground">{accountName}</span>
          ) : null}
        </h2>
        <FormField id="finances-import-bank-name" label={tr("Name")}>
          <input
            id="finances-import-bank-name"
            data-testid="finances-import-bank-name"
            className={inputClass}
            value={name}
            maxLength={80}
            required
            autoCapitalize="words"
            onBlur={(event) => setName(capitalizeName(event.target.value))}
            onChange={(event) => setName(event.target.value)}
          />
        </FormField>
        <FormField id="finances-import-bank-institution" label={tr("Institution")}>
          <input
            id="finances-import-bank-institution"
            className={inputClass}
            value={institution}
            maxLength={80}
            autoCapitalize="words"
            onBlur={(event) => setInstitution(capitalizeName(event.target.value))}
            onChange={(event) => setInstitution(event.target.value)}
          />
        </FormField>
        <FormField id="finances-import-bank-kind" label={tr("Type")}>
          <Select
            id="finances-import-bank-kind"
            value={kind}
            onChange={(event) => setKind(event.target.value as BankAccountKind)}
          >
            <option value="checking">{tr("Checking")}</option>
            <option value="savings">{tr("Savings")}</option>
            <option value="card">{tr("Card")}</option>
            <option value="cash">{tr("Cash")}</option>
          </Select>
        </FormField>
        <FormField id="finances-import-bank-last4" label={tr("IBAN last 4 digits")}>
          <input
            id="finances-import-bank-last4"
            className={inputClass}
            inputMode="numeric"
            value={ibanLast4}
            maxLength={4}
            onChange={(event) => setIbanLast4(event.target.value)}
          />
        </FormField>
        {failure ? <DialogFailure failure={failure} messages={messages} /> : null}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            onClick={() => onOpenChange(false)}
            disabled={busy}
          >
            {tr("Cancel")}
          </Button>
          <Button type="submit" className="min-h-11" disabled={busy} aria-busy={busy}>
            {busy ? tr("Saving…") : tr("Add bank account")}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

export function AddBankAccountDialog({ open, ...rest }: AddBankAccountDialogProps) {
  if (!open) return null;
  return <AddBankAccountDialogContent {...rest} />;
}
