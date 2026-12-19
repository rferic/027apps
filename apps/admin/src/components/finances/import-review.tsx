"use client";

import { FinancesClassificationChips } from "@/components/finances/classification-chips";
import { financesClassificationLabels } from "@/lib/app/finances-labels";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { AccountView, BankAccountView } from "@027apps/finances/accounts.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import { budgetAlertLine } from "@/lib/app/budgets";
import type { ConfidenceLevel } from "@027apps/finances/extraction/types.js";
import type {
  EnvelopeOption,
  ImportOptions,
} from "@027apps/finances/movements.js";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import {
  addImportAccount,
  addImportBankAccount,
  importDestination,
  resolveImportAccount,
  type CreatedAccountOption,
  type CreatedBankAccountOption,
} from "@/lib/app/finances-import";
import {
  AddBankAccountDialog,
  CreateAccountDialog,
} from "@/components/finances/import-creation-dialogs";
import { failureLabel } from "@/lib/finances-errors";
import {
  extractionProgressTitle,
  freshIdempotencyKey,
  requestConfirmImport,
  requestExtractStatement,
} from "@/lib/finances-client";
import type { ExtractionProgress, FinancesFailure } from "@/lib/finances-client";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Dialog } from "@/components/ui/dialog";
import {
  ClassificationFields,
  type ClassificationPatch,
} from "@/components/finances/classification-fields";
import {
  applyRowPatch,
  blockingConceptGroups,
  buildConfirmPayload,
  canConfirm,
  canContinue,
  canContinueToIndividual,
  confirmBlockers,
  confirmableConceptGroups,
  extractionOutcome,
  hasCompleteClassification,
  hasReviewBlockers,
  invalidIndividualRows,
  needsIndividualStep,
  reviewBlockers,
  reviewProgress,
  reviewReducer,
  reviewConceptGroups,
  reviewStepTotal,
  reviewSummary,
  type ConfirmResultView,
  type ReviewAction,
  type ReviewBlocker,
  type ReviewConceptGroup,
  type ReviewRowDraft,
  type ReviewRowPatch,
  type ReviewState,
} from "@/components/finances/review-state";
import { reviewWarningText } from "@/components/finances/review-warning";

type Translate = (text: string, params?: Record<string, string | number>) => string;

/** Vercel Functions cap the request body at 4.5 MB; statements are checked at 4 MB. */
export const MAX_STATEMENT_MB = 4;
export const MAX_STATEMENT_BYTES = MAX_STATEMENT_MB * 1024 * 1024;

/** Pre-upload size check: an oversized file fails before any request is made. */
export function statementFileFailure(file: Pick<File, "size"> | null): FinancesFailure | null {
  if (!file || file.size <= MAX_STATEMENT_BYTES) return null;
  return { code: "payload_too_large", reason: "file_too_large_over_4mb", requestId: null };
}

function confidenceVariant(level: ConfidenceLevel): BadgeVariant {
  if (level === "high") return "success";
  if (level === "medium") return "warning";
  return "destructive";
}

function confidenceLabel(level: ConfidenceLevel, tr: Translate): string {
  if (level === "high") return tr("High");
  if (level === "medium") return tr("Medium");
  return tr("Low");
}

/** Locks the page behind a modal dialog while it is open. */
function useBodyScrollLock(open: boolean) {
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);
}

/**
 * Full-screen blocking progress modal. Escape and backdrop clicks are
 * prevented so an in-flight extraction or confirmation cannot be dismissed.
 */
function BlockingProgressDialog({
  titleId,
  title,
  hint,
  hintTestId,
  testId,
}: {
  titleId: string;
  title: string;
  hint?: string;
  hintTestId?: string;
  testId: string;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useBodyScrollLock(true);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <Dialog
      ref={dialogRef}
      variant="fullscreen"
      labelledBy={titleId}
      onCancel={(event) => event.preventDefault()}
    >
      <div
        data-testid={testId}
        aria-busy="true"
        className="flex min-h-[100dvh] w-full flex-col items-center justify-center gap-3 px-6 py-10 text-center"
      >
        <span
          aria-hidden="true"
          className="h-10 w-10 animate-spin rounded-full border-2 border-muted border-t-accent motion-reduce:animate-none"
        />
        <h2 id={titleId} className="text-base font-bold">
          {title}
        </h2>
        {hint ? (
          <p
            role="status"
            data-testid={hintTestId}
            className="max-w-md text-xs text-muted-foreground"
          >
            {hint}
          </p>
        ) : null}
      </div>
    </Dialog>
  );
}

/**
 * Centered (large) or mobile-friendly edit modal shared by concept and
 * individual movement edits. Fields update a local draft; Save dispatches the
 * accumulated patch once and Cancel/Escape discard it without touching state.
 */
function ClassificationEditDialog({
  eyebrow,
  title,
  summary,
  titleId,
  testId,
  idPrefix,
  initial,
  catalogue,
  envelopes,
  messages,
  onSave,
  onCancel,
}: {
  eyebrow: string;
  title: string;
  summary: ReactNode;
  titleId: string;
  testId: string;
  idPrefix: string;
  initial: ReviewRowDraft;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  messages: TranslationMap;
  onSave: (patch: ReviewRowPatch) => void;
  onCancel: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const labels = financesClassificationLabels(tr);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<ReviewRowDraft>(() => ({ ...initial }));
  const [patch, setPatch] = useState<ReviewRowPatch>({});
  useBodyScrollLock(true);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    const firstField = dialog.querySelector<HTMLElement>("select, input, textarea");
    firstField?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  function change(next: ClassificationPatch) {
    const rowPatch = next as ReviewRowPatch;
    setPatch((current) => ({ ...current, ...rowPatch }));
    setDraft((current) => applyRowPatch(current, rowPatch));
  }
  return (
    <Dialog
      ref={dialogRef}
      variant="wide"
      labelledBy={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onCancel();
      }}
      onBackdropClick={onCancel}
    >
      <div data-testid={testId} className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
        <header className="flex min-w-0 flex-col gap-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">{eyebrow}</p>
          <h2 id={titleId} className="break-words text-base font-bold">
            {title}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            {summary}
          </div>
        </header>
        <FinancesClassificationChips
          value={draft}
          catalogue={catalogue}
          labels={labels}
          envelopes={envelopes}
          variant="panel"
          testIdPrefix="finances-edit-classification"
        />
        <ClassificationFields
          idPrefix={idPrefix}
          value={draft}
          catalogue={catalogue}
          envelopes={envelopes}
          messages={messages}
          onChange={change}
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            data-testid="finances-edit-cancel"
            onClick={onCancel}
          >
            {tr("Cancel")}
          </Button>
          <Button
            type="button"
            className="min-h-11"
            data-testid="finances-edit-save"
            onClick={() => onSave(patch)}
          >
            {tr("Save changes")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

export function FailureAlert({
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

function Field({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-xs font-semibold">
        {label}
      </label>
      {children}
    </div>
  );
}

export interface UploadStepProps {
  options: ImportOptions;
  messages: TranslationMap;
  accountId: string;
  bankAccountId: string;
  file: File | null;
  busy: boolean;
  extractProgress?: ExtractionProgress | null;
  failure: FinancesFailure | null;
  alreadyImportedAllCount?: number | null;
  onAccountChange: (accountId: string) => void;
  onBankChange: (bankAccountId: string) => void;
  onFileChange: (file: File | null) => void;
  onExtract: () => void;
  onCreateAccount?: () => void;
  onAddBank?: () => void;
}

const NEW_BANK_OPTION = "__new_bank__";

function AccountFields({
  options,
  accountId,
  bankAccountId,
  messages,
  canAddBank,
  onAccountChange,
  onBankChange,
  onAddBank,
}: {
  options: ImportOptions;
  accountId: string;
  bankAccountId: string;
  messages: TranslationMap;
  canAddBank: boolean;
  onAccountChange: (accountId: string) => void;
  onBankChange: (bankAccountId: string) => void;
  onAddBank: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  if (options.accounts.length === 0) {
    return (
      <p role="status" className="rounded-control border border-border bg-muted px-3 py-2 text-xs">
        {tr("There are no groups yet. Create a group and a bank account first.")}
      </p>
    );
  }
  const account = options.accounts.find((entry) => entry.id === accountId) ?? null;
  const banks = account?.bank_accounts ?? [];
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <Field id="finances-account" label={tr("Group")}>
        <Select
          id="finances-account"
          value={accountId}
          onChange={(event) => onAccountChange(event.target.value)}
        >
          {options.accounts.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="finances-bank" label={tr("Bank account")}>
        <Select
          id="finances-bank"
          value={bankAccountId}
          onChange={(event) => {
            if (event.target.value === NEW_BANK_OPTION) {
              onAddBank();
              return;
            }
            onBankChange(event.target.value);
          }}
        >
          {banks.length === 0 ? <option value="">{tr("No bank accounts")}</option> : null}
          {banks.map((bank) => (
            <option key={bank.id} value={bank.id}>
              {bank.name}
              {bank.iban_last4 ? ` · ${bank.iban_last4}` : ""}
            </option>
          ))}
          {canAddBank ? <option value={NEW_BANK_OPTION}>{tr("+ New bank account")}</option> : null}
        </Select>
      </Field>
    </div>
  );
}

function ImportDestination({
  accountName,
  bankName,
  messages,
}: {
  accountName: string;
  bankName: string;
  messages: TranslationMap;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  return (
    <section
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3 text-xs"
      data-testid="finances-import-destination"
      aria-label={tr("Import destination")}
    >
      <h2 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
        {tr("Import destination")}
      </h2>
      <dl className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-muted-foreground">{tr("Group")}</dt>
          <dd className="break-words font-semibold">{accountName}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-0.5">
          <dt className="text-muted-foreground">{tr("Bank account")}</dt>
          <dd className="break-words font-semibold">{bankName}</dd>
        </div>
      </dl>
    </section>
  );
}

function UploadActions({
  file,
  busy,
  ready,
  messages,
  onExtract,
}: {
  file: File | null;
  busy: boolean;
  ready: boolean;
  messages: TranslationMap;
  onExtract: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const label = busy ? tr("Analyzing statement…") : tr("Analyze statement");
  const showEmpty = !file && !busy;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          className="min-h-11"
          data-testid="finances-extract"
          disabled={!ready}
          aria-busy={busy}
          onClick={onExtract}
        >
          {label}
        </Button>
        {showEmpty ? (
          <span className="text-[11px] text-muted-foreground">
            {tr("No statement uploaded yet.")}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function NoAccountsStep({
  messages,
  onCreateAccount,
}: {
  messages: TranslationMap;
  onCreateAccount?: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  return (
    <section
      data-testid="finances-import-no-accounts"
      className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4"
    >
      <header className="flex flex-col gap-1">
        <h2 className="text-sm font-bold">{tr("Import a statement")}</h2>
      </header>
      <p role="status" className="rounded-control border border-border bg-muted px-3 py-2 text-xs">
        {tr("There are no groups yet. Create a group and a bank account first.")}
      </p>
      {onCreateAccount ? (
        <div>
          <Button
            type="button"
            className="min-h-11"
            data-testid="finances-import-create-account"
            onClick={onCreateAccount}
          >
            {tr("Create group")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}

function InlineAddBank({
  visible,
  messages,
  onAddBank,
}: {
  visible: boolean;
  messages: TranslationMap;
  onAddBank?: () => void;
}) {
  if (!visible || !onAddBank) return null;
  return (
    <div>
      <Button
        type="button"
        variant="secondary"
        className="min-h-11"
        data-testid="finances-import-add-bank"
        onClick={onAddBank}
      >
        {t("Add bank account", messages)}
      </Button>
    </div>
  );
}

function uploadAccountState(options: ImportOptions, accountId: string) {
  const account = options.accounts.find((entry) => entry.id === accountId) ?? null;
  const bankAccounts = account?.bank_accounts ?? [];
  const viewer = account?.role === "viewer";
  return {
    bankAccounts,
    viewer,
    canAddBank: account !== null && !viewer,
    hasNoBankAccounts: bankAccounts.length === 0,
  };
}

function uploadReady(input: {
  accountId: string;
  bankAccountId: string;
  file: File | null;
  busy: boolean;
  viewer: boolean;
}): boolean {
  return (
    input.accountId !== "" &&
    input.bankAccountId !== "" &&
    input.file !== null &&
    !input.busy &&
    !input.viewer
  );
}

/** Step 1: choose the account and bank account, pick a statement and extract. */
export function UploadStep({
  options,
  messages,
  accountId,
  bankAccountId,
  file,
  busy,
  extractProgress = null,
  failure,
  alreadyImportedAllCount = null,
  onCreateAccount,
  onAddBank,
  onAccountChange,
  onBankChange,
  onFileChange,
  onExtract,
}: UploadStepProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  if (options.accounts.length === 0) {
    return <NoAccountsStep messages={messages} onCreateAccount={onCreateAccount} />;
  }
  const state = uploadAccountState(options, accountId);
  const ready = uploadReady({ accountId, bankAccountId, file, busy, viewer: state.viewer });
  return (
    <>
      <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
      <header className="flex flex-col gap-1">
        <h2 className="text-sm font-bold">{tr("Import a statement")}</h2>
        <p className="text-xs text-muted-foreground">
          {tr("PDF, CSV or XLSX · maximum 4 MB per statement")}
        </p>
      </header>
      <AccountFields
        options={options}
        accountId={accountId}
        bankAccountId={bankAccountId}
        messages={messages}
        canAddBank={state.canAddBank}
        onAccountChange={onAccountChange}
        onBankChange={onBankChange}
        onAddBank={() => onAddBank?.()}
      />
      <InlineAddBank
        visible={state.hasNoBankAccounts && state.canAddBank}
        messages={messages}
        onAddBank={onAddBank}
      />
      {state.viewer ? (
        <p role="status" className="rounded-control border border-border bg-muted px-3 py-2 text-xs">
          {tr("A viewer can read this group but cannot import statements.")}
        </p>
      ) : null}
      <Field id="finances-file" label={tr("Statement file")}>
        <input
          id="finances-file"
          type="file"
          accept=".pdf,.csv,.xlsx,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="min-h-11 rounded-control border border-border bg-background px-2.5 py-2 text-base text-foreground file:mr-3 file:rounded-control file:border file:border-border file:bg-muted file:px-2.5 file:py-1.5 file:text-xs file:font-semibold file:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent sm:text-sm"
          onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
        />
      </Field>
      {file ? (
        <p className="text-xs text-muted-foreground">{tr("Selected file: {name}", { name: file.name })}</p>
      ) : null}
      {alreadyImportedAllCount !== null ? (
        <p
          role="status"
          data-testid="finances-already-imported-all"
          className="rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-xs font-semibold text-foreground"
        >
          {tr("This statement was already imported: its {count} movements already exist.", {
            count: alreadyImportedAllCount,
          })}
        </p>
      ) : null}
      {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
      <UploadActions
        file={file}
        busy={busy}
        ready={ready}
        messages={messages}
        onExtract={onExtract}
      />
      </section>
      {busy ? (
        <BlockingProgressDialog
          titleId="finances-extract-progress-title"
          testId="finances-extract-progress"
          title={extractionProgressTitle(extractProgress, tr)}
          hint={tr("AI is reading the statement and classifying the movements. It may take a minute or two; you can lock your phone and it will keep running.")}
          hintTestId="finances-extract-hint"
        />
      ) : null}
    </>
  );
}

function MoneyCell({
  value,
  currency,
  locale,
}: {
  value: number | null;
  currency: string;
  locale: Locale;
}) {
  return (
    <span className="font-mono tabular-nums">
      {value === null ? "—" : formatMoney(value, currency, locale)}
    </span>
  );
}

function ChecksumChecks({
  state,
  messages,
  locale,
}: {
  state: ReviewState;
  messages: TranslationMap;
  locale: Locale;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const { checksum, currency } = state.source;
  const rows = checksum.checks.map((entry) => ({
    key: entry.key,
    label:
      entry.key === "balance"
        ? tr("Balance change")
        : entry.key === "total_in"
          ? tr("Money in")
          : tr("Money out"),
    declared: entry.declared,
    calculated: entry.calculated,
    difference: entry.difference,
  }));
  if (rows.length === 0) {
    return (
      <p className="text-xs text-muted-foreground">
        {tr("The statement gives no balances or totals.")}
      </p>
    );
  }
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-muted-foreground">
          <tr>
            <th scope="col" className="py-1 pr-3">{tr("Check")}</th>
            <th scope="col" className="py-1 pr-3">{tr("Statement says")}</th>
            <th scope="col" className="py-1 pr-3">{tr("The sum gives")}</th>
            <th scope="col" className="py-1">{tr("Difference")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((entry) => (
            <tr key={entry.key} className="border-t border-border">
              <td className="py-1 pr-3">{entry.label}</td>
              <td className="py-1 pr-3"><MoneyCell value={entry.declared} currency={currency} locale={locale} /></td>
              <td className="py-1 pr-3"><MoneyCell value={entry.calculated} currency={currency} locale={locale} /></td>
              <td className="py-1"><MoneyCell value={entry.difference} currency={currency} locale={locale} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChecksumPanel({
  state,
  messages,
  locale,
  onAcknowledge,
}: {
  state: ReviewState;
  messages: TranslationMap;
  locale: Locale;
  onAcknowledge: (value: boolean) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const { checksum, currency } = state.source;
  const needsAck = checksum.ack_required || checksum.status !== "ok";
  if (!needsAck) {
    return (
      <details
        data-testid="finances-checksum-ok"
        aria-label={tr("Statement check")}
        className="rounded-control border border-success/30 bg-success-subtle px-2.5 py-1.5 text-[11px] leading-[15px] text-success"
      >
        <summary className="cursor-pointer font-semibold">
          {tr("Statement check")}: {tr("Adds up")}
        </summary>
        <div className="mt-1.5">
          <ChecksumChecks state={state} messages={messages} locale={locale} />
        </div>
      </details>
    );
  }
  const mismatch = checksum.status === "mismatch";
  return (
    <section
      role="group"
      data-testid="finances-checksum-full"
      aria-label={tr("Statement check")}
      className={`flex flex-col gap-3 rounded-card border p-4 ${
        mismatch
          ? "border-destructive bg-destructive/10"
          : "border-border bg-muted"
      }`}
    >
      <div className="flex flex-col gap-1">
        <h3 className="text-sm font-bold text-foreground">
          {mismatch
            ? tr("Does not add up")
            : tr("Cannot be checked")}
        </h3>
        <p className="text-xs text-muted-foreground">
          {mismatch
            ? tr("The balances or totals declared by the bank differ from the extracted rows.")
            : tr("The bank gives no balances or totals to compare with the sum.")}
        </p>
      </div>
      <ChecksumChecks state={state} messages={messages} locale={locale} />
      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-3">
        <div className="flex flex-col rounded-control border border-border bg-surface p-2">
          <dt className="text-muted-foreground">{tr("The sum gives")}</dt>
          <dd><MoneyCell value={checksum.calculated.sum_minor} currency={currency} locale={locale} /></dd>
        </div>
        <div className="flex flex-col rounded-control border border-border bg-surface p-2">
          <dt className="text-muted-foreground">{tr("Money in")}</dt>
          <dd><MoneyCell value={checksum.calculated.in_minor} currency={currency} locale={locale} /></dd>
        </div>
        <div className="flex flex-col rounded-control border border-border bg-surface p-2">
          <dt className="text-muted-foreground">{tr("Money out")}</dt>
          <dd><MoneyCell value={checksum.calculated.out_minor} currency={currency} locale={locale} /></dd>
        </div>
      </dl>
      <label className="flex items-start gap-2 text-xs font-semibold">
        <input
          type="checkbox"
          data-testid="finances-acknowledge-checksum"
          className="mt-0.5 h-5 w-5"
          checked={state.acknowledged}
          onChange={(event) => onAcknowledge(event.target.checked)}
        />
        <span>
          {mismatch
            ? tr("I have reviewed the difference")
            : tr("The bank does not allow verification")}
        </span>
      </label>
    </section>
  );
}

function BulkToolbar({
  state,
  messages,
  onAction,
}: {
  state: ReviewState;
  messages: TranslationMap;
  onAction: (action: ReviewAction) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const blockers = confirmBlockers(state);
  return (
    <div className="flex flex-wrap items-end gap-3 rounded-card border border-border bg-surface p-3 text-xs">
      <Field id="finances-filter-confidence" label={tr("Confidence")}>
        <Select
          id="finances-filter-confidence"
          value={state.filters.confidence}
          onChange={(event) =>
            onAction({
              type: "setFilter",
              filters: { confidence: event.target.value as ReviewState["filters"]["confidence"] },
            })
          }
        >
          <option value="all">{tr("All")}</option>
          <option value="high">{tr("High")}</option>
          <option value="medium">{tr("Medium")}</option>
          <option value="low">{tr("Low")}</option>
        </Select>
      </Field>
      <label className="flex min-h-11 items-center gap-2 font-semibold">
        <input
          type="checkbox"
          className="h-5 w-5"
          checked={state.filters.identicalOnly}
          onChange={(event) =>
            onAction({ type: "setFilter", filters: { identicalOnly: event.target.checked } })
          }
        />
        {tr("Only identical rows")}
      </label>
      <Button
        type="button"
        variant="secondary"
        className="min-h-11"
        onClick={() => onAction({ type: "acceptHighConfidence" })}
      >
        {tr("Accept all high confidence")}
      </Button>
      <Button
        type="button"
        variant="secondary"
        className="min-h-11"
        onClick={() => onAction({ type: "selectAll" })}
      >
        {tr("Select all")}
      </Button>
      <span className="text-muted-foreground">
        {tr("{selected} of {total} selected", {
          selected: blockers.selectedCount,
          total: state.rows.length,
        })}
      </span>
    </div>
  );
}

function IdenticalWarning({
  row,
  messages,
  onDropOne,
}: {
  row: ReviewRowDraft;
  messages: TranslationMap;
  onDropOne: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  if (!row.identical_in_batch) return null;
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-2 rounded-control border border-warning/40 bg-warning/10 px-2 py-1 text-[11px] text-foreground"
    >
      <span>{tr("Two identical movements in this extract, are they correct?")}</span>
      <Button
        type="button"
        variant="ghost"
        className="min-h-9 px-1"
        data-testid={`finances-drop-one-${row.row_id}`}
        onClick={onDropOne}
      >
        {tr("Drop one")}
      </Button>
    </div>
  );
}

function ConceptClassificationSummary({
  row,
  catalogue,
  envelopes,
  messages,
}: {
  row: ReviewRowDraft;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  messages: TranslationMap;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const labels = financesClassificationLabels(tr);
  return (
    <FinancesClassificationChips
      value={row}
      catalogue={catalogue}
      labels={labels}
      envelopes={envelopes}
      variant="panel"
      testIdPrefix={`finances-concept-${row.row_id}`}
      categoryIconTestId={`finances-concept-category-icon-${row.row_id}`}
    />
  );
}

function ConceptMovementList({
  group,
  currency,
  messages,
  locale,
  onAction,
}: {
  group: ReviewConceptGroup;
  currency: string;
  messages: TranslationMap;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  return (
    <ul role="list" className="flex flex-col gap-2">
      {group.rows.map((row) => (
        <li
          key={row.row_id}
          data-testid={`review-row-${row.row_id}`}
          className="flex flex-col gap-1 rounded-control border border-border bg-background px-2 py-2 text-xs"
        >
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex min-h-11 items-center gap-2 font-semibold">
              <input
                type="checkbox"
                aria-label={tr("Include {concept}", { concept: row.concept })}
                className="h-5 w-5"
                checked={row.selected}
                onChange={() => onAction({ type: "toggleSelected", rowId: row.row_id })}
              />
              <span>{formatCalendarDate(row.occurred_on, locale)}</span>
            </label>
            <span className="min-w-0 break-words font-semibold">{row.concept}</span>
            <span className="text-[11px] text-muted-foreground">
              {row.direction === "debit" ? tr("Out") : tr("In")}
            </span>
            <MoneyCell value={row.amount_minor} currency={currency} locale={locale} />
            <Badge
              variant={confidenceVariant(row.confidence)}
              data-testid={`finances-confidence-${row.row_id}`}
            >
              {confidenceLabel(row.confidence, tr)}
            </Badge>
            <Button
              type="button"
              variant="ghost"
              className="min-h-9 px-2"
              data-testid={`finances-drop-${row.row_id}`}
              onClick={() => onAction({ type: "dropRow", rowId: row.row_id })}
            >
              {tr("Drop")}
            </Button>
          </div>
          {row.model_estimate !== null ? (
            <span className="text-[11px] text-muted-foreground">
              {tr("Model estimate: {value}%", { value: Math.round(row.model_estimate * 100) })}
            </span>
          ) : null}
          <IdenticalWarning
            row={row}
            messages={messages}
            onDropOne={() => onAction({ type: "dropOneIdentical", rowId: row.row_id })}
          />
        </li>
      ))}
    </ul>
  );
}

/**
 * Movements of one concept in a modal on top of the review, matching the
 * edit dialog: Escape, backdrop and Close dismiss it without touching the
 * review or its scroll position.
 */
function ConceptMovementsDialog({
  group,
  currency,
  messages,
  locale,
  onAction,
  onClose,
}: {
  group: ReviewConceptGroup;
  currency: string;
  messages: TranslationMap;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
  onClose: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useBodyScrollLock(true);
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-testid="finances-movements-close"]')?.focus();
    return () => {
      if (dialog.open) dialog.close();
    };
  }, []);
  return (
    <Dialog
      ref={dialogRef}
      variant="wide"
      labelledBy="finances-concept-movements-title"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onBackdropClick={onClose}
    >
      <div data-testid="finances-concept-movements-dialog" className="flex min-w-0 flex-col gap-4 p-4 sm:p-5">
        <header className="flex min-w-0 flex-col gap-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-accent">
            {tr("Movements")}
          </p>
          <h2 id="finances-concept-movements-title" className="break-words text-base font-bold">
            {group.concept}
          </h2>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
            <span>{group.direction === "debit" ? tr("Out") : tr("In")}</span>
            <span>{tr("Movements")}: {group.count}</span>
            {group.selectedCount !== group.count ? (
              <span>
                {tr("{selected} of {total} selected", {
                  selected: group.selectedCount,
                  total: group.count,
                })}
              </span>
            ) : null}
            <span className="font-mono tabular-nums">
              {tr("Total")}: <MoneyCell value={group.totalMinor} currency={currency} locale={locale} />
            </span>
          </div>
        </header>
        <ConceptMovementList
          group={group}
          currency={currency}
          messages={messages}
          locale={locale}
          onAction={onAction}
        />
        <div className="flex items-center justify-end">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            data-testid="finances-movements-close"
            onClick={onClose}
          >
            {tr("Close")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}

// eslint-disable-next-line complexity
const ConceptCard = memo(function ConceptCard({
  group,
  mode,
  currency,
  catalogue,
  envelopes,
  accountEnvelopes,
  messages,
  locale,
  onAction,
}: {
  group: ReviewConceptGroup;
  mode: "blocking" | "confirm";
  currency: string;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  accountEnvelopes: EnvelopeOption[];
  messages: TranslationMap;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [editing, setEditing] = useState(false);
  const [movementsOpen, setMovementsOpen] = useState(false);
  const representative = group.representative;
  if (!representative) return null;
  const learnLabel = group.learnRule
    ? tr("Learn rule")
    : group.hasMatchedRule
      ? tr("Existing rule")
      : tr("Do not remember");
  return (
    <article
      role="group"
      aria-label={`${tr("Concept")}: ${group.concept}`}
      data-testid={`finances-concept-card-${group.key}`}
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-3 text-xs"
    >
      <header className="flex flex-col gap-1">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="min-w-0 break-words text-sm font-bold">{group.concept}</h3>
          <Badge variant={confidenceVariant(group.confidence)}>
            {confidenceLabel(group.confidence, tr)}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
          <span>{group.direction === "debit" ? tr("Out") : tr("In")}</span>
          <span>{tr("Movements")}: {group.count}</span>
          {group.selectedCount !== group.count ? (
            <span>
              {tr("{selected} of {total} selected", {
                selected: group.selectedCount,
                total: group.count,
              })}
            </span>
          ) : null}
          <span className="font-mono tabular-nums">
            {tr("Total")}: <MoneyCell value={group.totalMinor} currency={currency} locale={locale} />
          </span>
          <span>
            {tr("{high} high · {medium} medium · {low} low", {
              high: group.confidenceCounts.high,
              medium: group.confidenceCounts.medium,
              low: group.confidenceCounts.low,
            })}
          </span>
        </div>
      </header>
      <ConceptClassificationSummary
        row={representative}
        catalogue={catalogue}
        envelopes={envelopes}
        messages={messages}
      />
      {group.mixed ? (
        <div role="alert" data-testid={`finances-concept-mixed-${group.key}`} className="flex flex-col gap-2 rounded-control border border-destructive bg-destructive/10 px-3 py-2 text-destructive">
          <p className="font-semibold">
            {tr("Mixed proposals: apply one classification to all or resolve them individually.")}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={() =>
                onAction({
                  type: "applyConceptClassification",
                  conceptKey: group.key,
                  sourceRowId: representative.row_id,
                })
              }
            >
              {tr("Apply this classification to all")}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              data-testid={`finances-concept-individual-${group.key}`}
              onClick={() =>
                onAction({ type: "individualizeConcept", conceptKey: group.key })
              }
            >
              {tr("Resolve individually")}
            </Button>
          </div>
        </div>
      ) : null}
      {mode === "confirm" ? (
        <div className="flex flex-col gap-2">
          <label className="flex min-h-11 items-center gap-2 font-semibold">
            <input
              type="checkbox"
              className="h-5 w-5"
              checked={group.learnRule}
              aria-label={learnLabel}
              onChange={() =>
                onAction({ type: "toggleConceptLearnRule", conceptKey: group.key })
              }
            />
            <span>{learnLabel}</span>
          </label>
          <span className="text-[11px] text-muted-foreground">
            {group.learnRule
              ? tr("Will be learned")
              : group.hasMatchedRule
                ? tr("Existing rule")
                : tr("Movements reviewed individually do not learn a rule.")}
          </span>
          {!group.categoryVariable ? (
            <Button
              type="button"
              variant="ghost"
              className="min-h-10 self-start"
              onClick={() =>
                onAction({
                  type: "setConceptVariable",
                  conceptKey: group.key,
                  variable: true,
                })
              }
            >
              {tr("Mark as variable category")}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          className="min-h-10"
          data-testid={`finances-concept-edit-${group.key}`}
          onClick={() => setEditing(true)}
        >
          {tr("Edit")}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="min-h-10"
          data-testid={`finances-concept-movements-${group.key}`}
          aria-haspopup="dialog"
          onClick={() => setMovementsOpen(true)}
        >
          {tr("See movements")}
        </Button>
      </div>
      {editing ? (
        <ClassificationEditDialog
          eyebrow={tr("Edit")}
          title={group.concept}
          summary={
            <>
              <span>{group.direction === "debit" ? tr("Out") : tr("In")}</span>
              <span>{tr("Movements")}: {group.count}</span>
              {group.selectedCount !== group.count ? (
                <span>
                  {tr("{selected} of {total} selected", {
                    selected: group.selectedCount,
                    total: group.count,
                  })}
                </span>
              ) : null}
              <span className="font-mono tabular-nums">
                {tr("Total")}:{" "}
                <MoneyCell value={group.totalMinor} currency={currency} locale={locale} />
              </span>
            </>
          }
          titleId="finances-concept-edit-title"
          testId="finances-concept-edit-dialog"
          idPrefix={`review-concept-edit-${group.key.replace(/[^a-z0-9]+/gi, "-")}`}
          initial={representative}
          catalogue={catalogue}
          envelopes={accountEnvelopes}
          messages={messages}
          onSave={(patch) => {
            onAction({ type: "updateConcept", conceptKey: group.key, patch });
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : null}
      {movementsOpen ? (
        <ConceptMovementsDialog
          group={group}
          currency={currency}
          messages={messages}
          locale={locale}
          onAction={onAction}
          onClose={() => setMovementsOpen(false)}
        />
      ) : null}
    </article>
  );
});

function IndividualRowCard({
  row,
  state,
  catalogue,
  accountEnvelopes,
  messages,
  locale,
  onAction,
}: {
  row: ReviewRowDraft;
  state: ReviewState;
  catalogue: LocalizedCatalogue;
  accountEnvelopes: EnvelopeOption[];
  messages: TranslationMap;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const labels = financesClassificationLabels(tr);
  const [editing, setEditing] = useState(false);
  const missingCategory = row.category_key === null || row.category_key.trim() === "";
  const missingAttributes =
    !missingCategory &&
    (row.nature === null ||
      row.recurring === null ||
      row.cost_type === null ||
      row.beneficiary === null ||
      row.reimbursable === null);
  return (
    <article
      data-testid={`review-row-${row.row_id}`}
      className={`flex flex-col gap-2 rounded-card border p-3 text-xs ${
        missingCategory
          ? "border-destructive/50 bg-destructive/5"
          : missingAttributes
            ? "border-warning/50 bg-warning/5"
            : "border-border bg-surface"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex min-h-11 items-center gap-2 font-semibold">
          <input
            type="checkbox"
            aria-label={tr("Include {concept}", { concept: row.concept })}
            className="h-5 w-5"
            checked={row.selected}
            onChange={() => onAction({ type: "toggleSelected", rowId: row.row_id })}
          />
          <span>{formatCalendarDate(row.occurred_on, locale)}</span>
        </label>
        <span className="min-w-0 break-words text-sm font-bold">{row.concept}</span>
        <span className="text-[11px] text-muted-foreground">
          {row.direction === "debit" ? tr("Out") : tr("In")}
        </span>
        <MoneyCell value={row.amount_minor} currency={state.source.currency} locale={locale} />
        {missingCategory ? (
          <Badge variant="destructive" data-testid={`finances-row-missing-${row.row_id}`}>
            {tr("Missing category")}
          </Badge>
        ) : missingAttributes ? (
          <Badge variant="warning" data-testid={`finances-row-missing-${row.row_id}`}>
            {tr("Missing attributes")}
          </Badge>
        ) : null}
        <Badge
          variant={confidenceVariant(row.confidence)}
          data-testid={`finances-confidence-${row.row_id}`}
        >
          {confidenceLabel(row.confidence, tr)}
        </Badge>
        <Button
          type="button"
          variant="destructive"
          className="min-h-11"
          data-testid={`finances-drop-${row.row_id}`}
          onClick={() => onAction({ type: "dropRow", rowId: row.row_id })}
        >
          {tr("Drop")}
        </Button>
      </div>
      <FinancesClassificationChips
        value={row}
        catalogue={catalogue}
        labels={labels}
        envelopes={accountEnvelopes}
        variant="panel"
        testIdPrefix={`finances-row-${row.row_id}`}
      />
      {row.model_estimate !== null ? (
        <span className="text-[11px] text-muted-foreground">
          {tr("Model estimate: {value}%", { value: Math.round(row.model_estimate * 100) })}
        </span>
      ) : null}
      <IdenticalWarning
        row={row}
        messages={messages}
        onDropOne={() => onAction({ type: "dropOneIdentical", rowId: row.row_id })}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          className="min-h-10"
          data-testid={`finances-row-edit-${row.row_id}`}
          onClick={() => setEditing(true)}
        >
          {tr("Edit")}
        </Button>
      </div>
      {editing ? (
        <ClassificationEditDialog
          eyebrow={tr("Edit")}
          title={row.concept}
          summary={
            <>
              <span>{formatCalendarDate(row.occurred_on, locale)}</span>
              <span>{row.direction === "debit" ? tr("Out") : tr("In")}</span>
              <MoneyCell value={row.amount_minor} currency={state.source.currency} locale={locale} />
            </>
          }
          titleId="finances-movement-edit-title"
          testId="finances-movement-edit-dialog"
          idPrefix={`review-individual-edit-${row.row_id}`}
          initial={row}
          catalogue={catalogue}
          envelopes={accountEnvelopes}
          messages={messages}
          onSave={(patch) => {
            onAction({ type: "updateRow", rowId: row.row_id, patch });
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      ) : null}
    </article>
  );
}

function reviewStepLabel(step: 1 | 2 | 3, total: 2 | 3, tr: Translate): string {
  return step === 1
    ? total === 3
      ? tr("Step 1 of 3 · Blocking issues")
      : tr("Step 1 of 2 · Blocking issues")
    : step === 2
      ? total === 3
        ? tr("Step 2 of 3 · Confirmations")
        : tr("Step 2 of 2 · Confirmations")
      : tr("Step 3 of 3 · Individual movements");
}

function ReviewHeader({
  state,
  options,
  messages,
  locale,
  step,
  total,
  onReset,
}: {
  state: ReviewState;
  options: ImportOptions;
  messages: TranslationMap;
  locale: Locale;
  step: 1 | 2 | 3;
  total: 2 | 3;
  onReset: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const { accountName, bankName } = importDestination(
    options,
    state.source.account_id,
    state.source.bank_account_id,
  );
  const period = `${formatCalendarDate(state.source.period_start, locale)} – ${formatCalendarDate(state.source.period_end, locale)}`;
  const progress = reviewProgress(state);
  return (
    <header data-testid="finances-review-header" className="flex flex-col gap-1">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-base font-bold">{tr("Review statement")}</h2>
        <span
          data-testid="finances-review-step"
          className="inline-flex items-center rounded-full bg-accent/10 px-2 py-0.5 text-[10px] font-semibold text-accent"
        >
          {reviewStepLabel(step, total, tr)}
        </span>
        <button
          type="button"
          data-testid="finances-review-discard"
          disabled={state.status === "submitting"}
          onClick={onReset}
          className="ml-auto min-h-9 rounded-control px-2 text-[11px] font-semibold text-destructive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:opacity-50"
        >
          {tr("Discard review")}
        </button>
      </div>
      <p
        data-testid="finances-review-meta"
        className="break-words text-[11px] leading-[15px] text-muted-foreground"
      >
        {accountName} · {bankName} · {period}
      </p>
      <div
        data-testid="finances-review-progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        aria-label={`${tr("Review statement")} ${progress.percent}%`}
        className="mt-1 flex items-center gap-2"
      >
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-border" aria-hidden="true">
          <div className="h-full rounded-full bg-accent" style={{ width: `${progress.percent}%` }} />
        </div>
        <span
          data-testid="finances-review-progress-value"
          className="text-[11px] font-semibold tabular-nums text-muted-foreground"
        >
          {progress.percent}%
        </span>
      </div>
    </header>
  );
}

function blockerText(blocker: ReviewBlocker, tr: Translate): string {
  switch (blocker.kind) {
    case "noSelection":
      return tr("Select at least one row to import.");
    case "missingCategory":
      return tr("{count} selected rows have no category.", { count: blocker.count ?? 0 });
    case "missingAttributes":
      return tr("{count} selected rows are missing attributes.", { count: blocker.count ?? 0 });
    case "mixedProposal":
      return tr("Mixed proposals: apply one classification to all or resolve them individually.");
    case "checksumAck":
      return tr("Review the statement check before confirming.");
  }
}

function BlockersList({
  state,
  messages,
}: {
  state: ReviewState;
  messages: TranslationMap;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const blockers = reviewBlockers(state);
  const showBlockedNotice = state.stepNotice === "blocked" || state.step === 2;
  return (
    <div
      id="finances-review-blockers"
      data-testid="finances-review-blockers"
      aria-live="polite"
      className="flex flex-col gap-0.5 text-[11px] leading-[15px]"
    >
      {showBlockedNotice ? (
        <p role="alert" className="font-semibold text-destructive">
          {tr("Resolve the blocking issues before confirming.")}
        </p>
      ) : null}
      {blockers.length === 0 ? (
        <p role="status" className="text-muted-foreground">
          {tr("No blocking issues remain.")}
        </p>
      ) : (
        <p className="text-destructive">
          {blockers.map((blocker) => blockerText(blocker, tr)).join(" · ")}
        </p>
      )}
    </div>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="break-words font-semibold">{value}</dd>
    </div>
  );
}

function AlreadyImportedSkippedNotice({
  count,
  messages,
}: {
  count: number;
  messages: TranslationMap;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  if (count <= 0) return null;
  return (
    <p
      role="status"
      data-testid="finances-already-imported-skipped"
      className="text-[11px] font-semibold leading-[15px] text-warning"
    >
      {tr("Skipped {count} movements that were already imported.", { count })}
    </p>
  );
}

function ReviewFallbackNotice({
  state,
  messages,
}: {
  state: ReviewState;
  messages: TranslationMap;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  if (!state.source.warnings.includes("deterministic_fallback")) return null;
  return (
    <p
      role="status"
      data-testid="finances-review-fallback-warning"
      className="rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground"
    >
      {tr(
        "The AI could not interpret the statement; the basic parser was used instead, so categories may be missing.",
      )}
    </p>
  );
}

function MemoryWarning({ messages }: { messages: TranslationMap }) {
  const tr: Translate = (text, params) => t(text, messages, params);
  return (
    <p
      role="status"
      data-testid="finances-memory-note"
      className="text-[11px] leading-[15px] text-muted-foreground"
    >
      <strong className="font-semibold text-foreground">
        {tr("This review lives only in this browser tab.")}
      </strong>{" "}
      {tr("Closing or reloading the page loses it and you will have to upload the statement again.")}
    </p>
  );
}

function ReviewBlockersStep({
  state,
  catalogue,
  envelopes,
  options,
  messages,
  locale,
  onAction,
  onReset,
}: ReviewStepProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const blocking = blockingConceptGroups(state);
  const total = reviewStepTotal(state);
  const accountId = state.source.account_id;
  const accountEnvelopes = useMemo(
    () => envelopes.filter((entry) => entry.account_id === accountId),
    [envelopes, accountId],
  );
  return (
    <div className="flex flex-col gap-4">
      <ReviewHeader
        state={state}
        options={options}
        messages={messages}
        locale={locale}
        step={1}
        total={total}
        onReset={onReset}
      />
      <ReviewFallbackNotice state={state} messages={messages} />
      <MemoryWarning messages={messages} />
      <AlreadyImportedSkippedNotice
        count={state.source.already_imported_count}
        messages={messages}
      />
      <BlockersList state={state} messages={messages} />
      <ChecksumPanel
        state={state}
        messages={messages}
        locale={locale}
        onAcknowledge={(value) => onAction({ type: "acknowledge", value })}
      />
      {blocking.length > 0 ? (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-semibold">{tr("Blocking concepts")}</h3>
            <span className="text-muted-foreground">{blocking.length}</span>
          </div>
          {blocking.map((group) => (
            <ConceptCard
              key={group.key}
              group={group}
              mode="blocking"
              currency={state.source.currency}
              catalogue={catalogue}
              envelopes={envelopes}
              accountEnvelopes={accountEnvelopes}
              messages={messages}
              locale={locale}
              onAction={onAction}
            />
          ))}
        </section>
      ) : null}
      {state.failure ? <FailureAlert failure={state.failure} messages={messages} /> : null}
      <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-end">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 w-full sm:w-auto"
            onClick={onReset}
          >
            {tr("Discard review")}
          </Button>
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            data-testid="finances-review-continue"
            disabled={!canContinue(state)}
            aria-describedby="finances-review-blockers"
            onClick={() => onAction({ type: "setStep", step: 2 })}
          >
            {tr("Continue to confirmation")}
          </Button>
        </div>
      </div>
    </div>
  );
}

function reviewChecksumValue(summary: ReturnType<typeof reviewSummary>, tr: Translate): string {
  const label =
    summary.checksumStatus === "ok"
      ? tr("Adds up")
      : summary.checksumStatus === "mismatch"
        ? tr("Does not add up")
        : tr("Cannot be checked");
  if (!summary.ackRequired) return label;
  const acknowledgement = summary.acknowledged
    ? tr("Reviewed")
    : tr("Review the statement check before confirming.");
  return `${label} · ${acknowledgement}`;
}

function ReviewConfirmSummary({
  state,
  messages,
  locale,
}: {
  state: ReviewState;
  messages: TranslationMap;
  locale: Locale;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const summary = reviewSummary(state);
  return (
    <section
      id="finances-review-summary"
      data-testid="finances-review-summary"
      aria-label={tr("Confirmation summary")}
      className="rounded-card border border-border bg-surface px-3 py-2.5 text-xs"
    >
      <details>
        <summary className="flex cursor-pointer flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm font-bold">{tr("Confirmation summary")}</span>
          <span
            data-testid="finances-review-summary-chips"
            className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] leading-[15px] text-muted-foreground"
          >
            <span>{tr("Concepts")}: {summary.conceptCount}</span>
            <span>{tr("Movements to create")}: {summary.selectedCount}</span>
            <span>{tr("Total")}: {formatMoney(summary.selectedTotalMinor, state.source.currency, locale)}</span>
            <span>{tr("Rules to learn or update")}: {summary.learnRuleCount}</span>
            <span>
              {tr("Confidence")}:{" "}
              {tr("{high} high · {medium} medium · {low} low", {
                high: summary.highCount,
                medium: summary.mediumCount,
                low: summary.lowCount,
              })}
            </span>
          </span>
        </summary>
        <div className="mt-2 flex flex-col gap-3">
      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
        <SummaryItem
          label={tr("Period")}
          value={`${formatCalendarDate(state.source.period_start, locale)} – ${formatCalendarDate(state.source.period_end, locale)}`}
        />
        <SummaryItem label={tr("Currency")} value={state.source.currency} />
        <SummaryItem label={tr("Concepts")} value={String(summary.conceptCount)} />
        <SummaryItem
          label={tr("Movements to create")}
          value={`${summary.selectedCount} · ${tr("{selected} of {total} selected", {
            selected: summary.selectedCount,
            total: state.rows.length,
          })}`}
        />
        <SummaryItem
          label={tr("Total")}
          value={formatMoney(summary.selectedTotalMinor, state.source.currency, locale)}
        />
        {summary.omittedCount > 0 ? (
          <SummaryItem label={tr("Rows omitted")} value={String(summary.omittedCount)} />
        ) : null}
        <SummaryItem label={tr("Rules to learn or update")} value={String(summary.learnRuleCount)} />
        <SummaryItem label={tr("New rows")} value={String(summary.newRowCount)} />
        <SummaryItem
          label={tr("Matched to an existing rule")}
          value={String(summary.matchedRuleCount)}
        />
        {summary.individualCount > 0 ? (
          <SummaryItem
            label={tr("Movements reviewed individually")}
            value={String(summary.individualCount)}
          />
        ) : null}
        {summary.identicalCount > 0 ? (
          <SummaryItem label={tr("Identical rows")} value={String(summary.identicalCount)} />
        ) : null}
        <SummaryItem
          label={tr("Confidence")}
          value={tr("{high} high · {medium} medium · {low} low", {
            high: summary.highCount,
            medium: summary.mediumCount,
            low: summary.lowCount,
          })}
        />
        <SummaryItem label={tr("Statement check")} value={reviewChecksumValue(summary, tr)} />
      </dl>
      {summary.identicalCount > 0 ? (
        <p
          role="status"
          className="rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground"
        >
          {tr("Two identical movements in this extract, are they correct?")}
        </p>
      ) : null}
      {state.source.warnings.length > 0 ? (
        <div data-testid="finances-review-warnings" className="flex flex-col gap-1">
          <h4 className="text-xs font-semibold">{tr("Warnings")}</h4>
          <ul className="flex list-disc flex-col gap-1 pl-4 text-xs text-muted-foreground">
            {state.source.warnings.map((warning, index) => (
              <li key={`${warning}-${index}`}>{reviewWarningText(warning, tr)}</li>
            ))}
          </ul>
        </div>
      ) : null}
        </div>
      </details>
    </section>
  );
}

function ReviewConfirmStep({
  state,
  catalogue,
  envelopes,
  options,
  messages,
  locale,
  onAction,
  onConfirm,
  onReset,
}: ReviewStepProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const submitting = state.status === "submitting";
  const individual = needsIndividualStep(state);
  const total = reviewStepTotal(state);
  const accountId = state.source.account_id;
  const accountEnvelopes = useMemo(
    () => envelopes.filter((entry) => entry.account_id === accountId),
    [envelopes, accountId],
  );
  const filterActive =
    state.filters.confidence !== "all" || state.filters.identicalOnly;
  const groups = useMemo(
    () =>
      confirmableConceptGroups(
        state,
        filterActive
          ? (row) => {
              if (
                state.filters.confidence !== "all" &&
                row.confidence !== state.filters.confidence
              ) {
                return false;
              }
              if (state.filters.identicalOnly && !row.identical_in_batch) return false;
              return true;
            }
          : undefined,
      ),
    [state, filterActive],
  );
  return (
    <>
      <div className="flex flex-col gap-4">
      <ReviewHeader
        state={state}
        options={options}
        messages={messages}
        locale={locale}
        step={2}
        total={total}
        onReset={onReset}
      />
      <ReviewFallbackNotice state={state} messages={messages} />
      <MemoryWarning messages={messages} />
      <AlreadyImportedSkippedNotice
        count={state.source.already_imported_count}
        messages={messages}
      />
      <ReviewConfirmSummary state={state} messages={messages} locale={locale} />
      <BulkToolbar state={state} messages={messages} onAction={onAction} />
      {groups.length === 0 ? (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {tr("No rows to confirm.")}
        </p>
      ) : (
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs">
            <h3 className="font-semibold">{tr("Concepts to confirm")}</h3>
            <span className="text-muted-foreground">{groups.length}</span>
          </div>
          {groups.map((group) => (
            <ConceptCard
              key={group.key}
              group={group}
              mode="confirm"
              currency={state.source.currency}
              catalogue={catalogue}
              envelopes={envelopes}
              accountEnvelopes={accountEnvelopes}
              messages={messages}
              locale={locale}
              onAction={onAction}
            />
          ))}
        </section>
      )}
      {hasReviewBlockers(state) ? (
        <p
          role="alert"
          data-testid="finances-review-step-blocked"
          className="rounded-control border border-destructive bg-destructive/10 px-3 py-2 text-xs font-semibold text-destructive"
        >
          {tr("Resolve the blocking issues before confirming.")}
        </p>
      ) : null}
      {state.failure ? <FailureAlert failure={state.failure} messages={messages} /> : null}
      <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11 w-full sm:w-auto"
          data-testid="finances-review-back"
          disabled={submitting}
          onClick={() => onAction({ type: "setStep", step: 1 })}
        >
          {tr("Back")}
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 w-full sm:w-auto"
            onClick={onReset}
            disabled={submitting}
          >
            {tr("Discard review")}
          </Button>
          {individual ? (
            <Button
              type="button"
              className="min-h-11 w-full sm:w-auto"
              data-testid="finances-review-continue-individual"
              disabled={!canContinueToIndividual(state)}
              aria-describedby="finances-review-summary"
              onClick={() => onAction({ type: "setStep", step: 3 })}
            >
              {tr("Continue to individual movements")}
            </Button>
          ) : (
            <Button
              type="button"
              className="min-h-11 w-full sm:w-auto"
              data-testid="finances-import-confirm"
              disabled={!canConfirm(state)}
              aria-busy={submitting}
              aria-describedby="finances-review-summary"
              onClick={onConfirm}
            >
              {submitting ? tr("Confirming…") : tr("Confirm import")}
            </Button>
          )}
        </div>
      </div>
      </div>
      {submitting ? (
        <BlockingProgressDialog
          titleId="finances-confirm-progress-title"
          testId="finances-confirm-progress"
          title={tr("Confirming…")}
        />
      ) : null}
    </>
  );
}

function ReviewIndividualStep({
  state,
  catalogue,
  envelopes,
  options,
  messages,
  locale,
  onAction,
  onConfirm,
  onReset,
}: ReviewStepProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const submitting = state.status === "submitting";
  const accountEnvelopes = envelopes.filter(
    (entry) => entry.account_id === state.source.account_id,
  );
  const allGroups = confirmableGroupsInIndividualStep(state);
  const invalid = invalidIndividualRows(state);
  const pending = invalid.length > 0;
  const pendingGroups = allGroups.filter((group) => group.invalidRows.length > 0);
  const individualRowsCount = allGroups.reduce(
    (total, group) => total + group.rows.filter((row) => row.selected).length,
    0,
  );
  const [showAll, setShowAll] = useState(false);
  const [focusPendingTick, setFocusPendingTick] = useState(0);
  const groups = pending && !showAll ? pendingGroups : allGroups;
  useEffect(() => {
    if (focusPendingTick === 0) return;
    const rowId = invalid[0]?.row_id;
    if (!rowId) return;
    document
      .querySelector<HTMLElement>(`[data-testid="review-row-${rowId}"]`)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [focusPendingTick, invalid]);
  function goToPending(): void {
    setShowAll(false);
    setFocusPendingTick((tick) => tick + 1);
  }
  function visibleRows(group: ReviewConceptGroup): ReviewRowDraft[] {
    const selected = group.rows.filter((row) => row.selected);
    if (!pending || showAll) return selected;
    return selected.filter((row) => !hasCompleteClassification(row));
  }
  return (
    <>
      <div className="flex flex-col gap-4">
      <ReviewHeader
        state={state}
        options={options}
        messages={messages}
        locale={locale}
        step={3}
        total={3}
        onReset={onReset}
      />
      <ReviewFallbackNotice state={state} messages={messages} />
      <MemoryWarning messages={messages} />
      <AlreadyImportedSkippedNotice
        count={state.source.already_imported_count}
        messages={messages}
      />
      <p className="text-[11px] leading-[15px] text-muted-foreground">
        {tr("Movements reviewed individually do not learn a rule.")}
      </p>
      {pending ? (
        <div
          role="alert"
          data-testid="finances-individual-pending"
          className="flex flex-col gap-2 rounded-control border border-destructive bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          <button
            type="button"
            className="self-start text-left font-semibold underline-offset-2 hover:underline"
            data-testid="finances-individual-pending-jump"
            onClick={goToPending}
          >
            {tr("Resolve these movements individually before confirming.")} ({invalid.length})
          </button>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-9"
              aria-pressed={!showAll}
              data-testid="finances-individual-show-pending"
              onClick={goToPending}
            >
              {tr("Pending ({count})", { count: invalid.length })}
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="min-h-9"
              aria-pressed={showAll}
              data-testid="finances-individual-show-all"
              onClick={() => setShowAll(true)}
            >
              {tr("All ({count})", { count: individualRowsCount })}
            </Button>
          </div>
        </div>
      ) : null}
      {groups.map((group) => (
        <section
          key={group.key}
          data-testid={`finances-individual-group-${group.key}`}
          className="flex flex-col gap-2 rounded-card border border-border bg-background p-3"
        >
          <header className="flex flex-col gap-1">
            <h3 className="break-words text-sm font-bold">{group.concept}</h3>
            <div className="flex flex-wrap items-center gap-x-3 text-[11px] text-muted-foreground">
              <span>{group.direction === "debit" ? tr("Out") : tr("In")}</span>
              <span>{tr("Movements")}: {group.count}</span>
              <span className="font-mono tabular-nums">
                {tr("Total")}: <MoneyCell value={group.totalMinor} currency={state.source.currency} locale={locale} />
              </span>
            </div>
            {group.categoryVariable ? (
              <div className="flex flex-col gap-1">
                <p className="text-xs text-warning">
                  {tr("Variable category: it will not be remembered")}
                </p>
                <Button
                  type="button"
                  variant="secondary"
                  className="min-h-11 self-start"
                  onClick={() =>
                    onAction({
                      type: "setConceptVariable",
                      conceptKey: group.key,
                      variable: false,
                    })
                  }
                >
                  {tr("This concept is always this category (remember it)")}
                </Button>
              </div>
            ) : group.individuallyChosen ? (
              <Button
                type="button"
                variant="secondary"
                className="min-h-11 self-start"
                onClick={() =>
                  onAction({ type: "returnConceptToLevel", conceptKey: group.key })
                }
              >
                {tr("Review by concept")}
              </Button>
            ) : (
              <label className="flex min-h-11 items-center gap-2 text-xs font-semibold">
                <input
                  type="checkbox"
                  className="h-5 w-5"
                  checked={group.learnRule}
                  aria-label={group.learnRule ? tr("Learn rule") : tr("Do not remember")}
                  onChange={() =>
                    onAction({ type: "toggleConceptLearnRule", conceptKey: group.key })
                  }
                />
                <span>{group.learnRule ? tr("Learn rule") : tr("Do not remember")}</span>
              </label>
            )}
          </header>
          <div className="flex flex-col gap-2">
            {visibleRows(group).map((row) => (
              <IndividualRowCard
                key={row.row_id}
                row={row}
                state={state}
                catalogue={catalogue}
                accountEnvelopes={accountEnvelopes}
                messages={messages}
                locale={locale}
                onAction={onAction}
              />
            ))}
          </div>
        </section>
      ))}
      {invalid.length > 0 ? (
        <button
          type="button"
          role="alert"
          data-testid="finances-individual-blocked"
          className="rounded-control border border-destructive bg-destructive/10 px-3 py-2 text-left text-xs font-semibold text-destructive"
          onClick={goToPending}
        >
          {tr("Resolve these movements individually before confirming.")} ({invalid.length})
        </button>
      ) : null}
      {state.failure ? <FailureAlert failure={state.failure} messages={messages} /> : null}
      <div className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4 sm:flex-row sm:items-center sm:justify-between">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11 w-full sm:w-auto"
          data-testid="finances-review-back"
          disabled={submitting}
          onClick={() => onAction({ type: "setStep", step: 2 })}
        >
          {tr("Back")}
        </Button>
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
          <Button
            type="button"
            variant="secondary"
            className="min-h-11 w-full sm:w-auto"
            onClick={onReset}
            disabled={submitting}
          >
            {tr("Discard review")}
          </Button>
          <Button
            type="button"
            className="min-h-11 w-full sm:w-auto"
            data-testid="finances-import-confirm"
            disabled={!canConfirm(state)}
            aria-busy={submitting}
            aria-describedby="finances-review-summary"
            onClick={onConfirm}
          >
            {submitting ? tr("Confirming…") : tr("Confirm import")}
          </Button>
        </div>
      </div>
      </div>
      {submitting ? (
        <BlockingProgressDialog
          titleId="finances-confirm-progress-title"
          testId="finances-confirm-progress"
          title={tr("Confirming…")}
        />
      ) : null}
    </>
  );
}

function confirmableGroupsInIndividualStep(state: ReviewState): ReviewConceptGroup[] {
  return reviewConceptGroups(state, (row) => row.selected).filter(
    (group) => group.inIndividualStep && group.rows.length > 0,
  );
}

export interface ReviewStepProps {
  state: ReviewState;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  options: ImportOptions;
  messages: TranslationMap;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
  onConfirm: () => void;
  onReset: () => void;
}

/** The in-memory review: step 1 blocking concepts, step 2 confirm, optional step 3 individuals. */
export function ReviewStep(props: ReviewStepProps) {
  if (props.state.step === 3 && needsIndividualStep(props.state)) {
    return <ReviewIndividualStep {...props} />;
  }
  if (props.state.step === 2) return <ReviewConfirmStep {...props} />;
  return <ReviewBlockersStep {...props} />;
}

function SkippedList({
  result,
  messages,
  locale,
}: {
  result: ConfirmResultView;
  messages: TranslationMap;
  locale: Locale;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  if (result.skipped.length === 0) {
    return <p className="text-xs text-muted-foreground">{tr("No rows were skipped.")}</p>;
  }
  return (
    <ul className="flex flex-col gap-2">
      {result.skipped.map((entry) => (
        <li
          key={entry.row_id}
          data-testid={`skipped-${entry.row_id}`}
          className="flex flex-col gap-0.5 rounded-control border border-border bg-background px-3 py-2 text-xs"
        >
          <span className="font-semibold">
            {entry.row ? entry.row.concept : entry.row_id}
          </span>
          {entry.row ? (
            <span className="text-muted-foreground">
              {formatCalendarDate(entry.row.occurred_on, locale)} ·{" "}
              {formatMoney(entry.row.amount_minor, result.currency, locale)}
            </span>
          ) : null}
          <span className="text-muted-foreground">{tr("Already imported")}</span>
        </li>
      ))}
    </ul>
  );
}

function BudgetAlerts({
  result,
  accountId,
  messages,
  locale,
}: {
  result: ConfirmResultView;
  accountId: string;
  messages: TranslationMap;
  locale: Locale;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const alerts = result.budget_alerts ?? [];
  if (alerts.length === 0) return null;
  const catalogue = localizedCatalogue(locale);
  const month = alerts[0]?.month ?? "";
  return (
    <div
      role="alert"
      data-testid="finances-budget-alerts"
      className="flex flex-col gap-2 rounded-control border border-warning bg-warning/10 p-3 text-xs"
    >
      <h3 className="font-semibold">{tr("Budget alerts")}</h3>
      <p className="text-muted-foreground">
        {tr("The import pushed these budgets to a warning or over their limit.")}
      </p>
      <ul role="list" className="flex flex-col gap-1">
        {alerts.map((alert) => (
          <li
            key={`${alert.month}-${alert.group_key}`}
            data-testid={`finances-budget-alert-${alert.group_key}`}
            className={
              alert.status === "exceeded"
                ? "font-semibold text-destructive"
                : "font-semibold text-warning"
            }
          >
            {budgetAlertLine(alert, catalogue, tr)}
          </li>
        ))}
      </ul>
      <a
        href={`/panel/finances/budgets?account=${encodeURIComponent(accountId)}&budget_month=${encodeURIComponent(month)}`}
        data-testid="finances-budget-alerts-link"
        className="inline-flex min-h-9 items-center font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {tr("View monthly budgets")}
      </a>
    </div>
  );
}

export interface ImportResultStepProps {
  result: ConfirmResultView;
  accountId: string;
  bankAccountId: string;
  options: ImportOptions;
  messages: TranslationMap;
  locale: Locale;
  onReset: () => void;
}

/** Step 3: what was created, what was skipped and the link to movements. */
export function ImportResultStep({
  result,
  accountId,
  bankAccountId,
  options,
  messages,
  locale,
  onReset,
}: ImportResultStepProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const href = `/panel/finances/import?account=${encodeURIComponent(accountId)}#movements`;
  const { accountName, bankName } = importDestination(options, accountId, bankAccountId);
  return (
    <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
      <header className="flex flex-col gap-1">
        <h2 className="text-sm font-bold">{tr("Import complete")}</h2>
        <p className="text-xs text-muted-foreground">
          {tr("Created {count} movements.", { count: result.created })}
        </p>
      </header>
      <ImportDestination accountName={accountName} bankName={bankName} messages={messages} />
      <dl className="grid grid-cols-2 gap-2 text-xs">
        <div className="rounded-control border border-border bg-background p-3">
          <dt className="text-muted-foreground">{tr("Created")}</dt>
          <dd className="font-mono text-lg font-semibold">{result.created}</dd>
        </div>
        <div className="rounded-control border border-border bg-background p-3">
          <dt className="text-muted-foreground">{tr("Skipped")}</dt>
          <dd className="font-mono text-lg font-semibold">{result.skipped.length}</dd>
        </div>
      </dl>
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold">{tr("Skipped rows")}</h3>
        <SkippedList result={result} messages={messages} locale={locale} />
      </div>
      <BudgetAlerts
        result={result}
        accountId={accountId}
        messages={messages}
        locale={locale}
      />
      <div className="flex flex-wrap items-center gap-3">
        <a
          href={href}
          data-testid="finances-movements-link"
          className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {tr("View movements")}
        </a>
        <Button type="button" variant="secondary" className="min-h-11" onClick={onReset}>
          {tr("Import another statement")}
        </Button>
      </div>
    </section>
  );
}

export interface FinancesImportReviewProps {
  options: ImportOptions;
  catalogue: LocalizedCatalogue;
  messages: TranslationMap;
  locale: Locale;
  currencies?: string[];
  defaultCurrency?: string;
}

function initialSelection(options: ImportOptions): { accountId: string; bankAccountId: string } {
  const account = resolveImportAccount(options, null);
  return {
    accountId: account?.id ?? "",
    bankAccountId: account?.bank_accounts[0]?.id ?? "",
  };
}

function firstBankOf(options: ImportOptions, accountId: string): string {
  const account = options.accounts.find((entry) => entry.id === accountId);
  return account?.bank_accounts[0]?.id ?? "";
}

function canExtract(
  input: { busy: boolean; accountId: string; bankAccountId: string; file: File | null },
): boolean {
  if (input.busy) return false;
  if (input.accountId === "" || input.bankAccountId === "") return false;
  return input.file !== null;
}

/**
 * The module's import screen in the panel: extraction upload, in-memory
 * review and one-shot confirmation. The review is React state only; closing
 * or reloading loses it, and no storage API is ever called.
 */
export function FinancesImportReview({
  options,
  catalogue,
  messages,
  locale,
  currencies = ["EUR"],
  defaultCurrency = currencies[0] ?? "EUR",
}: FinancesImportReviewProps) {
  const router = useRouter();
  const initial = initialSelection(options);
  const [createdAccounts, setCreatedAccounts] = useState<CreatedAccountOption[]>([]);
  const [createdBanks, setCreatedBanks] = useState<
    Array<{ accountId: string; bank: CreatedBankAccountOption }>
  >([]);
  const importOptions = useMemo(() => {
    let next = options;
    for (const created of createdAccounts) next = addImportAccount(next, created);
    for (const { accountId: target, bank } of createdBanks) {
      next = addImportBankAccount(next, target, bank);
    }
    return next;
  }, [options, createdAccounts, createdBanks]);
  const [accountId, setAccountId] = useState(initial.accountId);
  const [bankAccountId, setBankAccountId] = useState(initial.bankAccountId);
  const [createOpen, setCreateOpen] = useState(false);
  const [bankOpen, setBankOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [extractProgress, setExtractProgress] = useState<ExtractionProgress | null>(null);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [alreadyImportedAllCount, setAlreadyImportedAllCount] = useState<number | null>(null);
  const [review, setReview] = useState<ReviewState | null>(null);
  const [inputVersion, setInputVersion] = useState(0);
  const confirmingRef = useRef(false);

  function chooseFile(nextFile: File | null) {
    setAlreadyImportedAllCount(null);
    const tooLarge = statementFileFailure(nextFile);
    if (tooLarge) {
      setFile(null);
      setFailure(tooLarge);
      return;
    }
    setFile(nextFile);
    setFailure(null);
  }

  function chooseAccount(nextAccountId: string, source: ImportOptions = importOptions) {
    setAccountId(nextAccountId);
    setBankAccountId(firstBankOf(source, nextAccountId));
    setBankOpen(false);
    setFailure(null);
    setAlreadyImportedAllCount(null);
  }

  function accountCreated(account: AccountView) {
    if (account.role === null || !account.is_member) {
      router.refresh();
      return;
    }
    const created: CreatedAccountOption = {
      id: account.id,
      name: account.name,
      base_currency: account.base_currency,
      role: account.role,
    };
    setCreatedAccounts((current) => [...current, created]);
    chooseAccount(account.id, addImportAccount(importOptions, created));
    setCreateOpen(false);
    router.refresh();
  }

  function bankAccountCreated(bank: BankAccountView) {
    const created: CreatedBankAccountOption = {
      id: bank.id,
      name: bank.name,
      institution: bank.institution,
      kind: bank.kind,
      currency: bank.currency,
      iban_last4: bank.iban_last4,
    };
    setCreatedBanks((current) => [...current, { accountId, bank: created }]);
    setBankAccountId(bank.id);
    setBankOpen(false);
    setFailure(null);
    router.refresh();
  }

  function requestNewBank() {
    const account = importOptions.accounts.find((entry) => entry.id === accountId) ?? null;
    if (!account || account.role === "viewer") return;
    setBankOpen(true);
  }

  async function extract() {
    if (!canExtract({ busy, accountId, bankAccountId, file }) || !file) return;
    setBusy(true);
    setExtractProgress({ completed: 0, total: 0, stage: "plan" });
    setFailure(null);
    setAlreadyImportedAllCount(null);
    const result = await requestExtractStatement({
      accountId,
      bankAccountId,
      file,
      onProgress: setExtractProgress,
    });
    setExtractProgress(null);
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    const outcome = extractionOutcome(result.value);
    if (outcome.kind === "already_imported_all") {
      setAlreadyImportedAllCount(outcome.count);
      setFile(null);
      setInputVersion((value) => value + 1);
      return;
    }
    if (outcome.kind === "empty") {
      setFailure({ code: "validation_failed", reason: "no_movements", requestId: null });
      setFile(null);
      setInputVersion((value) => value + 1);
      return;
    }
    setReview(outcome.state);
  }

  const dispatch = useCallback((action: ReviewAction) => {
    setReview((current) => (current ? reviewReducer(current, action) : current));
  }, []);

  function reset() {
    setReview(null);
    setFailure(null);
    setAlreadyImportedAllCount(null);
    setFile(null);
    setInputVersion((value) => value + 1);
  }

  async function confirm() {
    if (!review) return;
    if (hasReviewBlockers(review)) {
      dispatch({ type: "setStep", step: 2 });
      return;
    }
    if (!canConfirm(review) || confirmingRef.current) return;
    confirmingRef.current = true;
    // Show the blocking progress modal before building the payload or awaiting
    // the network, so a large review reacts on the next paint.
    dispatch({ type: "startSubmit" });
    await Promise.resolve();
    try {
      const payload = buildConfirmPayload(review);
      const result = await requestConfirmImport(payload, freshIdempotencyKey());
      if (result.ok) {
        dispatch({ type: "submitSucceeded", result: result.value });
        router.refresh();
      } else {
        dispatch({ type: "submitFailed", failure: result.failure });
      }
    } finally {
      confirmingRef.current = false;
    }
  }

  const confirmed = review?.status === "confirmed" ? review.result : null;
  if (confirmed) {
    return (
      <ImportResultStep
        result={confirmed}
        accountId={review!.source.account_id}
        bankAccountId={review!.source.bank_account_id}
        options={importOptions}
        messages={messages}
        locale={locale}
        onReset={reset}
      />
    );
  }

  if (review) {
    return (
      <ReviewStep
        state={review}
        catalogue={catalogue}
        envelopes={importOptions.envelopes}
        options={importOptions}
        messages={messages}
        locale={locale}
        onAction={dispatch}
        onConfirm={() => void confirm()}
        onReset={reset}
      />
    );
  }

  return (
    <UploadScreen
      importOptions={importOptions}
      accountId={accountId}
      bankAccountId={bankAccountId}
      file={file}
      busy={busy}
      extractProgress={extractProgress}
      failure={failure}
      alreadyImportedAllCount={alreadyImportedAllCount}
      messages={messages}
      currencies={currencies}
      defaultCurrency={defaultCurrency}
      inputVersion={inputVersion}
      createOpen={createOpen}
      bankOpen={bankOpen}
      onCreateOpenChange={setCreateOpen}
      onBankOpenChange={setBankOpen}
      onCreateAccount={() => setCreateOpen(true)}
      onAddBank={requestNewBank}
      onAccountChange={chooseAccount}
      onBankChange={setBankAccountId}
      onFileChange={chooseFile}
      onExtract={() => void extract()}
      onAccountCreated={accountCreated}
      onBankAccountCreated={bankAccountCreated}
    />
  );
}

interface UploadScreenProps {
  importOptions: ImportOptions;
  accountId: string;
  bankAccountId: string;
  file: File | null;
  busy: boolean;
  extractProgress: ExtractionProgress | null;
  failure: FinancesFailure | null;
  alreadyImportedAllCount: number | null;
  messages: TranslationMap;
  currencies: string[];
  defaultCurrency: string;
  inputVersion: number;
  createOpen: boolean;
  bankOpen: boolean;
  onCreateOpenChange: (open: boolean) => void;
  onBankOpenChange: (open: boolean) => void;
  onCreateAccount: () => void;
  onAddBank: () => void;
  onAccountChange: (accountId: string) => void;
  onBankChange: (bankAccountId: string) => void;
  onFileChange: (file: File | null) => void;
  onExtract: () => void;
  onAccountCreated: (account: AccountView) => void;
  onBankAccountCreated: (bank: BankAccountView) => void;
}

function UploadScreen({
  importOptions,
  accountId,
  bankAccountId,
  file,
  busy,
  extractProgress,
  failure,
  alreadyImportedAllCount,
  messages,
  currencies,
  defaultCurrency,
  inputVersion,
  createOpen,
  bankOpen,
  onCreateOpenChange,
  onBankOpenChange,
  onCreateAccount,
  onAddBank,
  onAccountChange,
  onBankChange,
  onFileChange,
  onExtract,
  onAccountCreated,
  onBankAccountCreated,
}: UploadScreenProps) {
  const activeAccount =
    importOptions.accounts.find((entry) => entry.id === accountId) ?? null;
  return (
    <>
      <UploadStep
        key={inputVersion}
        options={importOptions}
        messages={messages}
        accountId={accountId}
        bankAccountId={bankAccountId}
        file={file}
        busy={busy}
        extractProgress={extractProgress}
        failure={failure}
        alreadyImportedAllCount={alreadyImportedAllCount}
        onCreateAccount={onCreateAccount}
        onAddBank={onAddBank}
        onAccountChange={onAccountChange}
        onBankChange={onBankChange}
        onFileChange={onFileChange}
        onExtract={onExtract}
      />
      <CreateAccountDialog
        open={createOpen}
        onOpenChange={onCreateOpenChange}
        currencies={currencies}
        defaultCurrency={defaultCurrency}
        messages={messages}
        onCreated={onAccountCreated}
      />
      <AddBankAccountDialog
        key={activeAccount?.id ?? "none"}
        open={bankOpen && activeAccount !== null}
        onOpenChange={onBankOpenChange}
        accountId={activeAccount?.id ?? ""}
        accountName={activeAccount?.name ?? ""}
        messages={messages}
        onCreated={onBankAccountCreated}
      />
    </>
  );
}
