"use client";

import { useEffect, useRef, useState } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type {
  EnvelopeOption,
  MovementView,
} from "@027apps/finances/movements.js";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import {
  freshIdempotencyKey,
  requestMovementCorrection,
  type FinancesFailure,
  type MovementCorrectionPayload,
} from "@/lib/finances-client";
import { failureLabel } from "@/lib/finances-errors";
import { Badge } from "@/components/ui/badge";
import { CategoryIcon } from "@/components/finances/category-icon";
import { normalizeClassificationCoherence } from "@027apps/finances/domain/coherence.js";
import { FinancesClassificationChips } from "@/components/finances/classification-chips";
import { financesClassificationLabels } from "@/lib/app/finances-labels";
import { financesCategoryLookup } from "@/lib/finances-category";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import {
  ClassificationFields,
  attributeSummary,
  categoryLabel,
  type ClassificationPatch,
} from "@/components/finances/classification-fields";
import { DialogActions } from "@/components/ui/action-dock";

type Translate = (text: string, params?: Record<string, string | number>) => string;

/** The seven classification fields a correction may carry; nothing else. */
export function movementPatch(movement: MovementView): MovementCorrectionPayload {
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

function MovementRowView({
  movement,
  catalogue,
  envelopes,
  messages,
  locale,
  onEdit,
}: {
  movement: MovementView;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  messages: TranslationMap;
  locale: Locale;
  onEdit: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const envelope = envelopes.find((entry) => entry.id === movement.envelope_id) ?? null;
  return (
    <tr data-testid={`movement-row-${movement.id}`} className="block border-b border-border py-3 sm:table-row sm:border-0">
      <td className="block py-1 sm:table-cell sm:border-b sm:border-border sm:px-2 sm:py-2">
        <span className="mr-2 text-[11px] font-semibold uppercase text-muted-foreground sm:hidden">
          {tr("Date")}
        </span>
        {formatCalendarDate(movement.occurred_on, locale)}
      </td>
      <td className="block py-1 sm:table-cell sm:border-b sm:border-border sm:px-2 sm:py-2">
        <span className="mr-2 text-[11px] font-semibold uppercase text-muted-foreground sm:hidden">
          {tr("Concept")}
        </span>
        <span className="font-semibold">{movement.concept}</span>
      </td>
      <td className="block py-1 font-mono tabular-nums sm:table-cell sm:border-b sm:border-border sm:px-2 sm:py-2">
        <span className="mr-2 font-sans text-[11px] font-semibold uppercase text-muted-foreground sm:hidden">
          {tr("Amount")}
        </span>
        {formatMoney(movement.amount_minor, movement.currency, locale)}
      </td>
      <td className="block py-1 sm:table-cell sm:border-b sm:border-border sm:px-2 sm:py-2">
        <span className="mr-2 text-[11px] font-semibold uppercase text-muted-foreground sm:hidden">
          {tr("Category")}
        </span>
        <div className="flex flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5 font-semibold">
            {(() => {
              const selected = financesCategoryLookup(movement.category_key, catalogue);
              return selected ? (
                <CategoryIcon
                  icon={selected.leaf.icon}
                  colorSlot={selected.group.color_slot}
                  size={22}
                  iconSize={13}
                  testId={`movements-list-category-icon-${movement.id}`}
                />
              ) : null;
            })()}
            <span>{categoryLabel(movement.category_key, catalogue, tr)}</span>
          </span>
          <span className="text-[11px] text-muted-foreground">
            {attributeSummary(movement, tr)}
          </span>
        </div>
      </td>
      <td className="block py-1 sm:table-cell sm:border-b sm:border-border sm:px-2 sm:py-2">
        <span className="mr-2 text-[11px] font-semibold uppercase text-muted-foreground sm:hidden">
          {tr("Envelope")}
        </span>
        {envelope ? envelope.name : tr("No envelope")}
      </td>
      <td className="block py-1 sm:table-cell sm:border-b sm:border-border sm:px-2 sm:py-2">
        <Button
          type="button"
          variant="secondary"
          className="min-h-11"
          data-testid={`movement-edit-${movement.id}`}
          onClick={onEdit}
        >
          {tr("Edit")}
        </Button>
      </td>
    </tr>
  );
}

function EditDialogBody({
  movement,
  catalogue,
  envelopes,
  messages,
  locale,
  saving,
  failure,
  onChange,
  onCancel,
  onSave,
}: {
  movement: MovementView;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  messages: TranslationMap;
  locale: Locale;
  saving: boolean;
  failure: FinancesFailure | null;
  onChange: (patch: ClassificationPatch) => void;
  onCancel: () => void;
  onSave: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const labels = financesClassificationLabels(tr);
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 id="finances-edit-movement-title" className="text-sm font-bold">
          {tr("Correct movement")}
        </h2>
        <p className="text-xs text-muted-foreground">
          {movement.concept} · {formatCalendarDate(movement.occurred_on, locale)} ·{" "}
          {formatMoney(movement.amount_minor, movement.currency, locale)}
        </p>
        <p className="text-[11px] text-muted-foreground">
          {tr("Only the category, attributes and envelope change. The correction is recorded.")}
        </p>
      </header>
      <FinancesClassificationChips
        value={movement}
        catalogue={catalogue}
        labels={labels}
        envelopes={envelopes}
        variant="panel"
        testIdPrefix="finances-movement-edit-classification"
      />
      <ClassificationFields
        idPrefix={`movement-${movement.id}`}
        value={movement}
        catalogue={catalogue}
        envelopes={envelopes}
        messages={messages}
        onChange={onChange}
      />
      {failure ? (
        <div
          role="alert"
          className="flex flex-col gap-1 rounded-control border border-destructive bg-destructive/10 px-3 py-2 text-xs text-destructive"
        >
          <span className="font-semibold">{failureLabel(failure, messages)}</span>
          <span className="text-[11px] text-muted-foreground">
            {failure.reason ?? failure.code}
          </span>
        </div>
      ) : null}
      <DialogActions>
        <Button type="button" variant="ghost" className="min-h-11" onClick={onCancel} disabled={saving}>
          {tr("Cancel")}
        </Button>
        <Button type="button" className="min-h-11" onClick={onSave} disabled={saving} aria-busy={saving}>
          {saving ? tr("Saving…") : tr("Save changes")}
        </Button>
      </DialogActions>
    </div>
  );
}

function reimbursableAfterCategory(
  category: string,
  current: MovementView["reimbursable"],
): MovementView["reimbursable"] {
  if (category.startsWith("trabajo.")) return current;
  if (current === "yes" || current === "pending") return "no";
  return current;
}

function applyCategoryPatch(next: MovementView, category: string): MovementView {
  next.category_key = category;
  if (category === "internal.transfer") next.nature = "transfer";
  next.reimbursable = reimbursableAfterCategory(category, next.reimbursable);
  return next;
}

function applyMovementPatch(current: MovementView, patch: ClassificationPatch): MovementView {
  const next: MovementView = { ...current };
  if (patch.category_key) applyCategoryPatch(next, patch.category_key);
  if (patch.nature) next.nature = patch.nature;
  if (patch.recurring) next.recurring = patch.recurring;
  if (patch.cost_type) next.cost_type = patch.cost_type;
  if (patch.beneficiary) next.beneficiary = patch.beneficiary;
  if (patch.reimbursable) next.reimbursable = patch.reimbursable;
  if (patch.envelope_id !== undefined) next.envelope_id = patch.envelope_id;
  return normalizeClassificationCoherence(next);
}

export interface MovementsListProps {
  initialMovements: MovementView[];
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  messages: TranslationMap;
  locale: Locale;
}

/**
 * The movements list inside the import screen, with the small correction
 * dialog for an already confirmed movement. The dialog patches only the
 * classification and replaces the updated row in place.
 */
export function MovementsList({
  initialMovements,
  catalogue,
  envelopes,
  messages,
  locale,
}: MovementsListProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const [rows, setRows] = useState<MovementView[]>(initialMovements);
  const [editing, setEditing] = useState<MovementView | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (editing && !element.open) element.showModal();
    if (!editing && element.open) element.close();
  }, [editing]);

  function openEdit(movement: MovementView) {
    setFailure(null);
    setEditing(movement);
  }

  function closeEdit() {
    if (saving) return;
    setEditing(null);
    setFailure(null);
  }

  function changeField(patch: ClassificationPatch) {
    setEditing((current) => (current ? applyMovementPatch(current, patch) : current));
  }

  async function save() {
    if (!editing || saving) return;
    setSaving(true);
    setFailure(null);
    const result = await requestMovementCorrection(
      editing.id,
      movementPatch(editing),
      freshIdempotencyKey(),
    );
    setSaving(false);
    if (!result.ok) {
      setFailure(result.failure);
      return;
    }
    const updated = result.value;
    setRows((current) => current.map((row) => (row.id === updated.id ? updated : row)));
    setEditing(null);
  }

  return (
    <section
      id="movements"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold">{tr("Movements")}</h2>
        <Badge variant="neutral">{rows.length}</Badge>
      </div>
      {rows.length === 0 ? (
        <p className="text-xs text-muted-foreground">{tr("No confirmed movements yet.")}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="block w-full border-collapse text-left text-xs sm:table">
            <thead className="hidden text-[11px] uppercase text-muted-foreground sm:table-header-group">
              <tr>
                <th scope="col" className="px-2 py-2">{tr("Date")}</th>
                <th scope="col" className="px-2 py-2">{tr("Concept")}</th>
                <th scope="col" className="px-2 py-2">{tr("Amount")}</th>
                <th scope="col" className="px-2 py-2">{tr("Category")}</th>
                <th scope="col" className="px-2 py-2">{tr("Envelope")}</th>
                <th scope="col" className="px-2 py-2">{tr("Actions")}</th>
              </tr>
            </thead>
            <tbody className="block sm:table-row-group">
              {rows.map((movement) => (
                <MovementRowView
                  key={movement.id}
                  movement={movement}
                  catalogue={catalogue}
                  envelopes={envelopes}
                  messages={messages}
                  locale={locale}
                  onEdit={() => openEdit(movement)}
                />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Dialog
        ref={dialog}
        labelledBy="finances-edit-movement-title"
        onCancel={(event) => {
          event.preventDefault();
          closeEdit();
        }}
        onBackdropClick={closeEdit}
      >
        {editing ? (
          <EditDialogBody
            movement={editing}
            catalogue={catalogue}
            envelopes={envelopes.filter((entry) => entry.account_id === editing.account_id)}
            messages={messages}
            locale={locale}
            saving={saving}
            failure={failure}
            onChange={changeField}
            onCancel={closeEdit}
            onSave={() => void save()}
          />
        ) : null}
      </Dialog>
    </section>
  );
}
