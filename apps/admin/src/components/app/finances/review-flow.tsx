"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type {
  ConfidenceLevel,
  StatementReview,
} from "@027apps/finances/extraction/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import type { BudgetAlert } from "@/lib/finances-client";
import { budgetGroupLabel } from "@/lib/app/budgets";
import { FinancesClassificationChips } from "@/components/finances/classification-chips";
import type { EnvelopeOption, ImportOptions } from "@027apps/finances/movements.js";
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
  emptyFinancesFilters,
  matchesFinancesFilters,
  type FinancesFilterValues,
} from "@/lib/app/finances-filters";
import type { FinancesHomeLabels, FinancesImportLabels } from "@/lib/app/finances-labels";
import { failureLabel } from "@/lib/finances-errors";
import {
  freshIdempotencyKey,
  requestConfirmImport,
  requestExtractStatement,
  type ExtractionCheckpoint,
  type ExtractionProgress,
  type FinancesFailure,
} from "@/lib/finances-client";
import {
  clearFinancesExtractionJob,
  loadFinancesExtractionJob,
  saveFinancesExtractionJob,
  type FinancesExtractionJobRecord,
} from "@/components/finances/extraction-draft";
import {
  clearFinancesReviewDraft,
  loadFinancesReviewDraft,
  saveFinancesReviewDraft,
} from "@/components/finances/review-draft";
import {
  applyRowPatch,
  blockingConceptGroups,
  buildConfirmPayload,
  canConfirm,
  canContinue,
  canContinueToIndividual,
  confirmableConceptGroups,
  extractionOutcome,
  hasCompleteClassification,
  hasReviewBlockers,
  individualRowMissing,
  invalidIndividualRows,
  needsIndividualStep,
  reviewBlockers,
  reviewConceptGroups,
  reviewProgress,
  reviewReducer,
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
import { FinancesClassificationFields } from "./classification-fields";
import { LocalFinancesFilters } from "./filters";
import {
  NewAccountSheet,
  NewBankAccountSheet,
  type FinancesSheetAction,
} from "./home-forms";
import { DialogActions } from "@/components/ui/action-dock";

export const MAX_STATEMENT_BYTES = 4 * 1024 * 1024;

const NEW_BANK_OPTION = "__new_bank__";

function FailureAlert({
  failure,
  messages,
}: {
  failure: FinancesFailure;
  messages: TranslationMap;
}) {
  return (
    <div role="alert" className="app-fin-alert">
      <span className="app-fin-alert-title">{failureLabel(failure, messages)}</span>
      <span className="app-fin-alert-code">
        {failure.reason ?? failure.code}
        {failure.requestId ? ` · ${failure.requestId}` : ""}
      </span>
    </div>
  );
}

function confidenceLabel(level: ConfidenceLevel, labels: FinancesImportLabels): string {
  if (level === "high") return labels.high;
  if (level === "medium") return labels.medium;
  return labels.low;
}

function confidenceTone(level: ConfidenceLevel): string {
  if (level === "high") return "success";
  if (level === "medium") return "warning";
  return "destructive";
}

/** Locks the page behind a modal overlay while it is open. */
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
 * Full-screen blocking progress modal for extraction and confirmation. It
 * cannot be dismissed with Escape, backdrop clicks or Tab; only the operation
 * finishing (success, error or cancellation of the request) unmounts it.
 */
// eslint-disable-next-line complexity
function FinancesBlockingOverlay({
  titleId,
  testId,
  title,
  hint,
  progress,
  cancelLabel,
  cancelConfirmText,
  keepWaitingLabel,
  onCancel,
}: {
  titleId: string;
  testId: string;
  title: string;
  hint?: string;
  /** undefined hides the bar (spinner only); null is indeterminate; 0..1 determinate. */
  progress?: number | null;
  cancelLabel?: string;
  cancelConfirmText?: string;
  keepWaitingLabel?: string;
  onCancel?: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const [confirmCancel, setConfirmCancel] = useState(false);
  useBodyScrollLock(true);
  useEffect(() => {
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    panelRef.current?.focus();
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" || (event.key === "Tab" && !onCancel)) {
        event.preventDefault();
        panelRef.current?.focus();
      }
    }
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      previousFocus.current?.focus();
    };
  }, [onCancel]);
  const barValue =
    progress === undefined || progress === null ? undefined : Math.max(0, Math.min(1, progress));
  return (
    <div className="app-fin-blocking-overlay" data-testid={testId}>
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-busy="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="app-fin-blocking-panel"
      >
        <span
          className="app-fin-spinner"
          data-testid={`${testId}-spinner`}
          aria-hidden="true"
        />
        {progress === undefined ? null : (
          <div
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={barValue === undefined ? undefined : Math.round(barValue * 100)}
            data-testid={`${testId}-bar`}
            data-indeterminate={barValue === undefined ? "true" : undefined}
            className={
              barValue === undefined
                ? "app-fin-progress app-fin-progress--indeterminate"
                : "app-fin-progress"
            }
          >
            <span style={barValue === undefined ? undefined : { width: `${Math.round(barValue * 100)}%` }} />
          </div>
        )}
        <h2 id={titleId} className="app-fin-modal-title">
          {title}
        </h2>
        {hint ? (
          <p role="status" data-testid="finances-extract-hint" className="app-fin-note">
            {hint}
          </p>
        ) : null}
        {onCancel && cancelLabel ? (
          confirmCancel ? (
            <div className="app-fin-cancel-confirm" data-testid="finances-cancel-import-confirm">
              {cancelConfirmText ? (
                <p role="alert" className="app-fin-note">{cancelConfirmText}</p>
              ) : null}
              <div className="app-fin-actions">
                <button
                  type="button"
                  className="app-btn app-btn--ghost"
                  data-testid="finances-cancel-import-keep"
                  onClick={() => setConfirmCancel(false)}
                >
                  {keepWaitingLabel ?? ""}
                </button>
                <button
                  type="button"
                  className="app-btn app-btn--primary"
                  data-testid="finances-cancel-import-confirm-button"
                  onClick={onCancel}
                >
                  {cancelLabel}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="app-fin-link-button"
              data-testid="finances-cancel-import"
              onClick={() => setConfirmCancel(true)}
            >
              {cancelLabel}
            </button>
          )
        ) : null}
      </div>
    </div>
  );
}

/**
 * Edit modal: full-screen panel on mobile, centered large modal on wider
 * screens. Escape and the Cancel action close it without saving, and focus
 * stays inside while open.
 */
function FinancesEditModal({
  labelledBy,
  testId,
  eyebrow,
  title,
  summary,
  cancelLabel,
  saveLabel,
  onCancel,
  onSave,
  children,
}: {
  labelledBy: string;
  testId: string;
  eyebrow: string;
  title: string;
  summary: ReactNode;
  cancelLabel: string;
  saveLabel: string;
  onCancel: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef(onCancel);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    cancelRef.current = onCancel;
  }, [onCancel]);
  useBodyScrollLock(true);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element !== panel);
    const firstField =
      panel.querySelector<HTMLElement>("select, input, textarea") ?? focusables()[0] ?? panel;
    firstField.focus();
    const root = panel;
    const onKeyDown = (event: KeyboardEvent) => {
      // A nested category-picker dialog owns its own Escape/Tab handling.
      if (panel.querySelector("dialog[open]")) return;
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        cancelRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        root.focus();
        return;
      }
      const first = items[0]!;
      const last = items[items.length - 1]!;
      if (event.shiftKey && (document.activeElement === first || document.activeElement === root)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      previousFocus.current?.focus();
    };
  }, []);
  return (
    <div className="app-fin-edit-overlay">
      <div className="app-fin-edit-scrim" aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        tabIndex={-1}
        className="app-fin-edit-panel"
        data-testid={testId}
      >
        <div className="app-fin-edit-body">
          <header className="app-fin-edit-head">
            <p className="app-fin-edit-eyebrow">{eyebrow}</p>
            <h2 id={labelledBy} className="app-fin-edit-title">
              {title}
            </h2>
            <div className="app-fin-edit-summary">{summary}</div>
          </header>
          {children}
        </div>
        <DialogActions className="app-fin-edit-actions">
          <button
            type="button"
            className="app-btn app-btn--text"
            data-testid="finances-edit-cancel"
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className="app-btn app-btn--primary"
            data-testid="finances-edit-save"
            onClick={onSave}
          >
            {saveLabel}
          </button>
        </DialogActions>
      </div>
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
    <div className="app-fin-field">
      <label className="app-field-label" htmlFor={id}>
        {label}
      </label>
      {children}
    </div>
  );
}

function AccountFields({
  options,
  accountId,
  bankAccountId,
  labels,
  canAddBank,
  onAccountChange,
  onBankChange,
  onRequestNewBank,
}: {
  options: ImportOptions;
  accountId: string;
  bankAccountId: string;
  labels: FinancesImportLabels;
  canAddBank: boolean;
  onAccountChange: (value: string) => void;
  onBankChange: (value: string) => void;
  onRequestNewBank: () => void;
}) {
  const account = options.accounts.find((entry) => entry.id === accountId) ?? null;
  const banks = account?.bank_accounts ?? [];
  return (
    <div className="app-fin-field-row">
      <Field id="finances-account" label={labels.account}>
        <select
          id="finances-account"
          className="app-input app-fin-select"
          value={accountId}
          onChange={(event) => onAccountChange(event.target.value)}
        >
          {options.accounts.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
      </Field>
      <Field id="finances-bank" label={labels.bankAccount}>
        <select
          id="finances-bank"
          className="app-input app-fin-select"
          value={bankAccountId}
          onChange={(event) => {
            if (event.target.value === NEW_BANK_OPTION) {
              onRequestNewBank();
              return;
            }
            onBankChange(event.target.value);
          }}
        >
          {banks.length === 0 ? <option value="">{labels.noBankAccounts}</option> : null}
          {banks.map((bank) => (
            <option key={bank.id} value={bank.id}>
              {bank.name}
              {bank.iban_last4 ? ` · ${bank.iban_last4}` : ""}
            </option>
          ))}
          {canAddBank ? (
            <option value={NEW_BANK_OPTION}>{labels.newBankAccountOption}</option>
          ) : null}
        </select>
      </Field>
    </div>
  );
}

function ImportDestination({
  accountName,
  bankName,
  labels,
}: {
  accountName: string;
  bankName: string;
  labels: FinancesImportLabels;
}) {
  return (
    <section
      className="app-fin-destination"
      data-testid="finances-import-destination"
      aria-label={labels.importDestination}
    >
      <h2 className="app-fin-destination-title">{labels.importDestination}</h2>
      <dl className="app-fin-destination-grid">
        <div>
          <dt>{labels.account}</dt>
          <dd>{accountName}</dd>
        </div>
        <div>
          <dt>{labels.bankAccount}</dt>
          <dd>{bankName}</dd>
        </div>
      </dl>
    </section>
  );
}

function isViewer(options: ImportOptions, accountId: string): boolean {
  const account = options.accounts.find((entry) => entry.id === accountId) ?? null;
  return account?.role === "viewer";
}

function canUpload(input: {
  accountId: string;
  bankAccountId: string;
  file: File | null;
  oversize: boolean;
  busy: boolean;
  viewer: boolean;
}): boolean {
  if (input.busy || input.oversize || input.viewer) return false;
  return input.accountId !== "" && input.bankAccountId !== "" && input.file !== null;
}

function UploadNotices({
  viewer,
  file,
  oversize,
  busy,
  failure,
  alreadyImportedAllCount = null,
  labels,
  failureMessages,
}: {
  viewer: boolean;
  file: File | null;
  oversize: boolean;
  busy: boolean;
  failure: FinancesFailure | null;
  alreadyImportedAllCount?: number | null;
  labels: FinancesImportLabels;
  failureMessages: TranslationMap;
}) {
  return (
    <>
      {viewer ? (
        <p role="status" className="app-fin-note">
          {labels.viewerCannotImport}
        </p>
      ) : null}
      {alreadyImportedAllCount !== null ? (
        <p
          role="status"
          data-testid="finances-already-imported-all"
          className="app-fin-warning"
        >
          {t(labels.alreadyImportedAll, undefined, { count: alreadyImportedAllCount })}
        </p>
      ) : null}
      {file ? (
        <p className="app-fin-note">{t(labels.selectedFile, undefined, { name: file.name })}</p>
      ) : null}
      {oversize ? (
        <p role="alert" className="app-fin-alert app-fin-alert-title">
          {labels.fileTooLarge}
        </p>
      ) : null}
      {failure ? <FailureAlert failure={failure} messages={failureMessages} /> : null}
      {!file && !busy ? <span className="app-fin-note">{labels.noStatementYet}</span> : null}
    </>
  );
}

function uploadOverlayTitle(extractingTitle: string | undefined, labels: FinancesImportLabels): string {
  if (extractingTitle) return extractingTitle;
  return labels.extracting;
}

function extractionProgressLabel(
  progress: ExtractionProgress | null,
  labels: FinancesImportLabels,
): string {
  if (!progress || progress.total <= 0) return labels.extracting;
  if (progress.stage !== "parts" && progress.stage !== "complete") return labels.extracting;
  return t(labels.extractingBatch, undefined, {
    current: Math.min(progress.completed + 1, progress.total),
    total: progress.total,
  });
}

// eslint-disable-next-line complexity
export function UploadStep({
  options,
  accountId,
  bankAccountId,
  file,
  oversize,
  busy,
  extractingTitle,
  failure,
  alreadyImportedAllCount,
  labels,
  homeLabels,
  currencies,
  failureMessages,
  createAccountAction,
  onAccountCreated,
  onRequestNewBank,
  onAccountChange,
  onBankChange,
  onFileChange,
  onExtract,
  extractionProgress,
  onCancel,
}: {
  options: ImportOptions;
  accountId: string;
  bankAccountId: string;
  file: File | null;
  oversize: boolean;
  busy: boolean;
  extractingTitle?: string;
  failure: FinancesFailure | null;
  alreadyImportedAllCount?: number | null;
  labels: FinancesImportLabels;
  homeLabels: FinancesHomeLabels;
  currencies: readonly string[];
  failureMessages: TranslationMap;
  createAccountAction: FinancesSheetAction;
  onAccountCreated: (account: CreatedAccountOption) => void;
  onRequestNewBank: () => void;
  onAccountChange: (value: string) => void;
  onBankChange: (value: string) => void;
  onFileChange: (file: File | null) => void;
  onExtract: () => void;
  extractionProgress?: number | null;
  onCancel?: () => void;
}) {
  if (options.accounts.length === 0) {
    return (
      <section className="app-fin-card" data-testid="finances-import-no-accounts">
        <p role="status" className="app-fin-note">
          {labels.noAccountsYet}
        </p>
        <div className="app-fin-actions">
          <Link className="app-btn app-btn--ghost" href="/app/finances">
            {labels.goToAccounts}
          </Link>
          <NewAccountSheet
            action={createAccountAction}
            currencies={currencies}
            labels={homeLabels}
            triggerLabel={homeLabels.createAccount}
            triggerClassName="app-btn app-btn--primary"
            onCreated={onAccountCreated}
          />
        </div>
      </section>
    );
  }
  const account = options.accounts.find((entry) => entry.id === accountId) ?? null;
  const banks = account?.bank_accounts ?? [];
  const viewer = isViewer(options, accountId);
  const canAddBank = account !== null && !viewer;
  const ready = canUpload({ accountId, bankAccountId, file, oversize, busy, viewer });
  return (
    <>
    <section className="app-fin-card">
      <header className="app-fin-card-head">
        <h2 className="app-fin-card-title">{labels.importStatement}</h2>
        <p className="app-fin-note">{labels.uploadIntro}</p>
      </header>
      <AccountFields
        options={options}
        accountId={accountId}
        bankAccountId={bankAccountId}
        labels={labels}
        canAddBank={canAddBank}
        onAccountChange={onAccountChange}
        onBankChange={onBankChange}
        onRequestNewBank={onRequestNewBank}
      />
      {banks.length === 0 && canAddBank ? (
        <div className="app-fin-actions">
          <button
            type="button"
            className="app-btn app-btn--ghost"
            data-testid="finances-import-add-bank"
            onClick={onRequestNewBank}
          >
            {homeLabels.addBankAccount}
          </button>
        </div>
      ) : null}
      <Field id="finances-file" label={labels.statementFile}>
        <input
          id="finances-file"
          type="file"
          accept=".pdf,.csv,.xlsx,application/pdf,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
          className="app-fin-file"
          onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
        />
      </Field>
      <p className="app-fin-note">{labels.fileConstraints}</p>
      <UploadNotices
        viewer={viewer}
        file={file}
        oversize={oversize}
        busy={busy}
        failure={failure}
        alreadyImportedAllCount={alreadyImportedAllCount}
        labels={labels}
        failureMessages={failureMessages}
      />
      <div className="app-fin-actions">
        <button
          type="button"
          className="app-btn app-btn--primary"
          disabled={!ready}
          aria-busy={busy}
          onClick={onExtract}
        >
          {busy ? labels.extracting : labels.extract}
        </button>
      </div>
    </section>
    {busy ? (
      <FinancesBlockingOverlay
        titleId="finances-extract-progress-title"
        testId="finances-extract-progress"
        title={uploadOverlayTitle(extractingTitle, labels)}
        hint={labels.extractingHint}
        progress={extractionProgress}
        cancelLabel={onCancel ? labels.cancelImport : undefined}
        cancelConfirmText={onCancel ? labels.cancelImportConfirm : undefined}
        keepWaitingLabel={onCancel ? labels.back : undefined}
        onCancel={onCancel}
      />
    ) : null}
    </>
  );
}

function ChecksumTable({
  state,
  labels,
  locale,
}: {
  state: ReviewState;
  labels: FinancesImportLabels;
  locale: Locale;
}) {
  const { checksum, currency } = state.source;
  if (checksum.checks.length === 0) {
    return <p className="app-fin-note">{labels.statementCannotVerifyBody}</p>;
  }
  const labelOf = (key: string): string =>
    key === "balance" ? labels.balanceChange : key === "total_in" ? labels.moneyIn : labels.moneyOut;
  return (
    <div className="app-fin-checksum-table">
      <table>
        <thead>
          <tr>
            <th scope="col">{labels.check}</th>
            <th scope="col">{labels.statementSays}</th>
            <th scope="col">{labels.sumGives}</th>
            <th scope="col">{labels.difference}</th>
          </tr>
        </thead>
        <tbody>
          {checksum.checks.map((check) => (
            <tr key={check.key}>
              <td>{labelOf(check.key)}</td>
              <td>{formatMoney(check.declared, currency, locale)}</td>
              <td>{formatMoney(check.calculated, currency, locale)}</td>
              <td>{formatMoney(check.difference, currency, locale)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ChecksumPanel({
  state,
  labels,
  locale,
  onAcknowledge,
}: {
  state: ReviewState;
  labels: FinancesImportLabels;
  locale: Locale;
  onAcknowledge: (value: boolean) => void;
}) {
  const { checksum, currency } = state.source;
  const needsAck = checksum.ack_required || checksum.status !== "ok";
  if (!needsAck) {
    return (
      <details
        className="app-fin-checksum-ok"
        data-testid="finances-checksum-ok"
        aria-label={labels.statementChecksum}
      >
        <summary>
          {labels.statementChecksum}: {labels.checksumOk}
        </summary>
        <ChecksumTable state={state} labels={labels} locale={locale} />
      </details>
    );
  }
  const mismatch = checksum.status === "mismatch";
  return (
    <section
      className="app-fin-checksum"
      data-testid="finances-checksum-full"
      aria-label={labels.statementChecksum}
    >
      <h3 className="app-fin-checksum-title">
        {mismatch ? labels.statementNotAddUp : labels.statementCannotVerify}
      </h3>
      <p className="app-fin-note">
        {mismatch ? labels.statementMismatchBody : labels.statementCannotVerifyBody}
      </p>
      <ChecksumTable state={state} labels={labels} locale={locale} />
      <dl className="app-fin-checksum-grid">
        <div>
          <dt>{labels.sumGives}</dt>
          <dd>{formatMoney(checksum.calculated.sum_minor, currency, locale)}</dd>
        </div>
        <div>
          <dt>{labels.moneyIn}</dt>
          <dd>{formatMoney(checksum.calculated.in_minor, currency, locale)}</dd>
        </div>
        <div>
          <dt>{labels.moneyOut}</dt>
          <dd>{formatMoney(checksum.calculated.out_minor, currency, locale)}</dd>
        </div>
      </dl>
      <label className="app-fin-check">
        <input
          type="checkbox"
          data-testid="finances-acknowledge-checksum"
          checked={state.acknowledged}
          onChange={(event) => onAcknowledge(event.target.checked)}
        />
        <span>{mismatch ? labels.acknowledgeDifference : labels.acknowledgeUnverifiable}</span>
      </label>
    </section>
  );
}

function PwaClassificationSummary({
  row,
  catalogue,
  envelopes,
  labels,
  testIdPrefix,
  categoryIconTestId,
}: {
  row: ReviewRowDraft;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  labels: FinancesImportLabels;
  testIdPrefix: string;
  categoryIconTestId?: string;
}) {
  return (
    <FinancesClassificationChips
      value={row}
      catalogue={catalogue}
      labels={labels.classification}
      envelopes={envelopes}
      variant="pwa"
      testIdPrefix={testIdPrefix}
      categoryIconTestId={categoryIconTestId}
    />
  );
}

function PwaConceptSummary({
  row,
  catalogue,
  envelopes,
  labels,
}: {
  row: ReviewRowDraft;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  labels: FinancesImportLabels;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <PwaClassificationSummary
        row={row}
        catalogue={catalogue}
        envelopes={envelopes}
        labels={labels}
        testIdPrefix={`finances-pwa-concept-${row.row_id}`}
        categoryIconTestId={`finances-pwa-concept-icon-${row.row_id}`}
      />
      {row.model_estimate !== null ? (
        <span className="app-fin-note">
          {t(labels.modelEstimate, undefined, { value: Math.round(row.model_estimate * 100) })}
        </span>
      ) : null}
    </div>
  );
}

function ConceptMovementList({
  group,
  currency,
  labels,
  locale,
  onAction,
}: {
  group: ReviewConceptGroup;
  currency: string;
  labels: FinancesImportLabels;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
}) {
  return (
    <ul role="list" className="app-fin-skipped-list">
      {group.rows.map((row) => (
        <li
          key={row.row_id}
          data-testid={`review-row-${row.row_id}`}
          className={row.identical_in_batch ? "app-fin-movement app-fin-movement--warned" : "app-fin-movement"}
        >
          <div className="app-fin-movement-head">
            <label className="app-fin-movement-include">
              <input
                type="checkbox"
                aria-label={t(labels.includeConcept, undefined, { concept: row.concept })}
                checked={row.selected}
                onChange={() => onAction({ type: "toggleSelected", rowId: row.row_id })}
              />
            </label>
            <div className="app-fin-movement-main">
              <div className="app-fin-movement-top">
                <span className="app-fin-date">{formatCalendarDate(row.occurred_on, locale)}</span>
                <span className="app-fin-concept">{row.concept}</span>
              </div>
              <div className="app-fin-movement-meta">
                <span>{row.direction === "debit" ? labels.out : labels.in}</span>
              </div>
            </div>
            <div className="app-fin-movement-right">
              <span className="app-fin-amount">
                {formatMoney(row.amount_minor, currency, locale)}
              </span>
              <span className={`app-fin-badge app-fin-badge--${confidenceTone(row.confidence)}`}>
                {confidenceLabel(row.confidence, labels)}
              </span>
            </div>
          </div>
          <div className="app-fin-movement-actions">
            <button
              type="button"
              className="app-fin-link-button app-fin-link-button--danger"
              data-testid={`finances-drop-${row.row_id}`}
              onClick={() => onAction({ type: "dropRow", rowId: row.row_id })}
            >
              {labels.drop}
            </button>
          </div>
          {row.identical_in_batch ? (
            <div role="status" className="app-fin-warning">
              <span>{labels.identicalWarning}</span>
              <button
                type="button"
                className="app-fin-link-button"
                onClick={() => onAction({ type: "dropOneIdentical", rowId: row.row_id })}
              >
                {labels.dropOne}
              </button>
            </div>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * Concept movements modal: full-screen panel on mobile and a centered large
 * modal on wider screens, matching the edit modal. Escape, backdrop and Close
 * dismiss it without touching the review or its scroll position.
 */
function ConceptMovementsModal({
  group,
  currency,
  labels,
  locale,
  onAction,
  onClose,
}: {
  group: ReviewConceptGroup;
  currency: string;
  labels: FinancesImportLabels;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
  onClose: () => void;
}) {
  const panelRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  const previousFocus = useRef<HTMLElement | null>(null);
  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);
  useBodyScrollLock(true);
  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const focusables = () =>
      Array.from(
        panel.querySelectorAll<HTMLElement>(
          'button:not([disabled]), select:not([disabled]), input:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
        ),
      ).filter((element) => element !== panel);
    const first =
      panel.querySelector<HTMLElement>('[data-testid="finances-movements-close"]') ??
      focusables()[0] ??
      panel;
    first.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const items = focusables();
      if (items.length === 0) {
        event.preventDefault();
        panel.focus();
        return;
      }
      const firstItem = items[0]!;
      const lastItem = items[items.length - 1]!;
      if (event.shiftKey && (document.activeElement === firstItem || document.activeElement === panel)) {
        event.preventDefault();
        lastItem.focus();
      } else if (!event.shiftKey && document.activeElement === lastItem) {
        event.preventDefault();
        firstItem.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("keydown", onKeyDown, true);
      previousFocus.current?.focus();
    };
  }, []);
  return (
    <div className="app-fin-edit-overlay">
      <div className="app-fin-edit-scrim" aria-hidden="true" onClick={onClose} />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="finances-concept-movements-title"
        tabIndex={-1}
        className="app-fin-edit-panel"
        data-testid="finances-concept-movements-dialog"
      >
        <div className="app-fin-edit-body">
          <header className="app-fin-edit-head">
            <p className="app-fin-edit-eyebrow">{labels.movements}</p>
            <h2 id="finances-concept-movements-title" className="app-fin-edit-title">
              {group.concept}
            </h2>
            <div className="app-fin-edit-summary">
              <span>{group.direction === "debit" ? labels.out : labels.in}</span>
              <span>{labels.movements}: {group.count}</span>
              {group.selectedCount !== group.count ? (
                <span>
                  {t(labels.selectedOfTotal, undefined, {
                    selected: group.selectedCount,
                    total: group.count,
                  })}
                </span>
              ) : null}
              <span className="font-mono tabular-nums">
                {labels.total}: {formatMoney(group.totalMinor, currency, locale)}
              </span>
            </div>
          </header>
          <ConceptMovementList
            group={group}
            currency={currency}
            labels={labels}
            locale={locale}
            onAction={onAction}
          />
        </div>
        <DialogActions className="app-fin-edit-actions">
          <button
            type="button"
            className="app-btn app-btn--primary"
            data-testid="finances-movements-close"
            onClick={onClose}
          >
            {labels.close}
          </button>
        </DialogActions>
      </div>
    </div>
  );
}

function ConceptEditModal({
  group,
  initial,
  currency,
  catalogue,
  envelopes,
  labels,
  locale,
  onAction,
  onCancel,
}: {
  group: ReviewConceptGroup;
  initial: ReviewRowDraft;
  currency: string;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  labels: FinancesImportLabels;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ReviewRowDraft>(() => ({ ...initial }));
  const [patch, setPatch] = useState<ReviewRowPatch>({});
  function change(next: ReviewRowPatch) {
    setPatch((current) => ({ ...current, ...next }));
    setDraft((current) => applyRowPatch(current, next));
  }
  return (
    <FinancesEditModal
      labelledBy="finances-concept-edit-title"
      testId="finances-concept-edit-dialog"
      eyebrow={labels.edit}
      title={group.concept}
      summary={
        <>
          <span>{group.direction === "debit" ? labels.out : labels.in}</span>
          <span>{labels.movements}: {group.count}</span>
          {group.selectedCount !== group.count ? (
            <span>
              {t(labels.selectedOfTotal, undefined, {
                selected: group.selectedCount,
                total: group.count,
              })}
            </span>
          ) : null}
          <span className="font-mono tabular-nums">
            {labels.total}: {formatMoney(group.totalMinor, currency, locale)}
          </span>
        </>
      }
      cancelLabel={labels.cancel}
      saveLabel={labels.saveChanges}
      onCancel={onCancel}
      onSave={() => {
        onAction({ type: "updateConcept", conceptKey: group.key, patch });
        onCancel();
      }}
    >
      <PwaClassificationSummary
        row={draft}
        catalogue={catalogue}
        envelopes={envelopes}
        labels={labels}
        testIdPrefix="finances-edit-classification"
      />
      <FinancesClassificationFields
        idPrefix={`pwa-concept-edit-${group.key.replace(/[^a-z0-9]+/gi, "-")}`}
        value={draft}
        catalogue={catalogue}
        envelopes={envelopes}
        labels={labels.classification}
        onChange={change}
      />
    </FinancesEditModal>
  );
}

function MovementEditModal({
  row,
  initial,
  currency,
  catalogue,
  envelopes,
  labels,
  locale,
  onAction,
  onCancel,
}: {
  row: ReviewRowDraft;
  initial: ReviewRowDraft;
  currency: string;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  labels: FinancesImportLabels;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
  onCancel: () => void;
}) {
  const [draft, setDraft] = useState<ReviewRowDraft>(() => ({ ...initial }));
  const [patch, setPatch] = useState<ReviewRowPatch>({});
  function change(next: ReviewRowPatch) {
    setPatch((current) => ({ ...current, ...next }));
    setDraft((current) => applyRowPatch(current, next));
  }
  return (
    <FinancesEditModal
      labelledBy="finances-movement-edit-title"
      testId="finances-movement-edit-dialog"
      eyebrow={labels.edit}
      title={row.concept}
      summary={
        <>
          <span>{formatCalendarDate(row.occurred_on, locale)}</span>
          <span>{row.direction === "debit" ? labels.out : labels.in}</span>
          <span className="font-mono tabular-nums">
            {formatMoney(row.amount_minor, currency, locale)}
          </span>
        </>
      }
      cancelLabel={labels.cancel}
      saveLabel={labels.saveChanges}
      onCancel={onCancel}
      onSave={() => {
        onAction({ type: "updateRow", rowId: row.row_id, patch });
        onCancel();
      }}
    >
      <PwaClassificationSummary
        row={draft}
        catalogue={catalogue}
        envelopes={envelopes}
        labels={labels}
        testIdPrefix="finances-edit-classification"
      />
      <FinancesClassificationFields
        idPrefix={`pwa-individual-edit-${row.row_id}`}
        value={draft}
        catalogue={catalogue}
        envelopes={envelopes}
        labels={labels.classification}
        onChange={change}
      />
    </FinancesEditModal>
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
  labels,
  locale,
  onAction,
}: {
  group: ReviewConceptGroup;
  mode: "blocking" | "confirm";
  currency: string;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  accountEnvelopes: readonly EnvelopeOption[];
  labels: FinancesImportLabels;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [movementsOpen, setMovementsOpen] = useState(false);
  const representative = group.representative;
  if (!representative) return null;
  const learnLabel = group.learnRule
    ? labels.learnRule
    : group.hasMatchedRule
      ? labels.existingRule
      : labels.doNotRemember;
  return (
    <article
      role="group"
      aria-label={`${labels.concept}: ${group.concept}`}
      data-testid={`finances-concept-card-${group.key}`}
      className="app-fin-card"
    >
      <div className="app-fin-movement-head">
        <div className="app-fin-movement-main">
          <div className="app-fin-movement-top">
            <span className="app-fin-concept">{group.concept}</span>
          </div>
          <div className="app-fin-movement-meta">
            <span className="app-fin-note">
              {group.direction === "debit" ? labels.out : labels.in} · {labels.movements}: {group.count}
            </span>
            {group.selectedCount !== group.count ? (
              <span className="app-fin-note">
                {t(labels.selectedOfTotal, undefined, {
                  selected: group.selectedCount,
                  total: group.count,
                })}
              </span>
            ) : null}
            <span className="app-fin-note">
              {labels.total}: {formatMoney(group.totalMinor, currency, locale)}
            </span>
            <span className="app-fin-note">
              {labels.confidence}: {t(labels.confidenceBreakdown, undefined, {
                high: group.confidenceCounts.high,
                medium: group.confidenceCounts.medium,
                low: group.confidenceCounts.low,
              })}
            </span>
          </div>
        </div>
        <div className="app-fin-movement-right">
          <span className={`app-fin-badge app-fin-badge--${confidenceTone(group.confidence)}`}>
            {confidenceLabel(group.confidence, labels)}
          </span>
        </div>
      </div>
      <PwaConceptSummary
        row={representative}
        catalogue={catalogue}
        envelopes={envelopes}
        labels={labels}
      />
      {group.mixed ? (
        <div role="alert" data-testid={`finances-concept-mixed-${group.key}`} className="app-fin-alert">
          <span className="app-fin-alert-title">{labels.mixedProposal}</span>
          <div className="app-fin-actions">
            <button
              type="button"
              className="app-btn app-btn--ghost"
              onClick={() =>
                onAction({
                  type: "applyConceptClassification",
                  conceptKey: group.key,
                  sourceRowId: representative.row_id,
                })
              }
            >
              {labels.applyClassificationToAll}
            </button>
            <button
              type="button"
              className="app-btn app-btn--ghost"
              data-testid={`finances-concept-individual-${group.key}`}
              onClick={() =>
                onAction({ type: "individualizeConcept", conceptKey: group.key })
              }
            >
              {labels.resolveIndividually}
            </button>
          </div>
        </div>
      ) : null}
      {mode === "confirm" ? (
        <div className="app-fin-movement-actions">
          <label className="app-fin-switch-row">
            <input
              type="checkbox"
              checked={group.learnRule}
              aria-label={learnLabel}
              onChange={() =>
                onAction({ type: "toggleConceptLearnRule", conceptKey: group.key })
              }
            />
            <span>{learnLabel}</span>
          </label>
          <span className="app-fin-note">
            {group.learnRule
              ? labels.willBeLearned
              : group.hasMatchedRule
                ? labels.existingRule
                : labels.individualRuleNote}
          </span>
          {!group.categoryVariable ? (
            <button
              type="button"
              className="app-fin-link-button app-fin-learn-toggle"
              onClick={() =>
                onAction({
                  type: "setConceptVariable",
                  conceptKey: group.key,
                  variable: true,
                })
              }
            >
              {labels.markVariable}
            </button>
          ) : null}
        </div>
      ) : null}
      <div className="app-fin-movement-actions">
        <button
          type="button"
          className="app-fin-link-button"
          data-testid={`finances-concept-edit-${group.key}`}
          onClick={() => setEditing(true)}
        >
          {labels.edit}
        </button>
        <button
          type="button"
          className="app-fin-link-button"
          data-testid={`finances-concept-movements-${group.key}`}
          aria-haspopup="dialog"
          onClick={() => setMovementsOpen(true)}
        >
          {labels.seeMovements}
        </button>
      </div>
      {editing ? (
        <ConceptEditModal
          group={group}
          initial={representative}
          currency={currency}
          catalogue={catalogue}
          envelopes={accountEnvelopes}
          labels={labels}
          locale={locale}
          onAction={onAction}
          onCancel={() => setEditing(false)}
        />
      ) : null}
      {movementsOpen ? (
        <ConceptMovementsModal
          group={group}
          currency={currency}
          labels={labels}
          locale={locale}
          onAction={onAction}
          onClose={() => setMovementsOpen(false)}
        />
      ) : null}
    </article>
  );
});

function IndividualMissingBadge({
  rowId,
  missing,
  labels,
}: {
  rowId: string;
  missing: "category" | "attributes";
  labels: FinancesImportLabels;
}) {
  if (missing === "category") {
    return (
      <span
        className="app-fin-badge app-fin-badge--destructive"
        data-testid={`finances-row-missing-${rowId}`}
      >
        {labels.missingCategoryLabel}
      </span>
    );
  }
  return (
    <span
      className="app-fin-badge app-fin-badge--warning"
      data-testid={`finances-row-missing-${rowId}`}
    >
      {labels.missingAttributesLabel}
    </span>
  );
}

const IndividualRowCard = memo(function IndividualRowCard({
  row,
  currency,
  catalogue,
  accountEnvelopes,
  labels,
  locale,
  onAction,
}: {
  row: ReviewRowDraft;
  currency: string;
  catalogue: LocalizedCatalogue;
  accountEnvelopes: readonly EnvelopeOption[];
  labels: FinancesImportLabels;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
}) {
  const [editing, setEditing] = useState(false);
  const missing = individualRowMissing(row);
  const cardClass = [
    "app-fin-movement",
    row.identical_in_batch ? "app-fin-movement--warned" : "",
    missing ? "app-fin-movement--pending" : "",
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <li
      data-testid={`review-row-${row.row_id}`}
      className={cardClass}
    >
      <div className="app-fin-movement-head">
        <label className="app-fin-movement-include">
          <input
            type="checkbox"
            aria-label={t(labels.includeConcept, undefined, { concept: row.concept })}
            checked={row.selected}
            onChange={() => onAction({ type: "toggleSelected", rowId: row.row_id })}
          />
        </label>
        <div className="app-fin-movement-main">
          <div className="app-fin-movement-top">
            <span className="app-fin-date">{formatCalendarDate(row.occurred_on, locale)}</span>
            <span className="app-fin-concept">{row.concept}</span>
          </div>
          <div className="app-fin-movement-meta">
            <span>{row.direction === "debit" ? labels.out : labels.in}</span>
            {missing ? (
              <IndividualMissingBadge
                rowId={row.row_id}
                missing={missing}
                labels={labels}
              />
            ) : null}
          </div>
        </div>
        <div className="app-fin-movement-right">
          <span className="app-fin-amount">
            {formatMoney(row.amount_minor, currency, locale)}
          </span>
          <span className={`app-fin-badge app-fin-badge--${confidenceTone(row.confidence)}`}>
            {confidenceLabel(row.confidence, labels)}
          </span>
        </div>
      </div>
      <PwaClassificationSummary
        row={row}
        catalogue={catalogue}
        envelopes={accountEnvelopes}
        labels={labels}
        testIdPrefix={`finances-pwa-row-${row.row_id}`}
      />
      {row.model_estimate !== null ? (
        <p className="app-fin-note">
          {t(labels.modelEstimate, undefined, { value: Math.round(row.model_estimate * 100) })}
        </p>
      ) : null}
      {row.identical_in_batch ? (
        <div role="status" className="app-fin-warning">
          <span>{labels.identicalWarning}</span>
          <button
            type="button"
            className="app-fin-link-button"
            onClick={() => onAction({ type: "dropOneIdentical", rowId: row.row_id })}
          >
            {labels.dropOne}
          </button>
        </div>
      ) : null}
      <div className="app-fin-movement-actions">
        <button
          type="button"
          className="app-fin-link-button"
          data-testid={`finances-row-edit-${row.row_id}`}
          onClick={() => setEditing(true)}
        >
          {labels.edit}
        </button>
        <button
          type="button"
          className="app-fin-link-button app-fin-link-button--danger"
          data-testid={`finances-drop-${row.row_id}`}
          onClick={() => onAction({ type: "dropRow", rowId: row.row_id })}
        >
          {labels.drop}
        </button>
      </div>
      {editing ? (
        <MovementEditModal
          row={row}
          initial={row}
          currency={currency}
          catalogue={catalogue}
          envelopes={accountEnvelopes}
          labels={labels}
          locale={locale}
          onAction={onAction}
          onCancel={() => setEditing(false)}
        />
      ) : null}
    </li>
  );
});

function pwaWarningText(warning: string, labels: FinancesImportLabels): string {
  switch (warning) {
    case "deterministic_fallback":
      return labels.warningFallback;
    case "row_errors_skipped":
      return labels.warningRowsSkipped;
    case "ambiguous_date_format":
      return labels.warningAmbiguousDate;
    case "ambiguous_amount_format":
      return labels.warningAmbiguousAmount;
    default: {
      const dropped = /^ai_rows_dropped:(\d+)$/.exec(warning);
      if (dropped) {
        return t(labels.warningAiRowsDropped, undefined, { count: dropped[1] ?? "0" });
      }
      return warning;
    }
  }
}

function pwaBlockerText(blocker: ReviewBlocker, labels: FinancesImportLabels): string {
  switch (blocker.kind) {
    case "noSelection":
      return labels.selectAtLeastOne;
    case "missingCategory":
      return labels.missingCategories.replace("{count}", String(blocker.count ?? 0));
    case "missingAttributes":
      return labels.missingAttributes.replace("{count}", String(blocker.count ?? 0));
    case "mixedProposal":
      return labels.mixedProposal;
    case "checksumAck":
      return labels.ackMissing;
  }
}

/**
 * While a review is active (any step, submitting or showing an inline error)
 * the import flow owns the screen and the page hides its module chrome. The
 * upload screen, a discarded review and the confirmed result show the tabs
 * and group bar as usual.
 */
export function reviewUsesFocusMode(
  review: Pick<ReviewState, "status"> | null,
): boolean {
  return review !== null && review.status !== "confirmed";
}

function reviewStepLabel(step: 1 | 2 | 3, total: 2 | 3, labels: FinancesImportLabels): string {
  return step === 1
    ? total === 3
      ? labels.stepBlockers3
      : labels.stepBlockers
    : step === 2
      ? total === 3
        ? labels.stepConfirm3
        : labels.stepConfirm
      : labels.stepIndividual3;
}

function ReviewHeader({
  state,
  options,
  labels,
  locale,
  step,
  total,
  onReset,
  exitHref,
}: {
  state: ReviewState;
  options: ImportOptions;
  labels: FinancesImportLabels;
  locale: Locale;
  step: 1 | 2 | 3;
  total: 2 | 3;
  onReset: () => void;
  exitHref?: string;
}) {
  const { accountName, bankName } = importDestination(
    options,
    state.source.account_id,
    state.source.bank_account_id,
  );
  const period = `${formatCalendarDate(state.source.period_start, locale)} – ${formatCalendarDate(state.source.period_end, locale)}`;
  const progress = reviewProgress(state);
  return (
    <header data-testid="finances-review-header" className="app-fin-review-head">
      <div className="app-fin-review-head-row">
        <h2 className="app-fin-review-title">{labels.reviewTitle}</h2>
        <span data-testid="finances-review-step" className="app-fin-step-chip">
          {reviewStepLabel(step, total, labels)}
        </span>
        {exitHref ? (
          <Link
            className="app-fin-link-button"
            href={exitHref}
            data-testid="finances-review-save-exit"
          >
            {labels.saveAndExit}
          </Link>
        ) : null}
        <button
          type="button"
          className="app-fin-review-discard"
          data-testid="finances-review-discard"
          disabled={state.status === "submitting"}
          onClick={onReset}
        >
          {labels.discardReview}
        </button>
      </div>
      <p data-testid="finances-review-meta" className="app-fin-review-meta">
        {accountName} · {bankName} · {period}
      </p>
      <div
        data-testid="finances-review-progress"
        className="app-fin-review-progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        aria-label={`${labels.reviewTitle} ${progress.percent}%`}
      >
        <div className="app-fin-progress" aria-hidden="true">
          <span style={{ width: `${progress.percent}%` }} />
        </div>
        <span data-testid="finances-review-progress-value" className="app-fin-review-progress-value">
          {progress.percent}%
        </span>
      </div>
    </header>
  );
}

function CompactNote({
  children,
  testId,
  tone = "muted",
}: {
  children: ReactNode;
  testId?: string;
  tone?: "muted" | "warning";
}) {
  return (
    <p
      role="status"
      data-testid={testId}
      className={`app-fin-compact-note app-fin-compact-note--${tone}`}
    >
      {children}
    </p>
  );
}

function ReviewFallbackNotice({
  state,
  labels,
}: {
  state: ReviewState;
  labels: FinancesImportLabels;
}) {
  if (!state.source.warnings.includes("deterministic_fallback")) return null;
  return (
    <CompactNote testId="finances-review-fallback-warning" tone="warning">
      {labels.warningFallbackNotice}
    </CompactNote>
  );
}

function BlockersSummary({ state, labels }: { state: ReviewState; labels: FinancesImportLabels }) {
  const blockers = reviewBlockers(state);
  const showBlockedNotice = state.stepNotice === "blocked" || state.step === 2;
  return (
    <div
      id="finances-review-blockers"
      data-testid="finances-review-blockers"
      aria-live="polite"
      className="app-fin-blockers-summary"
    >
      {showBlockedNotice ? (
        <p role="alert" className="app-fin-form-error">{labels.blockedNotice}</p>
      ) : null}
      {blockers.length === 0 ? (
        <p role="status" className="app-fin-note">{labels.noBlockers}</p>
      ) : (
        <p className="app-fin-form-error">
          {blockers.map((blocker) => pwaBlockerText(blocker, labels)).join(" · ")}
        </p>
      )}
    </div>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

function pwaChecksumValue(summary: ReturnType<typeof reviewSummary>, labels: FinancesImportLabels): string {
  const label =
    summary.checksumStatus === "ok"
      ? labels.checksumOk
      : summary.checksumStatus === "mismatch"
        ? labels.statementNotAddUp
        : labels.statementCannotVerify;
  if (!summary.ackRequired) return label;
  const acknowledgement = summary.acknowledged ? labels.acknowledged : labels.ackMissing;
  return `${label} · ${acknowledgement}`;
}

function ReviewConfirmSummary({
  state,
  labels,
  locale,
}: {
  state: ReviewState;
  labels: FinancesImportLabels;
  locale: Locale;
}) {
  const summary = reviewSummary(state);
  return (
    <section
      id="finances-review-summary"
      data-testid="finances-review-summary"
      aria-label={labels.confirmationSummary}
      className="app-fin-card app-fin-summary-compact"
    >
      <details className="app-fin-summary-details">
        <summary className="app-fin-summary-toggle">
          <span className="app-fin-card-title">{labels.confirmationSummary}</span>
          <span
            data-testid="finances-review-summary-chips"
            className="app-fin-summary-chips"
          >
            <span>
              {labels.concepts}: {summary.conceptCount}
            </span>
            <span>
              {labels.movementsToCreate}: {summary.selectedCount}
            </span>
            <span>
              {labels.total}: {formatMoney(summary.selectedTotalMinor, state.source.currency, locale)}
            </span>
            <span>
              {labels.rulesToLearn}: {summary.learnRuleCount}
            </span>
            <span>
              {labels.confidence}:{" "}
              {t(labels.confidenceBreakdown, undefined, {
                high: summary.highCount,
                medium: summary.mediumCount,
                low: summary.lowCount,
              })}
            </span>
          </span>
        </summary>
        <dl className="app-fin-checksum-grid">
          <SummaryItem
            label={labels.period}
            value={`${formatCalendarDate(state.source.period_start, locale)} – ${formatCalendarDate(state.source.period_end, locale)}`}
          />
          <SummaryItem label={labels.currency} value={state.source.currency} />
          <SummaryItem label={labels.concepts} value={String(summary.conceptCount)} />
          <SummaryItem
            label={labels.movementsToCreate}
            value={`${summary.selectedCount} · ${t(labels.selectedOfTotal, undefined, {
              selected: summary.selectedCount,
              total: state.rows.length,
            })}`}
          />
          <SummaryItem
            label={labels.total}
            value={formatMoney(summary.selectedTotalMinor, state.source.currency, locale)}
          />
          {summary.omittedCount > 0 ? (
            <SummaryItem label={labels.rowsOmitted} value={String(summary.omittedCount)} />
          ) : null}
          <SummaryItem label={labels.rulesToLearn} value={String(summary.learnRuleCount)} />
          <SummaryItem label={labels.newRows} value={String(summary.newRowCount)} />
          <SummaryItem label={labels.matchedRuleRows} value={String(summary.matchedRuleCount)} />
          {summary.individualCount > 0 ? (
            <SummaryItem
              label={labels.individualMovementsReviewed}
              value={String(summary.individualCount)}
            />
          ) : null}
          {summary.identicalCount > 0 ? (
            <SummaryItem label={labels.identicalRows} value={String(summary.identicalCount)} />
          ) : null}
          <SummaryItem
            label={labels.confidence}
            value={t(labels.confidenceBreakdown, undefined, {
              high: summary.highCount,
              medium: summary.mediumCount,
              low: summary.lowCount,
            })}
          />
          <SummaryItem label={labels.statementChecksum} value={pwaChecksumValue(summary, labels)} />
        </dl>
        {summary.identicalCount > 0 ? (
          <p role="status" className="app-fin-warning">{labels.identicalWarning}</p>
        ) : null}
        {state.source.warnings.length > 0 ? (
          <div data-testid="finances-review-warnings">
            <h4 className="app-field-label">{labels.warnings}</h4>
            <ul role="list" className="app-fin-skipped-list">
              {state.source.warnings.map((warning, index) => (
                <li key={`${warning}-${index}`} className="app-fin-note">
                  {pwaWarningText(warning, labels)}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </details>
    </section>
  );
}

function hasActiveReviewFilters(filters: FinancesFilterValues): boolean {
  return Object.values(filters).some((value) =>
    Array.isArray(value) ? value.length > 0 : value !== "",
  );
}

function ReviewConfirmStep({
  state,
  catalogue,
  envelopes,
  options,
  labels,
  failureMessages,
  locale,
  filters,
  onFiltersChange,
  onAction,
  onConfirm,
  onReset,
  exitHref,
}: {
  state: ReviewState;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  options: ImportOptions;
  labels: FinancesImportLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  filters: FinancesFilterValues;
  exitHref?: string;
  onFiltersChange: (filters: FinancesFilterValues) => void;
  onAction: (action: ReviewAction) => void;
  onConfirm: () => void;
  onReset: () => void;
}) {
  const submitting = state.status === "submitting";
  const individual = needsIndividualStep(state);
  const total = reviewStepTotal(state);
  const accountId = state.source.account_id;
  const currency = state.source.currency;
  const accountEnvelopes = useMemo(
    () => envelopes.filter((entry) => entry.account_id === accountId),
    [envelopes, accountId],
  );
  const filtersActive = hasActiveReviewFilters(filters);
  const groups = useMemo(
    () =>
      filtersActive
        ? confirmableConceptGroups(state, (row) => matchesFinancesFilters(row, filters))
        : confirmableConceptGroups(state),
    [state, filters, filtersActive],
  );
  return (
    <div className="app-fin-review">
      <ReviewHeader
        state={state}
        options={options}
        labels={labels}
        locale={locale}
        step={2}
        total={total}
        onReset={onReset}
        exitHref={exitHref}
      />
      <ReviewFallbackNotice state={state} labels={labels} />
      <CompactNote testId="finances-memory-note">
        <strong>{labels.memoryWarningTitle}</strong> {labels.memoryWarningBody}
      </CompactNote>
      {state.source.already_imported_count > 0 ? (
        <CompactNote testId="finances-already-imported-skipped" tone="warning">
          {t(labels.alreadyImportedSkipped, undefined, {
            count: state.source.already_imported_count,
          })}
        </CompactNote>
      ) : null}
      <ReviewConfirmSummary state={state} labels={labels} locale={locale} />
      <LocalFinancesFilters
        filters={filters}
        onChange={onFiltersChange}
        catalogue={catalogue}
        envelopes={accountEnvelopes}
        labels={labels.filters}
        locale={locale}
        note={labels.filtersNote}
      />
      <div className="app-fin-list-meta">
        <span>{labels.conceptsToConfirm}</span>
        <span>{groups.length}</span>
      </div>
      {groups.length === 0 ? (
        <p role="status" className="app-fin-empty">
          {labels.noRowsToConfirm}
        </p>
      ) : (
        <div className="app-fin-movement-list">
          {groups.map((group) => (
            <ConceptCard
              key={group.key}
              group={group}
              mode="confirm"
              currency={currency}
              catalogue={catalogue}
              envelopes={envelopes}
              accountEnvelopes={accountEnvelopes}
              labels={labels}
              locale={locale}
              onAction={onAction}
            />
          ))}
        </div>
      )}
      {hasReviewBlockers(state) ? (
        <p role="alert" className="app-fin-form-error">
          {labels.blockedNotice}
        </p>
      ) : null}
      {state.failure ? <FailureAlert failure={state.failure} messages={failureMessages} /> : null}
      <div className="app-fin-confirm-bar">
        <div className="app-fin-confirm-actions">
          <button
            type="button"
            className="app-btn app-btn--ghost"
            data-testid="finances-review-back"
            disabled={submitting}
            onClick={() => onAction({ type: "setStep", step: 1 })}
          >
            {labels.back}
          </button>
          <button type="button" className="app-btn app-btn--ghost" onClick={onReset} disabled={submitting}>
            {labels.discardReview}
          </button>
          {individual ? (
            <button
              type="button"
              className="app-btn app-btn--primary"
              data-testid="finances-review-continue-individual"
              disabled={!canContinueToIndividual(state)}
              aria-describedby="finances-review-summary"
              onClick={() => onAction({ type: "setStep", step: 3 })}
            >
              {labels.continueToIndividual}
            </button>
          ) : (
            <button
              type="button"
              className="app-btn app-btn--primary"
              data-testid="finances-import-confirm"
              disabled={!canConfirm(state)}
              aria-busy={submitting}
              aria-describedby="finances-review-summary"
              onClick={onConfirm}
            >
              {submitting ? labels.confirming : labels.confirmImport}
            </button>
          )}
        </div>
      </div>
      {submitting ? (
        <FinancesBlockingOverlay
          titleId="finances-confirm-progress-title"
          testId="finances-confirm-progress"
          title={labels.confirming}
        />
      ) : null}
    </div>
  );
}

function ReviewBlockersStep({
  state,
  catalogue,
  envelopes,
  options,
  labels,
  failureMessages,
  locale,
  onAction,
  onReset,
  exitHref,
}: {
  state: ReviewState;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  options: ImportOptions;
  labels: FinancesImportLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
  onReset: () => void;
  exitHref?: string;
}) {
  const blocking = blockingConceptGroups(state);
  const total = reviewStepTotal(state);
  const accountId = state.source.account_id;
  const accountEnvelopes = useMemo(
    () => envelopes.filter((entry) => entry.account_id === accountId),
    [envelopes, accountId],
  );
  const identical = state.rows.filter((row) => row.selected && row.identical_in_batch).length;
  const low = state.rows.filter((row) => row.selected && row.confidence === "low").length;
  const selectedCount = state.rows.filter((row) => row.selected).length;
  return (
    <div className="app-fin-review">
      <ReviewHeader
        state={state}
        options={options}
        labels={labels}
        locale={locale}
        step={1}
        total={total}
        onReset={onReset}
        exitHref={exitHref}
      />
      <ReviewFallbackNotice state={state} labels={labels} />
      <CompactNote testId="finances-memory-note">
        <strong>{labels.memoryWarningTitle}</strong> {labels.memoryWarningBody}
      </CompactNote>
      {state.source.already_imported_count > 0 ? (
        <CompactNote testId="finances-already-imported-skipped" tone="warning">
          {t(labels.alreadyImportedSkipped, undefined, {
            count: state.source.already_imported_count,
          })}
        </CompactNote>
      ) : null}
      <ChecksumPanel
        state={state}
        labels={labels}
        locale={locale}
        onAcknowledge={(value) => onAction({ type: "acknowledge", value })}
      />
      <BlockersSummary state={state} labels={labels} />
      {blocking.length > 0 ? (
        <>
          <div className="app-fin-list-meta">
            <span>{labels.blockingConcepts}</span>
            <span>{blocking.length}</span>
          </div>
          <div className="app-fin-movement-list">
            {blocking.map((group) => (
              <ConceptCard
                key={group.key}
                group={group}
                mode="blocking"
                currency={state.source.currency}
                catalogue={catalogue}
                envelopes={envelopes}
                accountEnvelopes={accountEnvelopes}
                labels={labels}
                locale={locale}
                onAction={onAction}
              />
            ))}
          </div>
        </>
      ) : null}
      {state.failure ? <FailureAlert failure={state.failure} messages={failureMessages} /> : null}
      <div className="app-fin-confirm-bar">
        <div className="app-fin-confirm-info">
          <p className="app-fin-note">
            {t(labels.selectedOfTotal, undefined, {
              selected: selectedCount,
              total: state.rows.length,
            })}
            {identical > 0 ? ` · ${identical} × 2` : ""}
            {low > 0 ? ` · ${low} ${labels.low}` : ""}
          </p>
        </div>
        <div className="app-fin-confirm-actions">
          <button type="button" className="app-btn app-btn--ghost" onClick={onReset}>
            {labels.discardReview}
          </button>
          <button
            type="button"
            className="app-btn app-btn--primary"
            data-testid="finances-review-continue"
            disabled={!canContinue(state)}
            aria-describedby="finances-review-blockers"
            onClick={() => onAction({ type: "setStep", step: 2 })}
          >
            {labels.continueToConfirmation}
          </button>
        </div>
      </div>
    </div>
  );
}

// eslint-disable-next-line complexity
function ReviewIndividualStep({
  state,
  catalogue,
  envelopes,
  options,
  labels,
  failureMessages,
  locale,
  onAction,
  onConfirm,
  onReset,
  exitHref,
}: {
  state: ReviewState;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  options: ImportOptions;
  labels: FinancesImportLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
  onConfirm: () => void;
  onReset: () => void;
  exitHref?: string;
}) {
  const submitting = state.status === "submitting";
  const currency = state.source.currency;
  const accountId = state.source.account_id;
  const accountEnvelopes = useMemo(
    () => envelopes.filter((entry) => entry.account_id === accountId),
    [envelopes, accountId],
  );
  const allGroups = useMemo(
    () =>
      reviewConceptGroups(state, (row) => row.selected).filter(
        (group) => group.inIndividualStep && group.rows.length > 0,
      ),
    [state],
  );
  const invalid = invalidIndividualRows(state);
  const pending = invalid.length > 0;
  const pendingGroups = useMemo(
    () => allGroups.filter((group) => group.invalidRows.length > 0),
    [allGroups],
  );
  const individualRowsCount = useMemo(
    () =>
      allGroups.reduce(
        (total, group) => total + group.rows.filter((row) => row.selected).length,
        0,
      ),
    [allGroups],
  );
  const [showAll, setShowAll] = useState(false);
  const groups = pending && !showAll ? pendingGroups : allGroups;
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [focusPendingTick, setFocusPendingTick] = useState(0);
  const editingGroup = editingKey ? allGroups.find((group) => group.key === editingKey) ?? null : null;

  useEffect(() => {
    if (focusPendingTick === 0) return;
    const rowId = invalid[0]?.row_id;
    if (!rowId) return;
    const target = document.querySelector<HTMLElement>(
      `[data-testid="review-row-${rowId}"]`,
    );
    target?.scrollIntoView({ behavior: "smooth", block: "center" });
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
    <div className="app-fin-review">
      <ReviewHeader
        state={state}
        options={options}
        labels={labels}
        locale={locale}
        step={3}
        total={3}
        onReset={onReset}
        exitHref={exitHref}
      />
      <ReviewFallbackNotice state={state} labels={labels} />
      <CompactNote testId="finances-memory-note">
        <strong>{labels.memoryWarningTitle}</strong> {labels.memoryWarningBody}
      </CompactNote>
      {state.source.already_imported_count > 0 ? (
        <CompactNote testId="finances-already-imported-skipped" tone="warning">
          {t(labels.alreadyImportedSkipped, undefined, {
            count: state.source.already_imported_count,
          })}
        </CompactNote>
      ) : null}
      <p className="app-fin-note">{labels.individualRuleNote}</p>
      {pending ? (
        <div role="alert" data-testid="finances-individual-pending" className="app-fin-alert">
          <button
            type="button"
            className="app-fin-link-button app-fin-link-button--danger app-fin-alert-title"
            data-testid="finances-individual-pending-jump"
            onClick={goToPending}
          >
            {labels.resolveIndividualBeforeConfirm} ({invalid.length})
          </button>
          <div className="app-fin-actions">
            <button
              type="button"
              className="app-btn app-btn--ghost"
              aria-pressed={!showAll}
              data-testid="finances-individual-show-pending"
              onClick={goToPending}
            >
              {t(labels.pendingFilter, undefined, { count: invalid.length })}
            </button>
            <button
              type="button"
              className="app-btn app-btn--ghost"
              aria-pressed={showAll}
              data-testid="finances-individual-show-all"
              onClick={() => setShowAll(true)}
            >
              {t(labels.allFilter, undefined, { count: individualRowsCount })}
            </button>
          </div>
        </div>
      ) : null}
      {groups.map((group) => (
        <section
          key={group.key}
          data-testid={`finances-individual-group-${group.key}`}
          className="app-fin-card"
        >
          <div className="app-fin-card-head">
            <h3 className="app-fin-card-title">{group.concept}</h3>
            <p className="app-fin-note">
              {group.direction === "debit" ? labels.out : labels.in} · {labels.movements}: {group.count} ·{" "}
              {labels.total}: {formatMoney(group.totalMinor, currency, locale)}
            </p>
            <button
              type="button"
              className="app-fin-link-button"
              data-testid={`finances-individual-edit-${group.key}`}
              onClick={() => setEditingKey(group.key)}
            >
              {labels.edit}
            </button>
          </div>
          {group.invalidRows.length > 0 ? (
            <p
              role="alert"
              data-testid={`finances-individual-blocked-${group.key}`}
              className="app-fin-form-error"
            >
              {labels.resolveIndividualBeforeConfirm} ({group.invalidRows.length})
            </p>
          ) : null}
          {group.categoryVariable ? (
            <>
              <p role="note" className="app-fin-note">
                {labels.variableConcept}
              </p>
              <button
                type="button"
                className="app-btn app-btn--ghost"
                onClick={() =>
                  onAction({
                    type: "setConceptVariable",
                    conceptKey: group.key,
                    variable: false,
                  })
                }
              >
                {labels.rememberCategory}
              </button>
            </>
          ) : group.individuallyChosen ? (
            <button
              type="button"
              className="app-btn app-btn--ghost"
              onClick={() => onAction({ type: "returnConceptToLevel", conceptKey: group.key })}
            >
              {labels.reviewByConcept}
            </button>
          ) : (
            <label className="app-fin-switch-row">
              <input
                type="checkbox"
                checked={group.learnRule}
                aria-label={group.learnRule ? labels.learnRule : labels.doNotRemember}
                onChange={() =>
                  onAction({ type: "toggleConceptLearnRule", conceptKey: group.key })
                }
              />
              <span>{group.learnRule ? labels.learnRule : labels.doNotRemember}</span>
            </label>
          )}
          <ul role="list" className="app-fin-movement-list">
            {visibleRows(group).map((row) => (
              <IndividualRowCard
                key={row.row_id}
                row={row}
                currency={currency}
                catalogue={catalogue}
                accountEnvelopes={accountEnvelopes}
                labels={labels}
                locale={locale}
                onAction={onAction}
              />
            ))}
          </ul>
        </section>
      ))}
      {invalid.length > 0 ? (
        <button
          type="button"
          role="alert"
          data-testid="finances-individual-blocked"
          className="app-fin-link-button app-fin-link-button--danger app-fin-form-error"
          onClick={goToPending}
        >
          {labels.resolveIndividualBeforeConfirm} ({invalid.length})
        </button>
      ) : null}
      {editingGroup && editingGroup.representative ? (
        <ConceptEditModal
          group={editingGroup}
          initial={editingGroup.representative}
          currency={currency}
          catalogue={catalogue}
          envelopes={accountEnvelopes}
          labels={labels}
          locale={locale}
          onAction={onAction}
          onCancel={() => setEditingKey(null)}
        />
      ) : null}
      {state.failure ? <FailureAlert failure={state.failure} messages={failureMessages} /> : null}
      <div className="app-fin-confirm-bar">
        <div className="app-fin-confirm-info">
          <p className="app-fin-note">
            {t(labels.selectedOfTotal, undefined, {
              selected: state.rows.filter((row) => row.selected).length,
              total: state.rows.length,
            })}
            {invalid.length > 0 ? ` · ${labels.resolveIndividualBeforeConfirm} (${invalid.length})` : ""}
          </p>
        </div>
        <div className="app-fin-confirm-actions">
          <button
            type="button"
            className="app-btn app-btn--ghost"
            data-testid="finances-review-back"
            disabled={submitting}
            onClick={() => onAction({ type: "setStep", step: 2 })}
          >
            {labels.back}
          </button>
          <button type="button" className="app-btn app-btn--ghost" onClick={onReset} disabled={submitting}>
            {labels.discardReview}
          </button>
          <button
            type="button"
            className="app-btn app-btn--primary"
            data-testid="finances-import-confirm"
            disabled={!canConfirm(state)}
            aria-busy={submitting}
            aria-describedby="finances-review-summary"
            onClick={onConfirm}
          >
            {submitting ? labels.confirming : labels.confirmImport}
          </button>
        </div>
      </div>
      {submitting ? (
        <FinancesBlockingOverlay
          titleId="finances-confirm-progress-title"
          testId="finances-confirm-progress"
          title={labels.confirming}
        />
      ) : null}
    </div>
  );
}

export function ReviewStep({
  state,
  catalogue,
  envelopes,
  options,
  labels,
  failureMessages,
  locale,
  onAction,
  onConfirm,
  onReset,
  exitHref,
}: {
  state: ReviewState;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  options: ImportOptions;
  labels: FinancesImportLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  onAction: (action: ReviewAction) => void;
  onConfirm: () => void;
  onReset: () => void;
  exitHref?: string;
}) {
  const [filters, setFilters] = useState<FinancesFilterValues>(() => emptyFinancesFilters());
  if (state.step === 3 && needsIndividualStep(state)) {
    return (
      <ReviewIndividualStep
        state={state}
        catalogue={catalogue}
        envelopes={envelopes}
        options={options}
        labels={labels}
        failureMessages={failureMessages}
        locale={locale}
        onAction={onAction}
        onConfirm={onConfirm}
        onReset={onReset}
        exitHref={exitHref}
      />
    );
  }
  if (state.step === 2) {
    return (
      <ReviewConfirmStep
        state={state}
        catalogue={catalogue}
        envelopes={envelopes}
        options={options}
        labels={labels}
        failureMessages={failureMessages}
        locale={locale}
        filters={filters}
        onFiltersChange={setFilters}
        onAction={onAction}
        onConfirm={onConfirm}
        onReset={onReset}
        exitHref={exitHref}
      />
    );
  }
  return (
    <ReviewBlockersStep
      state={state}
      catalogue={catalogue}
      envelopes={envelopes}
      options={options}
      labels={labels}
      failureMessages={failureMessages}
      locale={locale}
      onAction={onAction}
      onReset={onReset}
      exitHref={exitHref}
    />
  );
}

function BudgetAlerts({
  alerts,
  accountId,
  labels,
  locale,
}: {
  alerts: readonly BudgetAlert[];
  accountId: string;
  labels: FinancesImportLabels;
  locale: Locale;
}) {
  if (alerts.length === 0) return null;
  const catalogue = localizedCatalogue(locale);
  const month = alerts[0]?.month ?? "";
  const statusLabel = (status: BudgetAlert["status"]) =>
    status === "exceeded" ? labels.budgetExceeded : labels.budgetWarning;
  return (
    <div
      role="alert"
      className="app-fin-alert app-fin-alert--budget"
      data-testid="finances-pwa-budget-alerts"
    >
      <span className="app-fin-alert-title">{labels.budgetAlerts}</span>
      <span className="app-fin-note">{labels.budgetAlertsNote}</span>
      <ul role="list" className="app-fin-budget-alert-list">
        {alerts.map((alert) => (
          <li
            key={`${alert.month}-${alert.group_key}`}
            data-testid={`finances-pwa-budget-alert-${alert.group_key}`}
            className={`app-fin-budget-alert-item app-fin-budget-alert-item--${alert.status}`}
          >
            {t(labels.budgetAlertLine, undefined, {
              group: budgetGroupLabel(alert.group_key, catalogue),
              percent: alert.percent,
              status: statusLabel(alert.status),
            })}
          </li>
        ))}
      </ul>
      <Link
        className="app-btn app-btn--ghost"
        href={`/app/finances/budgets?account=${encodeURIComponent(accountId)}&budget_month=${encodeURIComponent(month)}`}
        data-testid="finances-pwa-budget-alerts-link"
      >
        {labels.viewMonthlyBudgets}
      </Link>
    </div>
  );
}

export function ResultStep({
  result,
  accountId,
  bankAccountId,
  options,
  labels,
  locale,
  onReset,
}: {
  result: ConfirmResultView;
  accountId: string;
  bankAccountId: string;
  options: ImportOptions;
  labels: FinancesImportLabels;
  locale: Locale;
  onReset: () => void;
}) {
  const { accountName, bankName } = importDestination(options, accountId, bankAccountId);
  return (
    <section className="app-fin-card" data-testid="finances-import-result">
      <h2 className="app-fin-card-title">{labels.importComplete}</h2>
      <ImportDestination accountName={accountName} bankName={bankName} labels={labels} />
      <p className="app-fin-note">
        {t(labels.createdCount, undefined, { count: result.created })}
      </p>
      <dl className="app-fin-checksum-grid">
        <div>
          <dt>{labels.created}</dt>
          <dd>{result.created}</dd>
        </div>
        <div>
          <dt>{labels.skipped}</dt>
          <dd>{result.skipped.length}</dd>
        </div>
      </dl>
      <h3 className="app-field-label">{labels.skippedRows}</h3>
      {result.skipped.length === 0 ? (
        <p className="app-fin-note">{labels.noRowsSkipped}</p>
      ) : (
        <ul role="list" className="app-fin-skipped-list">
          {result.skipped.map((entry) => (
            <li key={entry.row_id} data-testid={`skipped-${entry.row_id}`}>
              <span className="app-fin-concept">{entry.row ? entry.row.concept : entry.row_id}</span>
              {entry.row ? (
                <span className="app-fin-note">
                  {formatCalendarDate(entry.row.occurred_on, locale)} ·{" "}
                  {formatMoney(entry.row.amount_minor, result.currency, locale)}
                </span>
              ) : null}
              <span className="app-fin-note">{labels.alreadyImported}</span>
            </li>
          ))}
        </ul>
      )}
      <BudgetAlerts
        alerts={result.budget_alerts ?? []}
        accountId={accountId}
        labels={labels}
        locale={locale}
      />
      <div className="app-fin-actions">
        <button type="button" className="app-btn app-btn--ghost" onClick={onReset}>
          {labels.importAnother}
        </button>
        <Link
          className="app-btn app-btn--primary"
          href={`/app/finances/movements?account=${encodeURIComponent(accountId)}`}
        >
          {labels.viewMovements}
        </Link>
      </div>
    </section>
  );
}

function firstBankOf(options: ImportOptions, accountId: string): string {
  return options.accounts.find((entry) => entry.id === accountId)?.bank_accounts[0]?.id ?? "";
}

function initialAccount(options: ImportOptions, requested: string | null | undefined): string {
  return resolveImportAccount(options, requested)?.id ?? "";
}

function sameFileBytes(left: ArrayBuffer, right: ArrayBuffer): boolean {
  if (left.byteLength !== right.byteLength) return false;
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  for (let index = 0; index < a.length; index += 1) {
    if (a[index] !== b[index]) return false;
  }
  return true;
}

async function prepareExtractionJob(
  sourceFile: File,
  target: { accountId: string; bankAccountId: string },
  storageKey: string | undefined,
  resumeJob: FinancesExtractionJobRecord | null | undefined,
): Promise<FinancesExtractionJobRecord> {
  if (resumeJob) return resumeJob;
  const mime = sourceFile.type || "application/octet-stream";
  if (!storageKey) {
    return {
      version: 1,
      accountId: target.accountId,
      bankAccountId: target.bankAccountId,
      fileName: sourceFile.name,
      mime,
      bytes: new ArrayBuffer(0),
      plan: null,
      parts: [],
      updatedAt: Date.now(),
    };
  }
  const saved = await loadFinancesExtractionJob(storageKey);
  const bytes = await sourceFile.arrayBuffer();
  if (
    saved &&
    saved.accountId === target.accountId &&
    saved.bankAccountId === target.bankAccountId &&
    saved.fileName === sourceFile.name &&
    saved.mime === mime &&
    sameFileBytes(saved.bytes, bytes)
  ) {
    return saved;
  }
  const created: FinancesExtractionJobRecord = {
    version: 1,
    accountId: target.accountId,
    bankAccountId: target.bankAccountId,
    fileName: sourceFile.name,
    mime,
    bytes,
    plan: null,
    parts: [],
    updatedAt: Date.now(),
  };
  await saveFinancesExtractionJob(storageKey, created);
  return created;
}

/**
 * The PWA's import flow: pick a statement, extract it, review every row
 * (filters, classification, envelope, learn_rule, checksum ack) and confirm in
 * one request. The in-progress extraction job (file, signed plan and finished
 * chunks) and the review draft are persisted in local browser storage so a
 * long import can be resumed after backgrounding, reload or leaving the
 * screen; confirming, discarding or cancelling clears the saved state.
 */
// eslint-disable-next-line complexity
export function FinancesImportFlow({
  options,
  catalogue,
  locale,
  labels,
  homeLabels,
  currencies,
  failureMessages,
  createAccountAction,
  createBankAccountAction,
  initialAccountId,
  draftStorageKey,
  extractionStorageKey,
  exitHref,
  chrome,
}: {
  options: ImportOptions;
  catalogue: LocalizedCatalogue;
  locale: Locale;
  labels: FinancesImportLabels;
  homeLabels: FinancesHomeLabels;
  currencies: readonly string[];
  failureMessages: TranslationMap;
  createAccountAction: FinancesSheetAction;
  createBankAccountAction: FinancesSheetAction;
  initialAccountId?: string | null;
  /** Local key for the resumable review draft; omitted in tests and anonymous use. */
  draftStorageKey?: string;
  /** IndexedDB key for the persisted extraction job (file, plan and finished chunks). */
  extractionStorageKey?: string;
  /** Back link target; the review header offers "Save and exit" to it without clearing drafts. */
  exitHref?: string;
  /** Module tabs and group bar; hidden while a review owns the screen. */
  chrome?: ReactNode;
}) {
  const router = useRouter();
  const startAccount = initialAccount(options, initialAccountId);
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
  const [accountId, setAccountId] = useState(startAccount);
  const [bankAccountId, setBankAccountId] = useState(() => firstBankOf(options, startAccount));
  const [bankSheetOpen, setBankSheetOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [oversize, setOversize] = useState(false);
  const [busy, setBusy] = useState(false);
  const [extractProgress, setExtractProgress] = useState<ExtractionProgress | null>(null);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [alreadyImportedAllCount, setAlreadyImportedAllCount] = useState<number | null>(null);
  const [review, setReview] = useState<ReviewState | null>(null);
  const [reviewDraftReady, setReviewDraftReady] = useState(false);
  const [inputVersion, setInputVersion] = useState(0);
  const confirmingRef = useRef(false);
  const extractionRunningRef = useRef(false);
  const extractionRunIdRef = useRef(0);
  const extractionAbortRef = useRef<AbortController | null>(null);
  const runExtractionRef = useRef<
    (
      sourceFile: File,
      target: { accountId: string; bankAccountId: string },
      resumeJob?: FinancesExtractionJobRecord | null,
    ) => Promise<void>
  >(async () => {});

  useEffect(() => {
    runExtractionRef.current = runExtraction;
  });

  // Restore a saved review draft, or resume a pending extraction job (file,
  // plan and finished chunks), once on mount after hydration.
  useEffect(() => {
    let cancelled = false;
    async function restore(): Promise<void> {
      if (draftStorageKey) {
        const stored = loadFinancesReviewDraft(draftStorageKey);
        if (stored && stored.source.account_id === startAccount) {
          setReview(stored);
          setReviewDraftReady(true);
          return;
        }
      }
      setReviewDraftReady(true);
      if (!extractionStorageKey) return;
      const job = await loadFinancesExtractionJob(extractionStorageKey);
      if (cancelled || !job || job.accountId !== startAccount) return;
      const restored = new File([job.bytes], job.fileName, { type: job.mime });
      setFile(restored);
      setOversize(false);
      void runExtractionRef.current(
        restored,
        { accountId: job.accountId, bankAccountId: job.bankAccountId },
        job,
      );
    }
    void restore();
    return () => {
      cancelled = true;
    };
    // Keys and start account are fixed for the life of this import screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftStorageKey, extractionStorageKey]);

  useEffect(
    () => () => {
      extractionAbortRef.current?.abort();
    },
    [],
  );

  // Persist the unfinished review as the user works, and clear it once it is
  // confirmed, discarded or the screen resets.
  useEffect(() => {
    if (!draftStorageKey || !reviewDraftReady) return;
    if (!review || review.status === "confirmed") {
      clearFinancesReviewDraft(draftStorageKey);
      return;
    }
    if (review.status === "submitting") return;
    saveFinancesReviewDraft(draftStorageKey, review);
  }, [draftStorageKey, reviewDraftReady, review]);

  useEffect(() => {
    if (!review || review.status === "confirmed") return;
    const guard = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", guard);
    return () => window.removeEventListener("beforeunload", guard);
  }, [review]);

  function chooseAccount(nextAccountId: string, source: ImportOptions = importOptions): void {
    setAccountId(nextAccountId);
    setBankAccountId(firstBankOf(source, nextAccountId));
    setBankSheetOpen(false);
    setFailure(null);
    setAlreadyImportedAllCount(null);
    const query = new URLSearchParams(window.location.search);
    query.set("account", nextAccountId);
    router.replace(`${window.location.pathname}?${query.toString()}${window.location.hash}`, {
      scroll: false,
    });
  }

  function accountCreated(created: CreatedAccountOption): void {
    setCreatedAccounts((current) => [...current, created]);
    chooseAccount(created.id, addImportAccount(importOptions, created));
    router.refresh();
  }

  function bankAccountCreated(created: CreatedBankAccountOption): void {
    setCreatedBanks((current) => [...current, { accountId, bank: created }]);
    setBankAccountId(created.id);
    setBankSheetOpen(false);
    setFailure(null);
    router.refresh();
  }

  function requestNewBank(): void {
    if (isViewer(importOptions, accountId)) return;
    setBankSheetOpen(true);
  }

  function chooseFile(next: File | null): void {
    setAlreadyImportedAllCount(null);
    setFile(next);
    setOversize(next !== null && next.size > MAX_STATEMENT_BYTES);
    setFailure(null);
  }

  // eslint-disable-next-line complexity
  async function runExtraction(
    sourceFile: File,
    target: { accountId: string; bankAccountId: string },
    resumeJob?: FinancesExtractionJobRecord | null,
  ): Promise<void> {
    if (extractionRunningRef.current) return;
    extractionRunningRef.current = true;
    const runId = extractionRunIdRef.current + 1;
    extractionRunIdRef.current = runId;
    const controller = new AbortController();
    extractionAbortRef.current = controller;
    setBusy(true);
    setExtractProgress({ completed: 0, total: 0, stage: "plan" });
    setFailure(null);
    setAlreadyImportedAllCount(null);
    let job: FinancesExtractionJobRecord | null = null;
    try {
      job = await prepareExtractionJob(sourceFile, target, extractionStorageKey, resumeJob);
      if (runId !== extractionRunIdRef.current) {
        if (extractionStorageKey) await clearFinancesExtractionJob(extractionStorageKey);
        return;
      }
      const persist = async (next: FinancesExtractionJobRecord): Promise<void> => {
        job = next;
        if (runId !== extractionRunIdRef.current) return;
        if (extractionStorageKey) await saveFinancesExtractionJob(extractionStorageKey, next);
      };
      const base = job;
      const checkpoint: ExtractionCheckpoint = {
        plan: base.plan,
        parts: base.parts,
        savePlan: (plan) =>
          persist({ ...(job ?? base), plan, updatedAt: Date.now() }),
        saveParts: (parts) =>
          persist({ ...(job ?? base), parts, updatedAt: Date.now() }),
        resetProgress: () =>
          persist({ ...(job ?? base), plan: null, parts: [], updatedAt: Date.now() }),
      };
      const fetchWithAbort: typeof fetch = (input, init) =>
        fetch(input, { ...(init ?? {}), signal: controller.signal });
      const result = await requestExtractStatement(
        {
          accountId: target.accountId,
          bankAccountId: target.bankAccountId,
          file: sourceFile,
          onProgress: (next) => {
            if (runId === extractionRunIdRef.current) setExtractProgress(next);
          },
          checkpoint,
        },
        fetchWithAbort,
      );
      if (runId !== extractionRunIdRef.current || controller.signal.aborted) return;
      if (!result.ok) {
        setFailure(result.failure);
        return;
      }
      const outcome = extractionOutcome(result.value as StatementReview);
      if (outcome.kind === "already_imported_all") {
        if (extractionStorageKey) await clearFinancesExtractionJob(extractionStorageKey);
        setAlreadyImportedAllCount(outcome.count);
        setFile(null);
        setOversize(false);
        setInputVersion((value) => value + 1);
        return;
      }
      if (outcome.kind === "empty") {
        if (extractionStorageKey) await clearFinancesExtractionJob(extractionStorageKey);
        setFailure({ code: "validation_failed", reason: "no_movements", requestId: null });
        setFile(null);
        setOversize(false);
        setInputVersion((value) => value + 1);
        return;
      }
      if (draftStorageKey) saveFinancesReviewDraft(draftStorageKey, outcome.state);
      if (extractionStorageKey) await clearFinancesExtractionJob(extractionStorageKey);
      setReview(outcome.state);
    } finally {
      if (runId === extractionRunIdRef.current) {
        extractionRunningRef.current = false;
        extractionAbortRef.current = null;
        setExtractProgress(null);
        setBusy(false);
      }
    }
  }

  async function extract(): Promise<void> {
    if (
      !file ||
      busy ||
      extractionRunningRef.current ||
      oversize ||
      accountId === "" ||
      bankAccountId === ""
    ) {
      return;
    }
    await runExtraction(file, { accountId, bankAccountId });
  }

  async function cancelExtraction(): Promise<void> {
    extractionRunIdRef.current += 1;
    extractionRunningRef.current = false;
    extractionAbortRef.current?.abort();
    extractionAbortRef.current = null;
    setBusy(false);
    setExtractProgress(null);
    setFailure(null);
    setFile(null);
    setOversize(false);
    setAlreadyImportedAllCount(null);
    setInputVersion((value) => value + 1);
    if (extractionStorageKey) await clearFinancesExtractionJob(extractionStorageKey);
  }

  const dispatch = useCallback((action: ReviewAction): void => {
    setReview((current) => (current ? reviewReducer(current, action) : current));
  }, []);

  function reset(): void {
    if (draftStorageKey) clearFinancesReviewDraft(draftStorageKey);
    setReview(null);
    setFailure(null);
    setAlreadyImportedAllCount(null);
    setFile(null);
    setOversize(false);
    setInputVersion((value) => value + 1);
  }

  async function confirm(): Promise<void> {
    if (!review) return;
    if (hasReviewBlockers(review)) {
      dispatch({ type: "setStep", step: 2 });
      return;
    }
    if (!canConfirm(review) || confirmingRef.current) return;
    confirmingRef.current = true;
    // Show the blocking progress overlay before building the payload or
    // awaiting the network, so a large review reacts on the next paint.
    dispatch({ type: "startSubmit" });
    await Promise.resolve();
    try {
      const payload = buildConfirmPayload(review);
      const result = await requestConfirmImport(payload, freshIdempotencyKey());
      if (result.ok) {
        if (draftStorageKey) clearFinancesReviewDraft(draftStorageKey);
        dispatch({ type: "submitSucceeded", result: result.value });
        router.refresh();
      } else {
        dispatch({ type: "submitFailed", failure: result.failure });
      }
    } finally {
      confirmingRef.current = false;
    }
  }

  const showChrome = !reviewUsesFocusMode(review);
  if (review?.status === "confirmed" && review.result) {
    return (
      <>
        {showChrome ? chrome : null}
        <ResultStep
          result={review.result}
          accountId={review.source.account_id}
          bankAccountId={review.source.bank_account_id}
          options={importOptions}
          labels={labels}
          locale={locale}
          onReset={reset}
        />
      </>
    );
  }

  if (review) {
    return (
      <ReviewStep
        state={review}
        catalogue={catalogue}
        envelopes={importOptions.envelopes}
        options={importOptions}
        labels={labels}
        failureMessages={failureMessages}
        locale={locale}
        onAction={dispatch}
        onConfirm={() => void confirm()}
        onReset={reset}
        exitHref={exitHref}
      />
    );
  }

  const activeAccount =
    importOptions.accounts.find((entry) => entry.id === accountId) ?? null;
  const extractingTitle = extractionProgressLabel(extractProgress, labels);
  return (
    <>
      {chrome}
      <UploadStep
        key={inputVersion}
        options={importOptions}
        accountId={accountId}
        bankAccountId={bankAccountId}
        file={file}
        oversize={oversize}
        busy={busy}
        extractingTitle={extractingTitle}
        failure={failure}
        alreadyImportedAllCount={alreadyImportedAllCount}
        labels={labels}
        homeLabels={homeLabels}
        currencies={currencies}
        failureMessages={failureMessages}
        createAccountAction={createAccountAction}
        onAccountCreated={accountCreated}
        onRequestNewBank={requestNewBank}
        onAccountChange={chooseAccount}
        onBankChange={setBankAccountId}
        onFileChange={chooseFile}
        onExtract={() => void extract()}
        extractionProgress={
          extractProgress &&
          extractProgress.total > 0 &&
          (extractProgress.stage === "parts" || extractProgress.stage === "complete")
            ? Math.min(1, extractProgress.completed / extractProgress.total)
            : null
        }
        onCancel={() => void cancelExtraction()}
      />
      {activeAccount && activeAccount.role !== "viewer" ? (
        <NewBankAccountSheet
          key={activeAccount.id}
          accountId={activeAccount.id}
          baseCurrency={activeAccount.base_currency}
          action={createBankAccountAction}
          labels={homeLabels}
          open={bankSheetOpen}
          onOpenChange={setBankSheetOpen}
          hideTrigger
          onCreated={bankAccountCreated}
        />
      ) : null}
    </>
  );
}
