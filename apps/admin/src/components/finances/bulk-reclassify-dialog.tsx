"use client";

import { useMemo, useState } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { EnvelopeOption } from "@027apps/finances/movements.js";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import {
  BULK_ENVELOPE_NONE,
  bulkChangesFromDraft,
  bulkRuleCheckboxEnabled,
  emptyBulkChangeDraft,
  movementBulkFilters,
  type BulkChangeDraft,
  type BulkFilterSource,
} from "@/lib/finances-bulk";
import {
  requestMovementBulk,
  type FinancesFailure,
  type MovementBulkResult,
} from "@/lib/finances-client";
import { FailureAlert } from "@/components/finances/import-review";
import { CategoryIcon } from "@/components/finances/category-icon";
import { categoryLabel } from "@/components/finances/classification-fields";
import { financesCategoryLookup } from "@/lib/finances-category";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/ui/form";
import { Select } from "@/components/ui/select";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface BulkAccountOption {
  id: string;
  name: string;
  role: "owner" | "member" | "viewer";
}

const VALUE_KEYS: Readonly<Record<string, string>> = {
  one_off: "Regular expense",
  subscription: "Subscription",
  refund: "Refund",
  fee: "Fee",
  transfer: "Transfer",
  yes: "Yes",
  no: "No",
  fixed: "Fixed",
  variable: "Variable",
  me: "Me",
  partner: "Partner",
  children: "Children",
  household: "Household",
  others: "Others",
  pending: "Pending",
};

function valueLabel(value: string, tr: Translate): string {
  const key = VALUE_KEYS[value];
  return key ? tr(key) : value;
}

function categoryOptionLabel(key: string, catalogue: LocalizedCatalogue, tr: Translate): string {
  const selected = financesCategoryLookup(key, catalogue);
  const leaf = categoryLabel(key, catalogue, tr);
  return selected ? `${selected.group.label} › ${leaf}` : leaf;
}

export function BulkPreviewContent({
  preview,
  learnRule,
  busy,
  failure,
  catalogue,
  messages,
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
  messages: TranslationMap;
  locale: Locale;
  onLearnRuleChange: (checked: boolean) => void;
  onBack: () => void;
  onConfirm: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const ruleEnabled = bulkRuleCheckboxEnabled(preview);
  return (
    <>
      <p className="text-sm font-semibold" data-testid="finances-bulk-preview-count">
        {tr("{count} movements will be updated", { count: preview.matched_count })}
      </p>
      {preview.matched_count === 0 ? (
        <p role="status" className="text-xs text-muted-foreground" data-testid="finances-bulk-zero">
          {tr("No movements match these filters.")}
        </p>
      ) : (
        <ul
          className="flex max-h-56 flex-col gap-1 overflow-y-auto rounded-control border border-border p-2 text-xs"
          data-testid="finances-bulk-sample"
        >
          {preview.sample.map((entry) => {
            const selected = financesCategoryLookup(entry.category_key, catalogue);
            return (
              <li key={entry.id} className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{entry.concept}</span>
                <span className="text-muted-foreground">
                  {formatCalendarDate(entry.occurred_on, locale)} ·{" "}
                  {formatMoney(entry.amount_minor, entry.currency, locale)}
                </span>
                <span className="flex items-center gap-1 text-muted-foreground">
                  {selected ? (
                    <CategoryIcon
                      icon={selected.leaf.icon}
                      colorSlot={selected.group.color_slot}
                      size={18}
                      iconSize={11}
                    />
                  ) : null}
                  {categoryOptionLabel(entry.category_key, catalogue, tr)}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {preview.truncated ? (
        <p className="text-[11px] text-muted-foreground">
          {tr("Showing {shown} of {total}", {
            shown: preview.sample.length,
            total: preview.matched_count,
          })}
        </p>
      ) : null}
      <div className="flex flex-col gap-1 rounded-control border border-border p-3">
        <label className="flex min-h-9 items-center gap-2 text-xs font-semibold">
          <input
            type="checkbox"
            className="h-4 w-4"
            data-testid="finances-bulk-learn-rule"
            checked={learnRule && ruleEnabled}
            disabled={!ruleEnabled || busy}
            onChange={(event) => onLearnRuleChange(event.target.checked)}
          />
          <span>{tr("Also update this merchant's rule")}</span>
        </label>
        {preview.distinct_concepts > 1 ? (
          <p className="text-[11px] text-muted-foreground" data-testid="finances-bulk-rule-hint">
            {tr("The filtered movements have several concepts; narrow the filter to one merchant to update its rule")}
          </p>
        ) : ruleEnabled ? (
          <p className="text-[11px] text-muted-foreground" data-testid="finances-bulk-rule-hint">
            {tr("The rule will apply to all movements with this concept and future imports.")}
          </p>
        ) : null}
      </div>
      {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          onClick={onBack}
          disabled={busy}
        >
          {tr("Back")}
        </Button>
        <Button
          type="button"
          className="min-h-11"
          data-testid="finances-bulk-confirm"
          onClick={onConfirm}
          disabled={busy || preview.matched_count === 0}
          aria-busy={busy}
        >
          {busy
            ? tr("Applying…")
            : tr("Apply to {count} movements", { count: preview.matched_count })}
        </Button>
      </div>
    </>
  );
}

/**
 * Bulk reclassification dialog content shared shape for the panel: step 1
 * chooses a partial classification patch (leaving fields unchanged is allowed),
 * step 2 previews the affected count/sample via `dry_run` and confirms. The
 * server remains the authority for validation, role checks, preview, auditing
 * and the optional single-concept rule update.
 */
export function BulkReclassifyPanel({
  accounts,
  initialAccountId,
  filters,
  catalogue,
  envelopes,
  messages,
  locale,
  onCancel,
  onApplied,
}: {
  accounts: readonly BulkAccountOption[];
  initialAccountId: string;
  filters: BulkFilterSource;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  messages: TranslationMap;
  locale: Locale;
  onCancel: () => void;
  onApplied: (result: MovementBulkResult) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [accountId, setAccountId] = useState(
    () => initialAccountId || accounts[0]?.id || "",
  );
  const [step, setStep] = useState<"changes" | "preview">("changes");
  const [draft, setDraft] = useState<BulkChangeDraft>(emptyBulkChangeDraft);
  const [preview, setPreview] = useState<MovementBulkResult | null>(null);
  const [learnRule, setLearnRule] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);

  const accountEnvelopes = useMemo(
    () => envelopes.filter((envelope) => envelope.account_id === accountId),
    [envelopes, accountId],
  );
  const domains = catalogue.attribute_domains;

  function updateField<K extends keyof BulkChangeDraft>(field: K, value: BulkChangeDraft[K]) {
    setDraft((current) => ({ ...current, [field]: value }));
    setLocalError(null);
  }

  async function requestPreview() {
    if (busy) return;
    const changes = bulkChangesFromDraft(draft);
    if (!changes) {
      setLocalError(tr("Choose at least one field to change."));
      return;
    }
    if (!accountId) {
      setLocalError(tr("Choose a group to update."));
      return;
    }
    setBusy(true);
    setFailure(null);
    setLocalError(null);
    const result = await requestMovementBulk({
      account_id: accountId,
      filters: movementBulkFilters(filters),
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
    const ruleEnabled = bulkRuleCheckboxEnabled(preview);
    setBusy(true);
    setFailure(null);
    const result = await requestMovementBulk({
      account_id: accountId,
      filters: movementBulkFilters(filters),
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
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 id="finances-bulk-title" className="text-sm font-bold">
          {tr("Bulk reclassification")}
        </h2>
        <p className="text-[11px] text-muted-foreground">
          {step === "changes"
            ? tr("Step 1 of 2 · Choose changes")
            : tr("Step 2 of 2 · Preview")}
        </p>
      </header>

      {step === "changes" ? (
        <>
          <p className="text-xs text-muted-foreground">
            {tr("Apply this classification only to the movements matching the current filters. Fields you leave unchanged keep their value.")}
          </p>
          {accounts.length > 1 ? (
            <FormField id="finances-bulk-account" label={tr("Group")}>
              <Select
                id="finances-bulk-account"
                value={accountId}
                onChange={(event) => {
                  setAccountId(event.target.value);
                  setPreview(null);
                  setStep("changes");
                  setLearnRule(false);
                  setFailure(null);
                }}
              >
                {accounts.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.name}
                  </option>
                ))}
              </Select>
            </FormField>
          ) : null}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField id="finances-bulk-category" label={tr("Category")}>
              <Select
                id="finances-bulk-category"
                value={draft.category_key}
                onChange={(event) => updateField("category_key", event.target.value)}
              >
                <option value="">{tr("Leave unchanged")}</option>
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
              </Select>
            </FormField>
            <FormField id="finances-bulk-envelope" label={tr("Envelope")}>
              <Select
                id="finances-bulk-envelope"
                value={draft.envelope_id}
                onChange={(event) => updateField("envelope_id", event.target.value)}
              >
                <option value="">{tr("Leave unchanged")}</option>
                <option value={BULK_ENVELOPE_NONE}>{tr("No envelope")}</option>
                {accountEnvelopes.map((envelope) => (
                  <option key={envelope.id} value={envelope.id}>
                    {envelope.name}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="finances-bulk-nature" label={tr("Nature")}>
              <Select
                id="finances-bulk-nature"
                value={draft.nature}
                onChange={(event) => updateField("nature", event.target.value)}
              >
                <option value="">{tr("Leave unchanged")}</option>
                {domains.nature.map((value) => (
                  <option key={value} value={value}>
                    {valueLabel(value, tr)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="finances-bulk-recurring" label={tr("Recurring")}>
              <Select
                id="finances-bulk-recurring"
                value={draft.recurring}
                onChange={(event) => updateField("recurring", event.target.value)}
              >
                <option value="">{tr("Leave unchanged")}</option>
                {domains.recurring.map((value) => (
                  <option key={value} value={value}>
                    {valueLabel(value, tr)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="finances-bulk-cost-type" label={tr("Cost type")}>
              <Select
                id="finances-bulk-cost-type"
                value={draft.cost_type}
                onChange={(event) => updateField("cost_type", event.target.value)}
              >
                <option value="">{tr("Leave unchanged")}</option>
                {domains.cost_type.map((value) => (
                  <option key={value} value={value}>
                    {valueLabel(value, tr)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="finances-bulk-beneficiary" label={tr("Beneficiary")}>
              <Select
                id="finances-bulk-beneficiary"
                value={draft.beneficiary}
                onChange={(event) => updateField("beneficiary", event.target.value)}
              >
                <option value="">{tr("Leave unchanged")}</option>
                {domains.beneficiary.map((value) => (
                  <option key={value} value={value}>
                    {valueLabel(value, tr)}
                  </option>
                ))}
              </Select>
            </FormField>
            <FormField id="finances-bulk-reimbursable" label={tr("Reimbursable")}>
              <Select
                id="finances-bulk-reimbursable"
                value={draft.reimbursable}
                onChange={(event) => updateField("reimbursable", event.target.value)}
              >
                <option value="">{tr("Leave unchanged")}</option>
                {domains.reimbursable.map((value) => (
                  <option key={value} value={value}>
                    {valueLabel(value, tr)}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {tr("Only the category, attributes and envelope change. Each corrected movement gets an audited decision.")}
          </p>
          {localError ? (
            <p role="alert" className="text-xs font-semibold text-destructive" data-testid="finances-bulk-error">
              {localError}
            </p>
          ) : null}
          {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={onCancel}
              disabled={busy}
            >
              {tr("Cancel")}
            </Button>
            <Button
              type="button"
              className="min-h-11"
              data-testid="finances-bulk-preview"
              onClick={() => void requestPreview()}
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? tr("Loading preview…") : tr("Preview changes")}
            </Button>
          </div>
        </>
      ) : preview ? (
        <BulkPreviewContent
          preview={preview}
          learnRule={learnRule}
          busy={busy}
          failure={failure}
          catalogue={catalogue}
          messages={messages}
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
  );
}
