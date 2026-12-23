"use client";

import { useState } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { EnvelopeOption } from "@027apps/finances/movements.js";
import type { FinancesFilterValues } from "@/lib/app/finances-filters";
import type { FinancesMovementsLabels } from "@/lib/app/finances-labels";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import {
  BULK_ENVELOPE_NONE,
  bulkChangesFromDraft,
  bulkRuleCheckboxEnabled,
  emptyBulkChangeDraft,
  movementBulkFilters,
  type BulkChangeDraft,
} from "@/lib/finances-bulk";
import {
  requestMovementBulk,
  type FinancesFailure,
  type MovementBulkResult,
} from "@/lib/finances-client";
import { failureLabel } from "@/lib/finances-errors";
import { CategoryIcon } from "@/components/finances/category-icon";
import { financesCategoryLookup } from "@/lib/finances-category";
import { financesCategoryLabel } from "@/lib/app/finances-format";
import { DialogActions } from "@/components/ui/action-dock";

const ATTRIBUTE_FIELDS: Array<{
  field: "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable";
  values: readonly string[];
  optionKey: "natureOption" | "recurringOption" | "costTypeOption" | "beneficiaryOption" | "reimbursableOption";
  labelKey: "nature" | "recurring" | "costType" | "beneficiary" | "reimbursable";
}> = [
  { field: "nature", values: ["one_off", "subscription", "refund", "fee", "transfer"], optionKey: "natureOption", labelKey: "nature" },
  { field: "recurring", values: ["yes", "no"], optionKey: "recurringOption", labelKey: "recurring" },
  { field: "cost_type", values: ["fixed", "variable"], optionKey: "costTypeOption", labelKey: "costType" },
  { field: "beneficiary", values: ["me", "partner", "children", "household", "others"], optionKey: "beneficiaryOption", labelKey: "beneficiary" },
  { field: "reimbursable", values: ["yes", "no", "pending"], optionKey: "reimbursableOption", labelKey: "reimbursable" },
];

function fill(template: string, params: Record<string, string | number>): string {
  return t(template, null, params);
}

function FinancesBulkPreviewSample({
  preview,
  catalogue,
  labels,
  locale,
}: {
  preview: MovementBulkResult;
  catalogue: LocalizedCatalogue;
  labels: FinancesMovementsLabels;
  locale: Locale;
}) {
  if (preview.matched_count === 0) {
    return (
      <p className="app-fin-note" role="status" data-testid="finances-pwa-bulk-zero">
        {labels.bulk.noMatches}
      </p>
    );
  }
  return (
    <ul role="list" className="app-fin-category-sheet" data-testid="finances-pwa-bulk-sample">
      {preview.sample.map((entry) => {
        const selected = financesCategoryLookup(entry.category_key, catalogue);
        return (
          <li key={entry.id} className="app-fin-check">
            <span className="app-fin-movement-main">
              <span className="app-fin-concept">{entry.concept}</span>
              <span className="app-fin-note">
                {formatCalendarDate(entry.occurred_on, locale)} ·{" "}
                {formatMoney(entry.amount_minor, entry.currency, locale)} ·{" "}
                {financesCategoryLabel(entry.category_key, catalogue, labels.classification)}
              </span>
            </span>
            {selected ? (
              <CategoryIcon
                icon={selected.leaf.icon}
                colorSlot={selected.group.color_slot}
                size={20}
                iconSize={12}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function FinancesBulkPreview({
  preview,
  learnRule,
  busy,
  failure,
  catalogue,
  labels,
  failureMessages,
  locale,
  onLearnRuleChange,
  onBack,
  onConfirm,
}: {
  preview: MovementBulkResult;
  learnRule: boolean;
  busy: boolean;
  failure: FinancesFailure | null;
  catalogue: LocalizedCatalogue;
  labels: FinancesMovementsLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  onLearnRuleChange: (checked: boolean) => void;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const bulk = labels.bulk;
  const ruleEnabled = bulkRuleCheckboxEnabled(preview);
  return (
    <>
      <p className="app-form-title" data-testid="finances-pwa-bulk-preview-count">
        {fill(bulk.willUpdate, { count: preview.matched_count })}
      </p>
      <FinancesBulkPreviewSample preview={preview} catalogue={catalogue} labels={labels} locale={locale} />
      {preview.truncated ? (
        <p className="app-fin-note">
          {fill(bulk.showing, { shown: preview.sample.length, total: preview.matched_count })}
        </p>
      ) : null}
      <div className="app-fin-field">
        <label className="app-fin-check">
          <input
            type="checkbox"
            data-testid="finances-pwa-bulk-learn-rule"
            checked={learnRule && ruleEnabled}
            disabled={!ruleEnabled || busy}
            onChange={(event) => onLearnRuleChange(event.target.checked)}
          />
          <span>{bulk.learnRule}</span>
        </label>
        {preview.distinct_concepts > 1 ? (
          <p className="app-fin-note" data-testid="finances-pwa-bulk-rule-hint">
            {bulk.learnRuleMultiple}
          </p>
        ) : ruleEnabled ? (
          <p className="app-fin-note" data-testid="finances-pwa-bulk-rule-hint">
            {bulk.learnRuleHint}
          </p>
        ) : null}
      </div>
      {failure ? (
        <div role="alert" className="app-fin-alert" data-testid="finances-pwa-bulk-failure">
          <span className="app-fin-alert-title">{failureLabel(failure, failureMessages)}</span>
          <span className="app-fin-alert-code">{failure.reason ?? failure.code}</span>
        </div>
      ) : null}
      <DialogActions className="app-fin-filter-actions">
        <button
          type="button"
          className="app-btn app-btn--ghost"
          onClick={onBack}
          disabled={busy}
        >
          {bulk.back}
        </button>
        <button
          type="button"
          className="app-btn app-btn--primary"
          data-testid="finances-pwa-bulk-confirm"
          onClick={onConfirm}
          disabled={busy || preview.matched_count === 0}
          aria-busy={busy}
        >
          {busy ? bulk.applying : fill(bulk.apply, { count: preview.matched_count })}
        </button>
      </DialogActions>
    </>
  );
}

/** Mobile sheet for bulk reclassification in the PWA, mirroring the panel flow. */
// eslint-disable-next-line complexity
export function FinancesBulkSheet({
  accountId,
  filters,
  bankAccountId = null,
  catalogue,
  envelopes,
  labels,
  failureMessages,
  locale,
  onCancel,
  onApplied,
}: {
  accountId: string;
  filters: FinancesFilterValues;
  bankAccountId?: string | null;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  labels: FinancesMovementsLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  onCancel: () => void;
  onApplied: (result: MovementBulkResult) => void;
}) {
  const bulk = labels.bulk;
  const classification = labels.classification;
  const [step, setStep] = useState<"changes" | "preview">("changes");
  const [draft, setDraft] = useState<BulkChangeDraft>(emptyBulkChangeDraft);
  const [preview, setPreview] = useState<MovementBulkResult | null>(null);
  const [learnRule, setLearnRule] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const accountEnvelopes = envelopes.filter((envelope) => envelope.account_id === accountId);
  const ruleEnabled = preview ? bulkRuleCheckboxEnabled(preview) : false;

  function updateField<K extends keyof BulkChangeDraft>(field: K, value: BulkChangeDraft[K]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setLocalError(null);
  }

  async function requestPreview() {
    if (busy) return;
    const changes = bulkChangesFromDraft(draft);
    if (!changes) {
      setLocalError(bulk.chooseAtLeastOne);
      return;
    }
    if (!accountId) {
      setLocalError(bulk.chooseGroup);
      return;
    }
    setBusy(true);
    setFailure(null);
    setLocalError(null);
    const result = await requestMovementBulk({
      account_id: accountId,
      filters: movementBulkFilters({ ...filters, bankAccountId }),
      changes,
      dry_run: true,
    });
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    setPreview(result.value);
    setLearnRule(false);
    setStep("preview");
  }

  async function applyChanges() {
    if (busy || !preview) return;
    const changes = bulkChangesFromDraft(draft);
    if (!changes) return;
    setBusy(true);
    setFailure(null);
    const result = await requestMovementBulk({
      account_id: accountId,
      filters: movementBulkFilters({ ...filters, bankAccountId }),
      changes,
      learn_rule: learnRule && ruleEnabled,
    });
    setBusy(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    onApplied(result.value);
  }

  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={bulk.cancel}
        onClick={busy ? undefined : onCancel}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={bulk.title}
        data-testid="finances-pwa-bulk-sheet"
        className="app-sheet-panel app-fin-correction-sheet"
      >
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{bulk.title}</h2>
        <p className="app-fin-note">
          {step === "changes" ? bulk.stepChanges : bulk.stepPreview}
        </p>

        {step === "changes" ? (
          <>
            <p className="app-fin-note">{bulk.intro}</p>
            <div className="app-fin-classification">
              <div className="app-fin-field">
                <label className="app-field-label" htmlFor="finances-pwa-bulk-category">
                  {classification.category}
                </label>
                <select
                  id="finances-pwa-bulk-category"
                  className="app-input app-fin-select"
                  value={draft.category_key}
                  onChange={(event) => updateField("category_key", event.target.value)}
                >
                  <option value="">{bulk.leaveUnchanged}</option>
                  {catalogue.groups.map((group) => {
                    const leaves = catalogue.leaves.filter((leaf) => leaf.group_key === group.key);
                    if (leaves.length === 0) return null;
                    return (
                      <optgroup key={group.key} label={group.label}>
                        {leaves.map((leaf) => (
                          <option key={leaf.key} value={leaf.key}>
                            {leaf.label}
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </div>

              <div className="app-fin-field-row">
                <div className="app-fin-field">
                  <label className="app-field-label" htmlFor="finances-pwa-bulk-envelope">
                    {classification.envelope}
                  </label>
                  <select
                    id="finances-pwa-bulk-envelope"
                    className="app-input app-fin-select"
                    value={draft.envelope_id}
                    onChange={(event) => updateField("envelope_id", event.target.value)}
                  >
                    <option value="">{bulk.leaveUnchanged}</option>
                    <option value={BULK_ENVELOPE_NONE}>{classification.noEnvelope}</option>
                    {accountEnvelopes.map((envelope) => (
                      <option key={envelope.id} value={envelope.id}>
                        {envelope.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="app-fin-field">
                  <label className="app-field-label" htmlFor="finances-pwa-bulk-beneficiary">
                    {classification.beneficiary}
                  </label>
                  <select
                    id="finances-pwa-bulk-beneficiary"
                    className="app-input app-fin-select"
                    value={draft.beneficiary}
                    onChange={(event) => updateField("beneficiary", event.target.value)}
                  >
                    <option value="">{bulk.leaveUnchanged}</option>
                    {["me", "partner", "children", "household", "others"].map((value) => (
                      <option key={value} value={value}>
                        {classification.beneficiaryOption[value] ?? value}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="app-fin-field-row app-fin-field-row--grid">
                {ATTRIBUTE_FIELDS.filter((entry) => entry.field !== "beneficiary").map((entry) => (
                  <div key={entry.field} className="app-fin-field">
                    <label className="app-field-label" htmlFor={`finances-pwa-bulk-${entry.field}`}>
                      {classification[entry.labelKey]}
                    </label>
                    <select
                      id={`finances-pwa-bulk-${entry.field}`}
                      className="app-input app-fin-select"
                      value={draft[entry.field]}
                      onChange={(event) => updateField(entry.field, event.target.value)}
                    >
                      <option value="">{bulk.leaveUnchanged}</option>
                      {entry.values.map((value) => (
                        <option key={value} value={value}>
                          {classification[entry.optionKey][value] ?? value}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            </div>
            <p className="app-fin-note">
              {labels.correctionNote}
            </p>
            {localError ? (
              <p role="alert" className="app-fin-alert" data-testid="finances-pwa-bulk-error">
                <span className="app-fin-alert-title">{localError}</span>
              </p>
            ) : null}
            {failure ? (
              <div role="alert" className="app-fin-alert" data-testid="finances-pwa-bulk-failure">
                <span className="app-fin-alert-title">{failureLabel(failure, failureMessages)}</span>
                <span className="app-fin-alert-code">{failure.reason ?? failure.code}</span>
              </div>
            ) : null}
            <DialogActions className="app-fin-filter-actions">
              <button
                type="button"
                className="app-btn app-btn--text"
                onClick={onCancel}
                disabled={busy}
              >
                {bulk.cancel}
              </button>
              <button
                type="button"
                className="app-btn app-btn--primary"
                data-testid="finances-pwa-bulk-preview"
                onClick={() => void requestPreview()}
                disabled={busy}
                aria-busy={busy}
              >
                {busy ? bulk.previewing : bulk.preview}
              </button>
            </DialogActions>
          </>
        ) : preview ? (
          <FinancesBulkPreview
            preview={preview}
            learnRule={learnRule}
            busy={busy}
            failure={failure}
            catalogue={catalogue}
            labels={labels}
            failureMessages={failureMessages}
            locale={locale}
            onLearnRuleChange={setLearnRule}
            onBack={() => {
              setStep("changes");
              setFailure(null);
            }}
            onConfirm={() => void applyChanges()}
          />
        ) : null}
      </div>
    </div>
  );
}
