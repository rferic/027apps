"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type {
  EnvelopeOption,
  MovementCurrencyTotal,
  MovementView,
} from "@027apps/finances/movements.js";
import { formatCalendarDate, formatMoney } from "@/lib/app/format";
import {
  freshIdempotencyKey,
  requestMovementCorrection,
  type FinancesFailure,
} from "@/lib/finances-client";
import { FailureAlert } from "@/components/finances/import-review";
import { movementPatch } from "@/components/finances/movements-list";
import { BulkReclassifyPanel } from "@/components/finances/bulk-reclassify-dialog";
import { bulkSuccessNotice } from "@/lib/finances-bulk";
import {
  ClassificationFields,
  attributeSummary,
  categoryLabel,
  type ClassificationPatch,
} from "@/components/finances/classification-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { FormField, inputClass } from "@/components/ui/form";
import { Select } from "@/components/ui/select";
import { CategoryIcon } from "@/components/finances/category-icon";
import { DateRangePicker } from "@/components/finances/date-range-picker";
import { normalizeClassificationCoherence } from "@027apps/finances/domain/coherence.js";
import { financesCategoryLookup } from "@/lib/finances-category";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface FinancesMovementFiltersState {
  from: string | null;
  to: string | null;
  concept: string | null;
  categories: string[];
  nature: string | null;
  recurring: string | null;
  cost_type: string | null;
  beneficiary: string | null;
  reimbursable: string | null;
  envelope: string | null;
}

export interface FinancesMovementsScreenProps {
  movements: MovementView[];
  total: number;
  totals: MovementCurrencyTotal[];
  page: number;
  pages: number;
  filters: FinancesMovementFiltersState;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  bankAccounts: Record<string, { name: string; account: string }>;
  messages: TranslationMap;
  locale: Locale;
  /** Groups the caller belongs to, with their role; bulk stays hidden for a viewer. */
  accounts?: readonly { id: string; name: string; role: "owner" | "member" | "viewer" }[];
  /** Selected group; query links keep it as `account`. */
  accountId?: string | null;
  /** Selected bank account; query links keep it as `bank_account`. */
  bankAccountId?: string | null;
}

const BASE_HREF = "/panel/finances/movements";

function cleanConcept(value: string | null): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

function cleanFilters(filters: FinancesMovementFiltersState): FinancesMovementFiltersState {
  return {
    from: filters.from || null,
    to: filters.to || null,
    concept: cleanConcept(filters.concept),
    categories: [...new Set(filters.categories.filter((key) => key !== ""))],
    nature: filters.nature || null,
    recurring: filters.recurring || null,
    cost_type: filters.cost_type || null,
    beneficiary: filters.beneficiary || null,
    reimbursable: filters.reimbursable || null,
    envelope: filters.envelope || null,
  };
}

// Building the URL from every optional filter is a flat chain of guards.
// eslint-disable-next-line complexity
export function movementsQueryString(
  filters: FinancesMovementFiltersState,
  page: number,
  options: { accountId?: string | null; bankAccountId?: string | null } = {},
): string {
  const cleaned = cleanFilters(filters);
  const params = new URLSearchParams();
  if (options.accountId) params.set("account", options.accountId);
  if (options.bankAccountId) params.set("bank_account", options.bankAccountId);
  if (cleaned.from) params.set("from", cleaned.from);
  if (cleaned.to) params.set("to", cleaned.to);
  if (cleaned.concept) params.set("concept", cleaned.concept);
  if (cleaned.categories.length > 0) params.set("categories", cleaned.categories.join(","));
  if (cleaned.nature) params.set("nature", cleaned.nature);
  if (cleaned.recurring) params.set("recurring", cleaned.recurring);
  if (cleaned.cost_type) params.set("cost_type", cleaned.cost_type);
  if (cleaned.beneficiary) params.set("beneficiary", cleaned.beneficiary);
  if (cleaned.reimbursable) params.set("reimbursable", cleaned.reimbursable);
  if (cleaned.envelope) params.set("envelope", cleaned.envelope);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `${BASE_HREF}?${query}` : BASE_HREF;
}

function hasFilters(filters: FinancesMovementFiltersState): boolean {
  const cleaned = cleanFilters(filters);
  return (
    cleaned.from !== null ||
    cleaned.to !== null ||
    cleaned.concept !== null ||
    cleaned.categories.length > 0 ||
    cleaned.nature !== null ||
    cleaned.recurring !== null ||
    cleaned.cost_type !== null ||
    cleaned.beneficiary !== null ||
    cleaned.reimbursable !== null ||
    cleaned.envelope !== null
  );
}

const FILTER_VALUE_KEYS: Readonly<Record<string, string>> = {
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

function filterValueLabel(value: string, tr: Translate): string {
  const key = FILTER_VALUE_KEYS[value];
  return key ? tr(key) : value;
}

function categoryGroupLabel(
  key: string,
  catalogue: LocalizedCatalogue,
  tr: Translate,
): string {
  const leaf = catalogue.leaves.find((entry) => entry.key === key);
  const group = leaf ? catalogue.groups.find((entry) => entry.key === leaf.group_key) : undefined;
  const leafLabel = categoryLabel(key, catalogue, tr);
  return group ? `${group.label} › ${leafLabel}` : leafLabel;
}

function applyCategoryPatch(next: MovementView, category: string): void {
  next.category_key = category;
  if (category === "internal.transfer") next.nature = "transfer";
  if (!category.startsWith("trabajo.") && (next.reimbursable === "yes" || next.reimbursable === "pending")) {
    next.reimbursable = "no";
  }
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

function FilterChip({
  label,
  messages,
  onRemove,
}: {
  label: string;
  messages: TranslationMap;
  onRemove: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground">
      <span>{label}</span>
      <button
        type="button"
        aria-label={tr("Remove {label}", { label })}
        className="cursor-pointer rounded-full px-0.5 leading-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        onClick={onRemove}
      >
        <span aria-hidden="true">×</span>
      </button>
    </span>
  );
}

function FilterSelect({
  id,
  label,
  value,
  options,
  messages,
  onChange,
}: {
  id: string;
  label: string;
  value: string | null;
  options: readonly string[];
  messages: TranslationMap;
  onChange: (value: string | null) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  return (
    <FormField id={id} label={label}>
      <Select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
      >
        <option value="">{tr("All")}</option>
        {options.map((option) => (
          <option key={option} value={option}>
            {filterValueLabel(option, tr)}
          </option>
        ))}
      </Select>
    </FormField>
  );
}

function MovementDetailDialog({
  movement,
  catalogue,
  envelopes,
  bankAccounts,
  messages,
  locale,
  saving,
  failure,
  onChange,
  onClose,
  onSave,
}: {
  movement: MovementView;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  bankAccounts: Record<string, { name: string; account: string }>;
  messages: TranslationMap;
  locale: Locale;
  saving: boolean;
  failure: FinancesFailure | null;
  onChange: (patch: ClassificationPatch) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const envelope = envelopes.find((entry) => entry.id === movement.envelope_id) ?? null;
  const bank = bankAccounts[movement.bank_account_id] ?? null;
  const rowEnvelopes = envelopes.filter((entry) => entry.account_id === movement.account_id);
  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h2 id="finances-movement-detail-title" className="text-sm font-bold">
          {tr("Movement detail")}
        </h2>
        <p className="text-xs text-muted-foreground">
          {movement.concept} · {formatCalendarDate(movement.occurred_on, locale)} ·{" "}
          {formatMoney(movement.amount_minor, movement.currency, locale)}
        </p>
      </header>
      <dl className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
        <div className="flex flex-col">
          <dt className="text-[11px] font-semibold uppercase text-muted-foreground">{tr("Concept")}</dt>
          <dd>{movement.concept}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-[11px] font-semibold uppercase text-muted-foreground">{tr("Normalised concept")}</dt>
          <dd className="font-mono">{movement.normalized_concept || "—"}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-[11px] font-semibold uppercase text-muted-foreground">{tr("Bank account")}</dt>
          <dd>{bank ? `${bank.account} · ${bank.name}` : movement.bank_account_id}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-[11px] font-semibold uppercase text-muted-foreground">{tr("Category")}</dt>
          <dd className="flex min-w-0 flex-wrap items-center gap-1.5">
            {(() => {
              const selected = financesCategoryLookup(movement.category_key, catalogue);
              return selected ? (
                <CategoryIcon
                  icon={selected.leaf.icon}
                  colorSlot={selected.group.color_slot}
                  size={22}
                  iconSize={13}
                  testId="finances-movement-detail-category-icon"
                />
              ) : null;
            })()}
            {categoryGroupLabel(movement.category_key, catalogue, tr)}
          </dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-[11px] font-semibold uppercase text-muted-foreground">{tr("Attributes")}</dt>
          <dd>{attributeSummary(movement, tr)}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="text-[11px] font-semibold uppercase text-muted-foreground">{tr("Envelope")}</dt>
          <dd>{envelope ? envelope.name : tr("No envelope")}</dd>
        </div>
      </dl>
      <p className="text-[11px] text-muted-foreground">
        {tr("Only the category, attributes and envelope change. The correction is recorded.")}
      </p>
      <ClassificationFields
        idPrefix={`movement-${movement.id}`}
        value={movement}
        catalogue={catalogue}
        envelopes={rowEnvelopes}
        messages={messages}
        onChange={onChange}
      />
      {failure ? <FailureAlert failure={failure} messages={messages} /> : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button type="button" variant="secondary" className="min-h-11" onClick={onClose} disabled={saving}>
          {tr("Cancel")}
        </Button>
        <Button
          type="button"
          className="min-h-11"
          data-testid="finances-save-movement"
          onClick={onSave}
          disabled={saving}
          aria-busy={saving}
        >
          {saving ? tr("Saving…") : tr("Save changes")}
        </Button>
      </div>
    </div>
  );
}

/**
 * Confirmed movements screen (spec §10.1): compact filter modal, removable
 * filter chips, result count/total, pagination and row detail with correction.
 */
// The screen owns the filter dialog, chips, table, pagination and correction dialog.
// eslint-disable-next-line complexity
export function FinancesMovementsScreen({
  movements: initialMovements,
  total,
  totals,
  page,
  pages,
  filters,
  catalogue,
  envelopes,
  bankAccounts,
  messages,
  locale,
  accounts,
  accountId = null,
  bankAccountId = null,
}: FinancesMovementsScreenProps) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const router = useRouter();
  const [overrides, setOverrides] = useState<Record<string, MovementView>>({});
  const movements = initialMovements.map((row) => overrides[row.id] ?? row);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<MovementView | null>(null);
  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState<FinancesFailure | null>(null);
  const [bulkOpen, setBulkOpen] = useState(false);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const filtersRef = useRef<HTMLDialogElement>(null);
  const bulkDialogRef = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState<FinancesMovementFiltersState>(() => ({
    ...filters,
    categories: [...filters.categories],
  }));

  useEffect(() => {
    const element = dialogRef.current;
    if (!element) return;
    if (editing && !element.open) element.showModal();
    if (!editing && element.open) element.close();
  }, [editing]);

  useEffect(() => {
    const element = bulkDialogRef.current;
    if (!element) return;
    if (bulkOpen && !element.open) element.showModal();
    if (!bulkOpen && element.open) element.close();
  }, [bulkOpen]);

  const writableAccounts = (accounts ?? []).filter((account) => account.role !== "viewer");

  function navigate(next: FinancesMovementFiltersState, nextPage: number) {
    if (typeof window === "undefined") return;
    window.location.assign(
      movementsQueryString(next, nextPage, { accountId, bankAccountId }),
    );
  }

  function openFilters() {
    setDraft({ ...filters, categories: [...filters.categories] });
    filtersRef.current?.showModal();
  }

  function closeFilters() {
    filtersRef.current?.close();
  }

  function applyFilters(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = cleanFilters(draft);
    filtersRef.current?.close();
    navigate(next, 1);
  }

  function clearFiltersNow() {
    const empty: FinancesMovementFiltersState = {
      from: null,
      to: null,
      concept: null,
      categories: [],
      nature: null,
      recurring: null,
      cost_type: null,
      beneficiary: null,
      reimbursable: null,
      envelope: null,
    };
    setDraft(empty);
    filtersRef.current?.close();
    navigate(cleanFilters(empty), 1);
  }

  function removeFilter(patch: Partial<FinancesMovementFiltersState>) {
    navigate({ ...filters, ...patch }, 1);
  }

  function toggleCategory(key: string) {
    setDraft((current) => ({
      ...current,
      categories: current.categories.includes(key)
        ? current.categories.filter((entry) => entry !== key)
        : [...current.categories, key],
    }));
  }

  function toggleGroup(keys: string[]) {
    setDraft((current) => {
      const allSelected = keys.every((key) => current.categories.includes(key));
      if (allSelected) {
        return { ...current, categories: current.categories.filter((key) => !keys.includes(key)) };
      }
      return { ...current, categories: [...new Set([...current.categories, ...keys])] };
    });
  }

  function selectAll() {
    setDraft((current) => ({
      ...current,
      categories:
        current.categories.length === catalogue.leaves.length
          ? []
          : catalogue.leaves.map((leaf) => leaf.key),
    }));
  }

  function openDetail(movement: MovementView) {
    setFailure(null);
    setNotice(null);
    setEditing(movement);
  }

  function closeDetail() {
    if (saving) return;
    setEditing(null);
    setFailure(null);
  }

  function changeMovement(patch: ClassificationPatch) {
    setEditing((current) => (current ? applyMovementPatch(current, patch) : current));
  }

  async function saveCorrection() {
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
    setOverrides((current) => ({ ...current, [updated.id]: updated }));
    setEditing(null);
    setNotice(tr("Movement updated."));
  }

  const envelopeName = (id: string) => envelopes.find((entry) => entry.id === id)?.name ?? null;
  const chips: Array<{ key: string; label: string; onRemove: () => void }> = [];
  if (filters.from) {
    chips.push({
      key: "from",
      label: tr("From {date}", { date: formatCalendarDate(filters.from, locale) }),
      onRemove: () => removeFilter({ from: null }),
    });
  }
  if (filters.to) {
    chips.push({
      key: "to",
      label: tr("To {date}", { date: formatCalendarDate(filters.to, locale) }),
      onRemove: () => removeFilter({ to: null }),
    });
  }
  if (filters.concept) {
    chips.push({
      key: "concept",
      label: `${tr("Concept")}: ${filters.concept}`,
      onRemove: () => removeFilter({ concept: null }),
    });
  }
  for (const key of filters.categories) {
    chips.push({
      key: `category:${key}`,
      label: categoryLabel(key, catalogue, tr),
      onRemove: () =>
        removeFilter({ categories: filters.categories.filter((entry) => entry !== key) }),
    });
  }
  const attributeFilters: Array<{
    field: "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable";
    label: string;
  }> = [
    { field: "nature", label: tr("Nature") },
    { field: "recurring", label: tr("Recurring") },
    { field: "cost_type", label: tr("Cost type") },
    { field: "beneficiary", label: tr("Beneficiary") },
    { field: "reimbursable", label: tr("Reimbursable") },
  ];
  for (const { field, label } of attributeFilters) {
    const value = filters[field];
    if (value) {
      chips.push({
        key: field,
        label: `${label}: ${filterValueLabel(value, tr)}`,
        onRemove: () => removeFilter({ [field]: null }),
      });
    }
  }
  if (filters.envelope) {
    chips.push({
      key: "envelope",
      label:
        filters.envelope === "none"
          ? tr("No envelope")
          : tr("Envelope: {name}", {
              name: envelopeName(filters.envelope) ?? filters.envelope,
            }),
      onRemove: () => removeFilter({ envelope: null }),
    });
  }

  const domains = catalogue.attribute_domains;

  return (
    <section aria-labelledby="finances-movements-title" className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-col gap-1">
          <h1 id="finances-movements-title" className="text-base font-bold">
            {tr("Movements")}
          </h1>
          <p className="text-xs text-muted-foreground">
            {tr("Confirmed movements with their classification, envelope and bank account.")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {writableAccounts.length > 0 ? (
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              data-testid="finances-open-bulk"
              aria-label={tr("Apply changes to filtered movements")}
              onClick={() => {
                setNotice(null);
                setBulkOpen(true);
              }}
            >
              {tr("Bulk action")}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            data-testid="finances-open-filters"
            onClick={openFilters}
          >
            {tr("Filters")}
          </Button>
        </div>
      </header>

      <div className="flex flex-wrap items-center gap-3">
        <span className="text-xs font-semibold" data-testid="finances-movements-count">
          {tr("{count} movements", { count: total })}
        </span>
        {totals.length > 0 ? (
          <span className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {totals.map((entry) => (
              <span key={entry.currency} className="font-mono tabular-nums">
                {tr("Total: {amount}", {
                  amount: formatMoney(entry.amount_minor, entry.currency, locale),
                })}
              </span>
            ))}
          </span>
        ) : null}
        {hasFilters(filters) ? (
          <div className="flex flex-wrap items-center gap-1.5" data-testid="finances-filter-chips">
            {chips.map((chip) => (
              <FilterChip
                key={chip.key}
                label={chip.label}
                messages={messages}
                onRemove={chip.onRemove}
              />
            ))}
          </div>
        ) : null}
      </div>

      {notice ? (
        <p role="status" className="rounded-control border border-border bg-muted px-3 py-2 text-xs">
          {notice}
        </p>
      ) : null}

      {movements.length === 0 ? (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {hasFilters(filters) ? tr("No movements match these filters.") : tr("No confirmed movements yet.")}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-card border border-border bg-surface p-3">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{tr("Movements")}</caption>
            <thead className="text-[11px] uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="px-2 py-2">{tr("Date")}</th>
                <th scope="col" className="px-2 py-2">{tr("Concept")}</th>
                <th scope="col" className="px-2 py-2">{tr("Category")}</th>
                <th scope="col" className="px-2 py-2">{tr("Attributes")}</th>
                <th scope="col" className="px-2 py-2">{tr("Envelope")}</th>
                <th scope="col" className="px-2 py-2">{tr("Beneficiary")}</th>
                <th scope="col" className="px-2 py-2">{tr("Amount")}</th>
                <th scope="col" className="px-2 py-2">{tr("Bank account")}</th>
                <th scope="col" className="px-2 py-2">{tr("Actions")}</th>
              </tr>
            </thead>
            <tbody>
              {movements.map((movement) => {
                const envelope = movement.envelope_id ? envelopeName(movement.envelope_id) : null;
                const bank = bankAccounts[movement.bank_account_id] ?? null;
                return (
                  <tr
                    key={movement.id}
                    data-testid={`finances-movement-row-${movement.id}`}
                    className="border-t border-border align-top"
                  >
                    <td className="px-2 py-2 whitespace-nowrap">
                      {formatCalendarDate(movement.occurred_on, locale)}
                    </td>
                    <td className="px-2 py-2 font-semibold">{movement.concept}</td>
                    <td className="px-2 py-2">
                      <span className="flex min-w-0 flex-wrap items-center gap-1.5">
                        {(() => {
                          const selected = financesCategoryLookup(movement.category_key, catalogue);
                          return selected ? (
                            <CategoryIcon
                              icon={selected.leaf.icon}
                              colorSlot={selected.group.color_slot}
                              size={22}
                              iconSize={13}
                              testId={`finances-movement-category-icon-${movement.id}`}
                            />
                          ) : null;
                        })()}
                        <span>{categoryGroupLabel(movement.category_key, catalogue, tr)}</span>
                      </span>
                    </td>
                    <td className="px-2 py-2 text-[11px] text-muted-foreground">
                      {attributeSummary(movement, tr)}
                    </td>
                    <td className="px-2 py-2">{envelope ?? tr("No envelope")}</td>
                    <td className="px-2 py-2">
                      <Badge variant="neutral">{filterValueLabel(movement.beneficiary, tr)}</Badge>
                    </td>
                    <td className="px-2 py-2 font-mono tabular-nums whitespace-nowrap">
                      {formatMoney(movement.amount_minor, movement.currency, locale)}
                    </td>
                    <td className="px-2 py-2">
                      {bank ? `${bank.account} · ${bank.name}` : movement.bank_account_id}
                    </td>
                    <td className="px-2 py-2">
                      <Button
                        type="button"
                        variant="secondary"
                        className="min-h-11"
                        data-testid={`finances-movement-detail-${movement.id}`}
                        onClick={() => openDetail(movement)}
                      >
                        {tr("Details")}
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {pages > 1 ? (
        <nav
          aria-label={tr("Pagination")}
          className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3 text-xs"
        >
          {page > 1 ? (
            <a
              href={movementsQueryString(filters, page - 1, { accountId, bankAccountId })}
              rel="prev"
              className="font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {tr("Previous")}
            </a>
          ) : (
            <span aria-disabled="true" className="text-muted-foreground">{tr("Previous")}</span>
          )}
          <span className="text-muted-foreground">
            {tr("Page {page} of {pages}", { page, pages })}
          </span>
          {page < pages ? (
            <a
              href={movementsQueryString(filters, page + 1, { accountId, bankAccountId })}
              rel="next"
              className="font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              {tr("Next")}
            </a>
          ) : (
            <span aria-disabled="true" className="text-muted-foreground">{tr("Next")}</span>
          )}
        </nav>
      ) : null}

      <Dialog
        ref={filtersRef}
        labelledBy="finances-filters-title"
        className="max-w-2xl"
        onClose={() => undefined}
      >
        <form onSubmit={applyFilters} className="flex flex-col gap-4">
          <header className="flex items-center justify-between gap-2">
            <h2 id="finances-filters-title" className="text-sm font-bold">
              {tr("Filters")}
            </h2>
            <Button type="button" variant="ghost" className="min-h-11" onClick={closeFilters}>
              {tr("Close")}
            </Button>
          </header>
          <FormField id="finances-filter-concept" label={tr("Concept")}>
            <input
              id="finances-filter-concept"
              type="search"
              data-testid="finances-filter-concept"
              className={inputClass}
              placeholder={tr("Search by concept")}
              value={draft.concept ?? ""}
              onChange={(event) =>
                setDraft((current) => ({
                  ...current,
                  concept: event.target.value || null,
                }))
              }
            />
          </FormField>
          <DateRangePicker
            id="finances-filter-date-range"
            value={{ from: draft.from ?? "", to: draft.to ?? "" }}
            onChange={(next) =>
              setDraft((current) => ({
                ...current,
                from: next.from || null,
                to: next.to || null,
              }))
            }
            locale={locale}
            labels={{
              dateRange: tr("Date range"),
              selectDateRange: tr("Select date range"),
              clearDates: tr("Clear dates"),
              previousMonth: tr("Previous month"),
              nextMonth: tr("Next month"),
              close: tr("Close"),
            }}
            testId="finances-filter-date-range"
          />
          <fieldset className="flex flex-col gap-2 rounded-control border border-border p-3">
            <legend className="px-1 text-xs font-semibold">{tr("Categories")}</legend>
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-muted-foreground">
                {tr("{selected} of {total} selected", {
                  selected: draft.categories.length,
                  total: catalogue.leaves.length,
                })}
              </span>
              <Button type="button" variant="secondary" className="min-h-9" onClick={selectAll}>
                {tr("Select all")}
              </Button>
            </div>
            <div className="max-h-64 overflow-y-auto pr-1">
              {catalogue.groups.map((group) => {
                const leaves = catalogue.leaves.filter((leaf) => leaf.group_key === group.key);
                if (leaves.length === 0) return null;
                const keys = leaves.map((leaf) => leaf.key);
                const allSelected = keys.every((key) => draft.categories.includes(key));
                return (
                  <div key={group.key} className="flex flex-col gap-1 border-b border-border py-2 last:border-b-0">
                    <label className="flex min-h-9 items-center gap-2 text-xs font-semibold">
                      <input
                        type="checkbox"
                        className="h-4 w-4"
                        checked={allSelected}
                        aria-label={tr("Select all {group}", { group: group.label })}
                        onChange={() => toggleGroup(keys)}
                      />
                      <CategoryIcon
                        icon={group.icon}
                        colorSlot={group.color_slot}
                        size={22}
                        iconSize={13}
                        testId={`finances-filter-group-icon-${group.key}`}
                      />
                      <span>{group.label}</span>
                      <span className="text-[11px] font-normal text-muted-foreground">
                        ({tr("Select all")})
                      </span>
                    </label>
                    <div className="grid grid-cols-1 gap-1 pl-6 sm:grid-cols-2">
                      {leaves.map((leaf) => (
                        <label key={leaf.key} className="flex min-h-9 items-center gap-2 text-xs">
                          <input
                            type="checkbox"
                            className="h-4 w-4"
                            checked={draft.categories.includes(leaf.key)}
                            onChange={() => toggleCategory(leaf.key)}
                          />
                          <CategoryIcon
                            icon={leaf.icon}
                            colorSlot={group.color_slot}
                            size={20}
                            iconSize={12}
                            testId={`finances-filter-leaf-icon-${leaf.key}`}
                          />
                          <span>{leaf.label}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </fieldset>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FilterSelect
              id="finances-filter-nature"
              label={tr("Nature")}
              value={draft.nature}
              options={domains.nature}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, nature: value }))}
            />
            <FilterSelect
              id="finances-filter-recurring"
              label={tr("Recurring")}
              value={draft.recurring}
              options={domains.recurring}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, recurring: value }))}
            />
            <FilterSelect
              id="finances-filter-cost-type"
              label={tr("Cost type")}
              value={draft.cost_type}
              options={domains.cost_type}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, cost_type: value }))}
            />
            <FilterSelect
              id="finances-filter-beneficiary"
              label={tr("Beneficiary")}
              value={draft.beneficiary}
              options={domains.beneficiary}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, beneficiary: value }))}
            />
            <FilterSelect
              id="finances-filter-reimbursable"
              label={tr("Reimbursable")}
              value={draft.reimbursable}
              options={domains.reimbursable}
              messages={messages}
              onChange={(value) => setDraft((current) => ({ ...current, reimbursable: value }))}
            />
            <FormField id="finances-filter-envelope" label={tr("Envelope")}>
              <Select
                id="finances-filter-envelope"
                value={draft.envelope ?? ""}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, envelope: event.target.value || null }))
                }
              >
                <option value="">{tr("All")}</option>
                <option value="none">{tr("No envelope")}</option>
                {envelopes.map((envelope) => (
                  <option key={envelope.id} value={envelope.id}>
                    {envelope.name}
                  </option>
                ))}
              </Select>
            </FormField>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              className="min-h-11"
              onClick={clearFiltersNow}
            >
              {tr("Clear filters")}
            </Button>
            <Button type="submit" className="min-h-11" data-testid="finances-apply-filters">
              {tr("Apply filters")}
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog
        ref={dialogRef}
        labelledBy="finances-movement-detail-title"
        onCancel={(event) => {
          event.preventDefault();
          closeDetail();
        }}
        onBackdropClick={closeDetail}
      >
        {editing ? (
          <MovementDetailDialog
            movement={editing}
            catalogue={catalogue}
            envelopes={envelopes}
            bankAccounts={bankAccounts}
            messages={messages}
            locale={locale}
            saving={saving}
            failure={failure}
            onChange={changeMovement}
            onClose={closeDetail}
            onSave={() => void saveCorrection()}
          />
        ) : null}
      </Dialog>

      <Dialog
        ref={bulkDialogRef}
        labelledBy="finances-bulk-title"
        className="max-w-2xl"
        onCancel={(event) => {
          event.preventDefault();
          setBulkOpen(false);
        }}
        onBackdropClick={() => setBulkOpen(false)}
      >
        {bulkOpen ? (
          <BulkReclassifyPanel
            accounts={writableAccounts}
            initialAccountId={
              movements.find((row) =>
                writableAccounts.some((account) => account.id === row.account_id),
              )?.account_id ??
              writableAccounts[0]?.id ??
              ""
            }
            filters={{ ...filters, bankAccountId }}
            catalogue={catalogue}
            envelopes={envelopes}
            messages={messages}
            locale={locale}
            onCancel={() => setBulkOpen(false)}
            onApplied={(result) => {
              setBulkOpen(false);
              setOverrides({});
              setNotice(bulkSuccessNotice(result, tr));
              router.refresh();
            }}
          />
        ) : null}
      </Dialog>
    </section>
  );
}
