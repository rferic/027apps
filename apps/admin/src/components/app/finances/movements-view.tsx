"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import { CategoryIcon } from "@/components/finances/category-icon";
import { financesCategoryLookup } from "@/lib/finances-category";
import type {
  EnvelopeOption,
  MovementView,
} from "@027apps/finances/movements.js";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import {
  financesAttributeSummary,
  financesCategoryLabel,
} from "@/lib/app/finances-format";
import type {
  FinancesMovementsLabels,
} from "@/lib/app/finances-labels";
import { failureLabel } from "@/lib/finances-errors";
import {
  freshIdempotencyKey,
  requestMovementCorrection,
  type FinancesFailure,
  type MovementCorrectionPayload,
} from "@/lib/finances-client";
import { emptyFinancesFilters, type FinancesFilterValues } from "@/lib/app/finances-filters";
import {
  FinancesClassificationFields,
  applyFinancesClassificationPatch,
  type FinancesClassificationPatch,
} from "./classification-fields";
import { FinancesBulkSheet } from "./bulk-sheet";
import { DialogActions } from "@/components/ui/action-dock";

function correctionPayload(movement: MovementView): MovementCorrectionPayload {
  return {
    category_key: movement.category_key,
    nature: movement.nature,
    recurring: movement.recurring,
    cost_type: movement.cost_type,
    beneficiary: movement.beneficiary,
    reimbursable: movement.reimbursable,
    envelope_id: movement.envelope_id,
  };
}

function MovementCard({
  movement,
  catalogue,
  envelopes,
  labels,
  locale,
  writable,
  onEdit,
}: {
  movement: MovementView;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  labels: FinancesMovementsLabels;
  locale: Locale;
  writable: boolean;
  onEdit: () => void;
}) {
  const envelope = envelopes.find((entry) => entry.id === movement.envelope_id) ?? null;
  const amountClass =
    movement.amount_minor > 0 ? "app-fin-amount app-fin-amount--positive" : "app-fin-amount";
  return (
    <li data-testid={`movement-row-${movement.id}`} className="app-fin-movement">
      <div className="app-fin-movement-head">
        <div className="app-fin-movement-main">
          <div className="app-fin-movement-top">
            <span className="app-fin-date">{formatCalendarDate(movement.occurred_on, locale)}</span>
            <span className="app-fin-concept">{movement.concept}</span>
          </div>
          <div className="app-fin-movement-meta">
            <span className="app-fin-category-inline">
              {(() => {
                const selected = financesCategoryLookup(movement.category_key, catalogue);
                return selected ? (
                  <CategoryIcon
                    icon={selected.leaf.icon}
                    colorSlot={selected.group.color_slot}
                    size={20}
                    iconSize={12}
                    testId={`finances-pwa-movement-icon-${movement.id}`}
                  />
                ) : null;
              })()}
              <span>
                {financesCategoryLabel(movement.category_key, catalogue, labels.classification)}
                {" · "}
                {envelope ? envelope.name : labels.classification.noEnvelope}
              </span>
            </span>
            <span>{financesAttributeSummary(movement, labels.classification)}</span>
          </div>
        </div>
        <div className="app-fin-movement-right">
          <span className={amountClass}>
            {formatMoney(movement.amount_minor, movement.currency, locale)}
          </span>
          {writable ? (
            <button
              type="button"
              className="app-fin-link-button"
              data-testid={`movement-edit-${movement.id}`}
              onClick={onEdit}
            >
              {labels.edit}
            </button>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function CorrectionSheet({
  movement,
  catalogue,
  envelopes,
  labels,
  failureMessages,
  locale,
  saving,
  failure,
  onChange,
  onCancel,
  onSave,
}: {
  movement: MovementView;
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  labels: FinancesMovementsLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  saving: boolean;
  failure: FinancesFailure | null;
  onChange: (patch: FinancesClassificationPatch) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={labels.cancel}
        onClick={saving ? undefined : onCancel}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={labels.correctMovement}
        className="app-sheet-panel app-fin-correction-sheet"
      >
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{labels.correctMovement}</h2>
        <p className="app-fin-note">
          {movement.concept} · {formatCalendarDate(movement.occurred_on, locale)} ·{" "}
          {formatMoney(movement.amount_minor, movement.currency, locale)}
        </p>
        <p className="app-fin-note">{labels.correctionNote}</p>
        <FinancesClassificationFields
          idPrefix={`movement-${movement.id}`}
          value={movement}
          catalogue={catalogue}
          envelopes={envelopes}
          labels={labels.classification}
          onChange={onChange}
        />
        {failure ? (
          <div role="alert" className="app-fin-alert">
            <span className="app-fin-alert-title">{failureLabel(failure, failureMessages)}</span>
            <span className="app-fin-alert-code">{failure.reason ?? failure.code}</span>
          </div>
        ) : null}
        <DialogActions className="app-fin-filter-actions">
          <button
            type="button"
            className="app-btn app-btn--text"
            onClick={onCancel}
            disabled={saving}
          >
            {labels.cancel}
          </button>
          <button
            type="button"
            className="app-btn app-btn--primary"
            onClick={onSave}
            disabled={saving}
            aria-busy={saving}
          >
            {saving ? labels.saving : labels.saveChanges}
          </button>
        </DialogActions>
      </div>
    </div>
  );
}

function FinancesBulkBar({
  writable,
  labels,
  notice,
  onOpen,
}: {
  writable: boolean;
  labels: FinancesMovementsLabels;
  notice: string | null;
  onOpen: () => void;
}) {
  if (!writable && !notice) return null;
  return (
    <>
      {writable ? (
        <div className="app-fin-actions">
          <button
            type="button"
            className="app-btn app-btn--primary"
            data-testid="finances-pwa-open-bulk"
            aria-label={labels.bulk.actionAria}
            onClick={onOpen}
          >
            {labels.bulk.action}
          </button>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="app-fin-note" data-testid="finances-pwa-bulk-notice">
          {notice}
        </p>
      ) : null}
    </>
  );
}

/** Confirmed movements of one account, with the audited correction sheet. */
export function FinancesMovementsView({
  initialMovements,
  catalogue,
  envelopes,
  labels,
  failureMessages,
  locale,
  writable,
  filters = emptyFinancesFilters(),
  accountId = initialMovements[0]?.account_id ?? "",
  bankAccountId = null,
}: {
  initialMovements: readonly MovementView[];
  catalogue: LocalizedCatalogue;
  envelopes: readonly EnvelopeOption[];
  labels: FinancesMovementsLabels;
  failureMessages: TranslationMap;
  locale: Locale;
  writable: boolean;
  filters?: FinancesFilterValues;
  accountId?: string;
  bankAccountId?: string | null;
}) {
  const router = useRouter();
  const [overrides, setOverrides] = useState<Record<string, MovementView>>({});
  const rows = initialMovements.map((row) => overrides[row.id] ?? row);
  const [editing, setEditing] = useState<MovementView | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  function bulkAppliedNotice(result: {
    matched_count: number;
    updated_count: number;
    rule_updated: boolean;
  }): string {
    if (result.matched_count === 0) return labels.bulk.noMatches;
    const base = t(labels.bulk.updatedCount, null, { count: result.updated_count });
    return result.rule_updated ? `${base} ${labels.bulk.ruleUpdated}` : base;
  }

  function openEdit(movement: MovementView): void {
    setFailure(null);
    setEditing(movement);
  }

  function closeEdit(): void {
    if (saving) return;
    setEditing(null);
    setFailure(null);
  }

  function changeField(patch: FinancesClassificationPatch): void {
    setEditing((current) =>
      current ? applyFinancesClassificationPatch(current, patch) : current,
    );
  }

  async function save(): Promise<void> {
    if (!editing || saving) return;
    setSaving(true);
    setFailure(null);
    const result = await requestMovementCorrection(
      editing.id,
      correctionPayload(editing),
      freshIdempotencyKey(),
    );
    setSaving(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    const updated = result.value;
    setOverrides((current) => ({ ...current, [updated.id]: updated }));
    setEditing(null);
  }

  return (
    <section className="app-fin-card app-fin-movements">
      <FinancesBulkBar
        writable={writable}
        labels={labels}
        notice={notice}
        onOpen={() => {
          setNotice(null);
          setBulkOpen(true);
        }}
      />
      {rows.length === 0 ? (
        <p className="app-fin-empty">{labels.noMovements}</p>
      ) : (
        <ul role="list" className="app-fin-movement-list">
          {rows.map((movement) => (
            <MovementCard
              key={movement.id}
              movement={movement}
              catalogue={catalogue}
              envelopes={envelopes}
              labels={labels}
              locale={locale}
              writable={writable}
              onEdit={() => openEdit(movement)}
            />
          ))}
        </ul>
      )}
      {!writable ? <p className="app-fin-note">{labels.viewerReadOnly}</p> : null}
      {editing ? (
        <CorrectionSheet
          movement={editing}
          catalogue={catalogue}
          envelopes={envelopes}
          labels={labels}
          failureMessages={failureMessages}
          locale={locale}
          saving={saving}
          failure={failure}
          onChange={changeField}
          onCancel={closeEdit}
          onSave={() => void save()}
        />
      ) : null}
      {bulkOpen ? (
        <FinancesBulkSheet
          accountId={accountId}
          filters={filters}
          bankAccountId={bankAccountId}
          catalogue={catalogue}
          envelopes={envelopes}
          labels={labels}
          failureMessages={failureMessages}
          locale={locale}
          onCancel={() => setBulkOpen(false)}
          onApplied={(result) => {
            setBulkOpen(false);
            setOverrides({});
            setNotice(bulkAppliedNotice(result));
            router.refresh();
          }}
        />
      ) : null}
    </section>
  );
}
