"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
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
import { CategoryIcon } from "@/components/finances/category-icon";
import { financesCategoryLookup } from "@/lib/finances-category";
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
import {
  financesAttributeSummary,
  financesCategoryLabel,
} from "@/lib/app/finances-format";
import type { FinancesHomeLabels, FinancesImportLabels } from "@/lib/app/finances-labels";
import { failureLabel } from "@/lib/finances-errors";
import {
  freshIdempotencyKey,
  requestConfirmImport,
  requestExtractStatement,
  type FinancesFailure,
} from "@/lib/finances-client";
import {
  blockingRows,
  buildConfirmPayload,
  canConfirm,
  canContinue,
  extractionOutcome,
  hasReviewBlockers,
  nonBlockingRows,
  reviewBlockers,
  reviewReducer,
  reviewSummary,
  type ConfirmResultView,
  type ReviewAction,
  type ReviewBlocker,
  type ReviewRowDraft,
  type ReviewState,
} from "@/components/finances/review-state";
import {
  FinancesClassificationFields,
  type FinancesClassificationPatch,
} from "./classification-fields";
import { LocalFinancesFilters } from "./filters";
import {
  NewAccountSheet,
  NewBankAccountSheet,
  type FinancesSheetAction,
} from "./home-forms";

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

export function UploadStep({
  options,
  accountId,
  bankAccountId,
  file,
  oversize,
  busy,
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
}: {
  options: ImportOptions;
  accountId: string;
  bankAccountId: string;
  file: File | null;
  oversize: boolean;
  busy: boolean;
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
}) {
  if (options.accounts.length === 0) {
    return (
      <section className="app-fin-card" data-testid="finances-import-no-accounts">
        <p role="status" className="app-fin-note">
          {labels.noAccountsYet}
        </p>
        <div className="app-fin-actions">
          <NewAccountSheet
            action={createAccountAction}
            currencies={currencies}
            labels={homeLabels}
            triggerLabel={homeLabels.createAccount}
            triggerClassName="app-btn app-btn--primary"
            onCreated={onAccountCreated}
          />
          <Link className="app-btn app-btn--ghost" href="/app/finances">
            {labels.goToAccounts}
          </Link>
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
      {busy ? (
        <p role="status" data-testid="finances-extract-hint" className="app-fin-note">
          {labels.extractingHint}
        </p>
      ) : null}
    </section>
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
  if (checksum.status === "ok") return null;
  const mismatch = checksum.status === "mismatch";
  return (
    <section className="app-fin-checksum" aria-label={labels.statementChecksum}>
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

function RuleControls({
  row,
  labels,
  onAction,
}: {
  row: ReviewRowDraft;
  labels: FinancesImportLabels;
  onAction: (action: ReviewAction) => void;
}) {
  if (row.category_variable) {
    return (
      <button
        type="button"
        className="app-fin-link-button app-fin-learn-toggle"
        onClick={() =>
          onAction({ type: "setCategoryVariable", rowId: row.row_id, variable: false })
        }
      >
        {labels.rememberCategory}
      </button>
    );
  }
  return (
    <>
      <label className="app-fin-switch-row">
        <input
          type="checkbox"
          checked={row.learn_rule}
          onChange={() => onAction({ type: "toggleLearnRule", rowId: row.row_id })}
        />
        <span>{labels.learnRule}</span>
      </label>
      <button
        type="button"
        className="app-fin-link-button app-fin-learn-toggle"
        onClick={() =>
          onAction({ type: "setCategoryVariable", rowId: row.row_id, variable: true })
        }
      >
        {labels.markVariable}
      </button>
    </>
  );
}

function RowCard({
  row,
  currency,
  locale,
  catalogue,
  envelopes,
  labels,
  expanded,
  onToggleExpanded,
  onAction,
}: {
  row: ReviewRowDraft;
  currency: string;
  locale: Locale;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  labels: FinancesImportLabels;
  expanded: boolean;
  onToggleExpanded: () => void;
  onAction: (action: ReviewAction) => void;
}) {
  const envelope = envelopes.find((entry) => entry.id === row.envelope_id) ?? null;
  const accounting =
    row.amount_minor > 0 ? "app-fin-amount app-fin-amount--positive" : "app-fin-amount";
  return (
    <li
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
            <span className="app-fin-category-inline">
              {(() => {
                const selected = financesCategoryLookup(row.category_key, catalogue);
                return selected ? (
                  <CategoryIcon
                    icon={selected.leaf.icon}
                    colorSlot={selected.group.color_slot}
                    size={20}
                    iconSize={12}
                    testId={`finances-pwa-review-icon-${row.row_id}`}
                  />
                ) : null;
              })()}
              <span>
                {financesCategoryLabel(row.category_key, catalogue, labels.classification)}
                {" · "}
                {envelope ? envelope.name : labels.classification.noEnvelope}
              </span>
            </span>
            <span>{financesAttributeSummary(row, labels.classification)}</span>
          </div>
        </div>
        <div className="app-fin-movement-right">
          <span className={accounting}>{formatMoney(row.amount_minor, currency, locale)}</span>
          <span className={`app-fin-badge app-fin-badge--${confidenceTone(row.confidence)}`}>
            {confidenceLabel(row.confidence, labels)}
          </span>
        </div>
      </div>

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

      {row.category_variable ? (
        <p className="app-fin-variable-warning" role="note">
          {labels.variableConcept}
        </p>
      ) : null}

      <div className="app-fin-movement-actions">
        <button
          type="button"
          className="app-btn app-btn--ghost app-fin-compact"
          aria-expanded={expanded}
          onClick={onToggleExpanded}
        >
          {expanded ? labels.collapse : labels.edit}
        </button>
        <button
          type="button"
          className="app-fin-link-button app-fin-link-button--danger"
          onClick={() => onAction({ type: "dropRow", rowId: row.row_id })}
        >
          {labels.drop}
        </button>
      </div>

      {expanded ? (
        <div className="app-fin-expanded">
          <FinancesClassificationFields
            idPrefix={`review-${row.row_id}`}
            value={row}
            catalogue={catalogue}
            envelopes={envelopes}
            labels={labels.classification}
            onChange={(patch: FinancesClassificationPatch) =>
              onAction({ type: "updateRow", rowId: row.row_id, patch })
            }
          />
          <RuleControls row={row} labels={labels} onAction={onAction} />
        </div>
      ) : null}
    </li>
  );
}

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
    case "checksumAck":
      return labels.ackMissing;
  }
}

function ReviewStepIndicator({
  step,
  labels,
}: {
  step: 1 | 2;
  labels: FinancesImportLabels;
}) {
  return (
    <header data-testid="finances-review-step" className="app-fin-step-head">
      <p className="app-fin-note">{step === 1 ? labels.stepBlockers : labels.stepConfirm}</p>
      <h2 className="app-fin-card-title">
        {step === 1 ? labels.blockingIssues : labels.confirmationSummary}
      </h2>
    </header>
  );
}

function BlockersList({ state, labels }: { state: ReviewState; labels: FinancesImportLabels }) {
  const blockers = reviewBlockers(state);
  const showBlockedNotice = state.stepNotice === "blocked" || state.step === 2;
  return (
    <section
      id="finances-review-blockers"
      data-testid="finances-review-blockers"
      aria-live="polite"
      className="app-fin-card"
    >
      {showBlockedNotice ? (
        <p role="alert" className="app-fin-form-error">{labels.blockedNotice}</p>
      ) : null}
      {blockers.length === 0 ? (
        <p role="status" className="app-fin-note">{labels.noBlockers}</p>
      ) : (
        <>
          <h3 className="app-fin-form-error">{labels.blockingIssues}</h3>
          <ul role="list" className="app-fin-skipped-list">
            {blockers.map((blocker) => (
              <li key={blocker.kind} className="app-fin-form-error">
                {pwaBlockerText(blocker, labels)}
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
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
      className="app-fin-card"
    >
      <h3 className="app-fin-card-title">{labels.confirmationSummary}</h3>
      {state.source.already_imported_count > 0 ? (
        <p
          role="status"
          data-testid="finances-already-imported-skipped"
          className="app-fin-warning"
        >
          {t(labels.alreadyImportedSkipped, undefined, {
            count: state.source.already_imported_count,
          })}
        </p>
      ) : null}
      <dl className="app-fin-checksum-grid">
        <SummaryItem
          label={labels.period}
          value={`${formatCalendarDate(state.source.period_start, locale)} – ${formatCalendarDate(state.source.period_end, locale)}`}
        />
        <SummaryItem label={labels.currency} value={state.source.currency} />
        <SummaryItem
          label={labels.movementsToCreate}
          value={`${summary.selectedCount} · ${t(labels.selectedOfTotal, undefined, {
            selected: summary.selectedCount,
            total: state.rows.length,
          })}`}
        />
        {summary.omittedCount > 0 ? (
          <SummaryItem label={labels.rowsOmitted} value={String(summary.omittedCount)} />
        ) : null}
        <SummaryItem label={labels.rulesToLearn} value={String(summary.learnRuleCount)} />
        <SummaryItem label={labels.newRows} value={String(summary.newRowCount)} />
        <SummaryItem label={labels.matchedRuleRows} value={String(summary.matchedRuleCount)} />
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
    </section>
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
  expandedId,
  onExpandedChange,
  onAction,
  onConfirm,
  onReset,
}: {
  state: ReviewState;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  options: ImportOptions;
  labels: FinancesImportLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  filters: FinancesFilterValues;
  onFiltersChange: (filters: FinancesFilterValues) => void;
  expandedId: string | null;
  onExpandedChange: (id: string | null) => void;
  onAction: (action: ReviewAction) => void;
  onConfirm: () => void;
  onReset: () => void;
}) {
  const submitting = state.status === "submitting";
  const confirmable = nonBlockingRows(state);
  const rows = confirmable.filter((row) => matchesFinancesFilters(row, filters));
  const accountEnvelopes = envelopes.filter((entry) => entry.account_id === state.source.account_id);
  const { accountName, bankName } = importDestination(
    options,
    state.source.account_id,
    state.source.bank_account_id,
  );
  return (
    <div className="app-fin-review">
      <ReviewStepIndicator step={2} labels={labels} />
      <ImportDestination accountName={accountName} bankName={bankName} labels={labels} />
      <p role="status" className="app-fin-memory-warning">
        <strong>{labels.memoryWarningTitle}</strong> {labels.memoryWarningBody}
      </p>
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
        <span>{labels.rowsToConfirm}</span>
        <span>{rows.length}</span>
      </div>
      {confirmable.length === 0 ? (
        <p role="status" className="app-fin-empty">
          {labels.noRowsToConfirm}
        </p>
      ) : rows.length === 0 ? (
        <p role="status" className="app-fin-empty">
          {labels.noRowsMatch}
        </p>
      ) : (
        <ul role="list" className="app-fin-movement-list">
          {rows.map((row) => (
            <RowCard
              key={row.row_id}
              row={row}
              currency={state.source.currency}
              locale={locale}
              catalogue={catalogue}
              envelopes={accountEnvelopes}
              labels={labels}
              expanded={expandedId === row.row_id}
              onToggleExpanded={() =>
                onExpandedChange(expandedId === row.row_id ? null : row.row_id)
              }
              onAction={onAction}
            />
          ))}
        </ul>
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
  expandedId,
  onExpandedChange,
  onAction,
  onReset,
}: {
  state: ReviewState;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  options: ImportOptions;
  labels: FinancesImportLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  expandedId: string | null;
  onExpandedChange: (id: string | null) => void;
  onAction: (action: ReviewAction) => void;
  onReset: () => void;
}) {
  const blocking = blockingRows(state);
  const accountEnvelopes = envelopes.filter((entry) => entry.account_id === state.source.account_id);
  const identical = state.rows.filter((row) => row.selected && row.identical_in_batch).length;
  const low = state.rows.filter((row) => row.selected && row.confidence === "low").length;
  const selectedCount = state.rows.filter((row) => row.selected).length;
  const { accountName, bankName } = importDestination(
    options,
    state.source.account_id,
    state.source.bank_account_id,
  );
  return (
    <div className="app-fin-review">
      <ReviewStepIndicator step={1} labels={labels} />
      <ImportDestination accountName={accountName} bankName={bankName} labels={labels} />
      <p role="status" className="app-fin-memory-warning">
        <strong>{labels.memoryWarningTitle}</strong> {labels.memoryWarningBody}
      </p>
      {state.source.already_imported_count > 0 ? (
        <p
          role="status"
          data-testid="finances-already-imported-skipped"
          className="app-fin-warning"
        >
          {t(labels.alreadyImportedSkipped, undefined, {
            count: state.source.already_imported_count,
          })}
        </p>
      ) : null}
      <BlockersList state={state} labels={labels} />
      <ChecksumPanel
        state={state}
        labels={labels}
        locale={locale}
        onAcknowledge={(value) => onAction({ type: "acknowledge", value })}
      />
      {blocking.length > 0 ? (
        <>
          <div className="app-fin-list-meta">
            <span>{labels.blockingRows}</span>
            <span>{blocking.length}</span>
          </div>
          <ul role="list" className="app-fin-movement-list">
            {blocking.map((row) => (
              <RowCard
                key={row.row_id}
                row={row}
                currency={state.source.currency}
                locale={locale}
                catalogue={catalogue}
                envelopes={accountEnvelopes}
                labels={labels}
                expanded={expandedId === row.row_id}
                onToggleExpanded={() =>
                  onExpandedChange(expandedId === row.row_id ? null : row.row_id)
                }
                onAction={onAction}
              />
            ))}
          </ul>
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
        <Link
          className="app-btn app-btn--primary"
          href={`/app/finances/movements?account=${encodeURIComponent(accountId)}`}
        >
          {labels.viewMovements}
        </Link>
        <button type="button" className="app-btn app-btn--ghost" onClick={onReset}>
          {labels.importAnother}
        </button>
      </div>
    </section>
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
}) {
  const [filters, setFilters] = useState<FinancesFilterValues>(() => emptyFinancesFilters());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const effectiveStep = state.step === 2 ? 2 : 1;
  if (effectiveStep === 2) {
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
        expandedId={expandedId}
        onExpandedChange={setExpandedId}
        onAction={onAction}
        onConfirm={onConfirm}
        onReset={onReset}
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
      expandedId={expandedId}
      onExpandedChange={setExpandedId}
      onAction={onAction}
      onReset={onReset}
    />
  );
}

function firstBankOf(options: ImportOptions, accountId: string): string {
  return options.accounts.find((entry) => entry.id === accountId)?.bank_accounts[0]?.id ?? "";
}

function initialAccount(options: ImportOptions, requested: string | null | undefined): string {
  return resolveImportAccount(options, requested)?.id ?? "";
}

/**
 * The PWA's import flow: pick a statement, extract it, review every row in
 * memory (filters, classification, envelope, learn_rule, checksum ack) and
 * confirm in one request. Closing or leaving the tab drops the review by
 * design; no storage API or URL carries its rows.
 */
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
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [alreadyImportedAllCount, setAlreadyImportedAllCount] = useState<number | null>(null);
  const [review, setReview] = useState<ReviewState | null>(null);
  const [inputVersion, setInputVersion] = useState(0);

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

  async function extract(): Promise<void> {
    if (!file || busy || oversize || accountId === "" || bankAccountId === "") return;
    setBusy(true);
    setFailure(null);
    setAlreadyImportedAllCount(null);
    const result = await requestExtractStatement({ accountId, bankAccountId, file });
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    const outcome = extractionOutcome(result.value as StatementReview);
    if (outcome.kind === "already_imported_all") {
      setAlreadyImportedAllCount(outcome.count);
      setFile(null);
      setOversize(false);
      setInputVersion((value) => value + 1);
      return;
    }
    if (outcome.kind === "empty") {
      setFailure({ code: "validation_failed", reason: "no_movements", requestId: null });
      setFile(null);
      setOversize(false);
      setInputVersion((value) => value + 1);
      return;
    }
    setReview(outcome.state);
  }

  function dispatch(action: ReviewAction): void {
    setReview((current) => (current ? reviewReducer(current, action) : current));
  }

  function reset(): void {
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
    if (!canConfirm(review)) return;
    const payload = buildConfirmPayload(review);
    dispatch({ type: "startSubmit" });
    const result = await requestConfirmImport(payload, freshIdempotencyKey());
    if (result.ok) {
      dispatch({ type: "submitSucceeded", result: result.value });
      router.refresh();
    } else {
      dispatch({ type: "submitFailed", failure: result.failure });
    }
  }

  if (review?.status === "confirmed" && review.result) {
    return (
      <ResultStep
        result={review.result}
        accountId={review.source.account_id}
        bankAccountId={review.source.bank_account_id}
        options={importOptions}
        labels={labels}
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
        labels={labels}
        failureMessages={failureMessages}
        locale={locale}
        onAction={dispatch}
        onConfirm={() => void confirm()}
        onReset={reset}
      />
    );
  }

  const activeAccount =
    importOptions.accounts.find((entry) => entry.id === accountId) ?? null;
  return (
    <>
      <UploadStep
        key={inputVersion}
        options={importOptions}
        accountId={accountId}
        bankAccountId={bankAccountId}
        file={file}
        oversize={oversize}
        busy={busy}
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
