"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import type { Locale } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import { lastTwelveMonthsRange } from "@027apps/finances/report-query.js";
import { CategoryIcon } from "@/components/finances/category-icon";
import { DateRangePicker } from "@/components/finances/date-range-picker";
import { formatCalendarDate } from "@/lib/app/format";
import {
  FINANCES_FILTER_ATTRIBUTE_FIELDS,
  activeFinancesChips,
  emptyFinancesFilters,
  financesFilterParams,
  removeFinanzaChip,
  type FinanzaChip,
  type FinancesFilterValues,
} from "@/lib/app/finances-filters";

import type {
  FinancesFilterLabels,
  FinancesFilterOption,
} from "@/lib/app/finances-labels";

export type { FinancesFilterLabels, FinancesFilterOption };

export interface FinancesEnvelopeChoice {
  id: string;
  name: string;
}

interface ChipLabelContext {
  filters: FinancesFilterValues;
  catalogue: LocalizedCatalogue;
  envelopes: readonly FinancesEnvelopeChoice[];
  labels: FinancesFilterLabels;
  locale: Locale;
}

function dateChipLabel(filters: FinancesFilterValues, locale: Locale): string {
  const from = filters.from ? formatCalendarDate(filters.from, locale) : "…";
  const to = filters.to ? formatCalendarDate(filters.to, locale) : "…";
  return `${from} – ${to}`;
}

function attributeChipLabel(
  field: "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable",
  context: ChipLabelContext,
): string {
  const value = context.filters[field];
  const option = context.labels.options[field].find((entry) => entry.value === value);
  return `${context.labels.fields[field]}: ${option?.label ?? value}`;
}

function envelopeChipLabel(context: ChipLabelContext): string {
  if (context.filters.envelope === "none") return context.labels.noEnvelope;
  return (
    context.envelopes.find((entry) => entry.id === context.filters.envelope)?.name ??
    context.labels.envelope
  );
}

function chipLabel(chip: FinanzaChip, context: ChipLabelContext): string {
  if (chip.kind === "date_range") return dateChipLabel(context.filters, context.locale);
  if (chip.kind === "concept") return `${context.labels.concept}: ${context.filters.concept}`;
  if (chip.kind === "category") {
    return (
      context.catalogue.leaves.find((leaf) => leaf.key === chip.value)?.label ?? chip.value
    );
  }
  if (chip.kind === "attribute") return attributeChipLabel(chip.field, context);
  return envelopeChipLabel(context);
}

function Chips({
  filters,
  catalogue,
  envelopes,
  labels,
  locale,
  onRemove,
}: {
  filters: FinancesFilterValues;
  catalogue: LocalizedCatalogue;
  envelopes: readonly FinancesEnvelopeChoice[];
  labels: FinancesFilterLabels;
  locale: Locale;
  onRemove: (chip: FinanzaChip) => void;
}) {
  const chips = activeFinancesChips(filters);
  if (chips.length === 0) return null;
  return (
    <ul className="app-fin-chips" role="list" aria-label={labels.filters}>
      {chips.map((chip) => {
        const label = chipLabel(chip, { filters, catalogue, envelopes, labels, locale });
        const key = chip.kind === "category" ? `category:${chip.value}` : chip.kind === "attribute" ? `attribute:${chip.field}` : chip.kind;
        return (
          <li key={key}>
            <button
              type="button"
              className="app-fin-chip"
              aria-label={t(labels.removeFilter, null, { filter: label })}
              onClick={() => onRemove(chip)}
            >
              <span>{label}</span>
              <span aria-hidden="true">×</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function CategoryChecks({
  catalogue,
  selected,
  labels,
  onToggle,
}: {
  catalogue: LocalizedCatalogue;
  selected: readonly string[];
  labels: FinancesFilterLabels;
  onToggle: (key: string) => void;
}) {
  return (
    <fieldset className="app-fin-fieldset">
      <legend className="app-field-label app-fin-legend-row">
        <span>{labels.categories}</span>
        <button
          type="button"
          className="app-fin-link-button app-fin-compact"
          onClick={() => {
            const all = catalogue.leaves.map((leaf) => leaf.key);
            for (const key of all) {
              if (!selected.includes(key)) onToggle(key);
            }
          }}
        >
          {labels.selectAll}
        </button>
      </legend>
      <div className="app-fin-category-sheet">
        {catalogue.groups.map((group) => {
          const leaves = catalogue.leaves.filter((leaf) => leaf.group_key === group.key);
          if (leaves.length === 0) return null;
          return (
            <div key={group.key} className="app-fin-category-group">
              <p className="app-fin-category-group-title app-fin-category-group-head">
                <CategoryIcon icon={group.icon} colorSlot={group.color_slot} size={20} iconSize={12} />
                <span>{group.label}</span>
              </p>
              {leaves.map((leaf) => (
                <label key={leaf.key} className="app-fin-check">
                  <input
                    type="checkbox"
                    checked={selected.includes(leaf.key)}
                    onChange={() => onToggle(leaf.key)}
                  />
                  <CategoryIcon
                    icon={leaf.icon}
                    colorSlot={group.color_slot}
                    size={20}
                    iconSize={12}
                    testId={`finances-pwa-filter-leaf-icon-${leaf.key}`}
                  />
                  <span>{leaf.label}</span>
                </label>
              ))}
            </div>
          );
        })}
      </div>
    </fieldset>
  );
}

/** The filter form itself: shared by URL pages and the in-memory review. */
export function FinancesFilterSheet({
  initial,
  catalogue,
  envelopes,
  labels,
  locale,
  onApply,
  onClose,
}: {
  initial: FinancesFilterValues;
  catalogue: LocalizedCatalogue;
  envelopes: readonly FinancesEnvelopeChoice[];
  labels: FinancesFilterLabels;
  locale: Locale;
  onApply: (filters: FinancesFilterValues) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState<FinancesFilterValues>(() => ({
    ...initial,
    categories: [...initial.categories],
  }));

  function toggleCategory(key: string): void {
    setDraft((current) => ({
      ...current,
      categories: current.categories.includes(key)
        ? current.categories.filter((entry) => entry !== key)
        : [...current.categories, key],
    }));
  }

  return (
    <div className="app-sheet-overlay">
      <button
        type="button"
        className="app-sheet-scrim"
        aria-label={labels.close}
        onClick={onClose}
      />
      <div role="dialog" aria-modal="true" aria-label={labels.title} className="app-sheet-panel app-fin-filter-sheet">
        <span className="app-sheet-handle" aria-hidden="true" />
        <h2 className="app-form-title">{labels.title}</h2>
        <div className="app-fin-filter-body">
          <label className="app-fin-field">
            <span className="app-field-label">{labels.concept}</span>
            <input
              type="search"
              className="app-input"
              data-testid="finances-filter-concept"
              placeholder={labels.searchConcept}
              value={draft.concept}
              onChange={(event) =>
                setDraft((current) => ({ ...current, concept: event.target.value }))
              }
            />
          </label>
          <DateRangePicker
            id="finances-filter-date-range"
            value={{ from: draft.from, to: draft.to }}
            onChange={(next) => setDraft((current) => ({ ...current, ...next }))}
            locale={locale}
            labels={{
              dateRange: labels.dateRange,
              selectDateRange: labels.selectDateRange,
              clearDates: labels.clearDates,
              previousMonth: labels.previousMonth,
              nextMonth: labels.nextMonth,
              close: labels.close,
            }}
            testId="finances-filter-date-range"
          />
          <button
            type="button"
            className="app-fin-link-button app-fin-compact"
            data-testid="finances-filter-last-12-months"
            onClick={() =>
              setDraft((current) => ({ ...current, ...lastTwelveMonthsRange() }))
            }
          >
            {labels.last12Months}
          </button>

          <CategoryChecks
            catalogue={catalogue}
            selected={draft.categories}
            labels={labels}
            onToggle={toggleCategory}
          />

          <label className="app-fin-field">
            <span className="app-field-label">{labels.envelope}</span>
            <select
              className="app-input app-fin-select"
              value={draft.envelope}
              onChange={(event) =>
                setDraft((current) => ({ ...current, envelope: event.target.value }))
              }
            >
              <option value="">{labels.any}</option>
              <option value="none">{labels.noEnvelope}</option>
              {envelopes.map((envelope) => (
                <option key={envelope.id} value={envelope.id}>
                  {envelope.name}
                </option>
              ))}
            </select>
          </label>

          {FINANCES_FILTER_ATTRIBUTE_FIELDS.map((field) => (
            <label key={field} className="app-fin-field">
              <span className="app-field-label">{labels.fields[field]}</span>
              <select
                className="app-input app-fin-select"
                value={draft[field]}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, [field]: event.target.value }))
                }
              >
                <option value="">{labels.any}</option>
                {labels.options[field].map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          ))}
        </div>
        <div className="app-fin-filter-actions">
          <button
            type="button"
            className="app-btn app-btn--ghost"
            onClick={() => {
              const cleared = emptyFinancesFilters();
              setDraft(cleared);
              onApply(cleared);
            }}
          >
            {labels.clear}
          </button>
          <button
            type="button"
            className="app-btn app-btn--primary"
            onClick={() => onApply(draft)}
          >
            {labels.apply}
          </button>
        </div>
      </div>
    </div>
  );
}

function FilterButton({
  filters,
  labels,
  onOpen,
}: {
  filters: FinancesFilterValues;
  labels: FinancesFilterLabels;
  onOpen: () => void;
}) {
  const count = activeFinancesChips(filters).length;
  return (
    <button type="button" className="app-fin-filter-button" onClick={onOpen}>
      <span>{labels.filters}</span>
      {count > 0 ? (
        <span className="app-fin-filter-count" aria-label={`${count}`}>
          {count}
        </span>
      ) : null}
    </button>
  );
}

/** URL-driven filters for Movimientos and Informe: chips are removable and apply immediately. */
export function FinancesFilters({
  basePath,
  accountId,
  initial,
  catalogue,
  envelopes,
  labels,
  locale,
  extraParams,
}: {
  basePath: string;
  accountId: string | null;
  initial: FinancesFilterValues;
  catalogue: LocalizedCatalogue;
  envelopes: readonly FinancesEnvelopeChoice[];
  labels: FinancesFilterLabels;
  locale: Locale;
  /** Extra query parameters preserved on navigation (for example a report drill-down). */
  extraParams?: Record<string, string>;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  function navigate(next: FinancesFilterValues): void {
    const params = financesFilterParams(next, { account: accountId });
    for (const [key, value] of Object.entries(extraParams ?? {})) {
      if (value) params.set(key, value);
    }
    const query = params.toString();
    router.push(query ? `${basePath}?${query}` : basePath);
  }

  return (
    <div className="app-fin-filters">
      <FilterButton filters={initial} labels={labels} onOpen={() => setOpen(true)} />
      <Chips
        filters={initial}
        catalogue={catalogue}
        envelopes={envelopes}
        labels={labels}
        locale={locale}
        onRemove={(chip) => navigate(removeFinanzaChip(initial, chip))}
      />
      {open ? (
        <FinancesFilterSheet
          initial={initial}
          catalogue={catalogue}
          envelopes={envelopes}
          labels={labels}
          locale={locale}
          onApply={(next) => {
            setOpen(false);
            navigate(next);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}

/** Local filters for the in-memory review: same sheet and chips, state stays in React. */
export function LocalFinancesFilters({
  filters,
  onChange,
  catalogue,
  envelopes,
  labels,
  locale,
  note,
}: {
  filters: FinancesFilterValues;
  onChange: (next: FinancesFilterValues) => void;
  catalogue: LocalizedCatalogue;
  envelopes: readonly FinancesEnvelopeChoice[];
  labels: FinancesFilterLabels;
  locale: Locale;
  note?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="app-fin-filters">
      <FilterButton filters={filters} labels={labels} onOpen={() => setOpen(true)} />
      <Chips
        filters={filters}
        catalogue={catalogue}
        envelopes={envelopes}
        labels={labels}
        locale={locale}
        onRemove={(chip) => onChange(removeFinanzaChip(filters, chip))}
      />
      {note ? <p className="app-fin-filter-note">{t(note, null)}</p> : null}
      {open ? (
        <FinancesFilterSheet
          initial={filters}
          catalogue={catalogue}
          envelopes={envelopes}
          labels={labels}
          locale={locale}
          onApply={(next) => {
            setOpen(false);
            onChange(next);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </div>
  );
}
