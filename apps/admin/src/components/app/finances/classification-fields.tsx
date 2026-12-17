import type { ReactNode } from "react";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type {
  Beneficiary,
  CostType,
  Nature,
  Recurring,
  Reimbursable,
} from "@027apps/finances/domain/rules.js";
import {
  financesAttributeSummary,
  financesCategoryLabel,
  type FinancesClassificationLabels,
  type FinancesClassificationValue,
} from "@/lib/app/finances-format";
import { CategoryIcon } from "@/components/finances/category-icon";
import { financesCategoryLookup } from "@/lib/finances-category";

export type {
  FinancesClassificationLabels,
  FinancesClassificationValue,
} from "@/lib/app/finances-format";
export { financesAttributeSummary, financesCategoryLabel };

export interface FinancesClassificationPatch {
  category_key?: string | null;
  nature?: Nature | null;
  recurring?: Recurring | null;
  cost_type?: CostType | null;
  beneficiary?: Beneficiary | null;
  reimbursable?: Reimbursable | null;
  envelope_id?: string | null;
}

const NATURES = ["one_off", "subscription", "refund", "fee", "transfer"] as const;
const RECURRING = ["yes", "no"] as const;
const COST_TYPES = ["fixed", "variable"] as const;
const BENEFICIARIES = ["me", "partner", "children", "household", "others"] as const;
const REIMBURSABLES = ["yes", "no", "pending"] as const;

function Field({
  id,
  label,
  children,
  className,
}: {
  id: string;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className ? `app-fin-field ${className}` : "app-fin-field"}>
      <label className="app-field-label" htmlFor={id}>
        {label}
      </label>
      {children}
    </div>
  );
}

function OptionSelect({
  id,
  value,
  options,
  labels,
  onChange,
}: {
  id: string;
  value: string | null;
  options: readonly [string, string][];
  labels: string;
  onChange: (value: string | null) => void;
}) {
  return (
    <select
      id={id}
      className="app-input app-fin-select"
      value={value ?? ""}
      aria-label={labels}
      onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
    >
      <option value="">—</option>
      {options.map(([key, label]) => (
        <option key={key} value={key}>
          {label}
        </option>
      ))}
    </select>
  );
}

function optionList(
  keys: readonly string[],
  labels: Record<string, string>,
): Array<[string, string]> {
  return keys.map((key) => [key, labels[key] ?? key]);
}

export function FinancesClassificationFields({
  idPrefix,
  value,
  catalogue,
  envelopes,
  labels,
  onChange,
}: {
  idPrefix: string;
  value: FinancesClassificationValue;
  catalogue: LocalizedCatalogue;
  envelopes: readonly { id: string; name: string }[];
  labels: FinancesClassificationLabels;
  onChange: (patch: FinancesClassificationPatch) => void;
}) {
  const selectedCategory = financesCategoryLookup(value.category_key, catalogue);
  return (
    <div className="app-fin-classification">
      <Field id={`${idPrefix}-category`} label={labels.category}>
        <select
          id={`${idPrefix}-category`}
          className="app-input app-fin-select"
          value={value.category_key ?? ""}
          onChange={(event) =>
            onChange({ category_key: event.target.value === "" ? null : event.target.value })
          }
        >
          <option value="">{labels.uncategorised}</option>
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
        {selectedCategory ? (
          <span
            data-testid={`${idPrefix}-category-preview`}
            data-color-slot={selectedCategory.group.color_slot}
            className="app-fin-category-preview"
          >
            <CategoryIcon
              icon={selectedCategory.leaf.icon}
              colorSlot={selectedCategory.group.color_slot}
              size={20}
              iconSize={12}
            />
            <span>{selectedCategory.leaf.label}</span>
          </span>
        ) : null}
      </Field>

      <div className="app-fin-field-row">
        <Field id={`${idPrefix}-envelope`} label={labels.envelope}>
          <select
            id={`${idPrefix}-envelope`}
            className="app-input app-fin-select"
            value={value.envelope_id ?? ""}
            onChange={(event) =>
              onChange({ envelope_id: event.target.value === "" ? null : event.target.value })
            }
          >
            <option value="">{labels.noEnvelope}</option>
            {envelopes.map((envelope) => (
              <option key={envelope.id} value={envelope.id}>
                {envelope.name}
              </option>
            ))}
          </select>
          <span
            className="app-fin-note"
            data-testid={`${idPrefix}-envelope-hint`}
          >
            {labels.envelopeHint}
          </span>
        </Field>
        <Field id={`${idPrefix}-beneficiary`} label={labels.beneficiary}>
          <OptionSelect
            id={`${idPrefix}-beneficiary`}
            value={value.beneficiary}
            options={optionList(BENEFICIARIES, labels.beneficiaryOption)}
            labels={labels.beneficiary}
            onChange={(next) => onChange({ beneficiary: next as Beneficiary | null })}
          />
        </Field>
      </div>

      <div className="app-fin-field-row app-fin-field-row--grid">
        <Field id={`${idPrefix}-nature`} label={labels.nature}>
          <OptionSelect
            id={`${idPrefix}-nature`}
            value={value.nature}
            options={optionList(NATURES, labels.natureOption)}
            labels={labels.nature}
            onChange={(next) => onChange({ nature: next as Nature | null })}
          />
        </Field>
        <Field id={`${idPrefix}-recurring`} label={labels.recurring}>
          <OptionSelect
            id={`${idPrefix}-recurring`}
            value={value.recurring}
            options={optionList(RECURRING, labels.recurringOption)}
            labels={labels.recurring}
            onChange={(next) => onChange({ recurring: next as Recurring | null })}
          />
        </Field>
        <Field id={`${idPrefix}-cost-type`} label={labels.costType}>
          <OptionSelect
            id={`${idPrefix}-cost-type`}
            value={value.cost_type}
            options={optionList(COST_TYPES, labels.costTypeOption)}
            labels={labels.costType}
            onChange={(next) => onChange({ cost_type: next as CostType | null })}
          />
        </Field>
        <Field id={`${idPrefix}-reimbursable`} label={labels.reimbursable}>
          <OptionSelect
            id={`${idPrefix}-reimbursable`}
            value={value.reimbursable}
            options={optionList(REIMBURSABLES, labels.reimbursableOption)}
            labels={labels.reimbursable}
            onChange={(next) => onChange({ reimbursable: next as Reimbursable | null })}
          />
        </Field>
      </div>
    </div>
  );
}

/**
 * The correction's local rule, matching the review and the module: an internal
 * transfer requires `transfer`, and leaving a work category clears a
 * reimbursable value that only work categories may carry.
 */
function reimbursableAfterCategory(
  category: string | null,
  current: string | null,
): string | null {
  if (category === null || category.startsWith("trabajo.")) return current;
  if (current === "yes" || current === "pending") return "no";
  return current;
}

function withCategoryChange<T extends FinancesClassificationValue>(
  next: T,
  category: string | null,
): T {
  next.category_key = category;
  if (category === "internal.transfer") next.nature = "transfer";
  next.reimbursable = reimbursableAfterCategory(category, next.reimbursable);
  return next;
}

export function applyFinancesClassificationPatch<T extends FinancesClassificationValue>(
  current: T,
  patch: FinancesClassificationPatch,
): T {
  const next: T = { ...current };
  if (patch.category_key !== undefined) withCategoryChange(next, patch.category_key);
  if (patch.nature !== undefined) next.nature = patch.nature;
  if (patch.recurring !== undefined) next.recurring = patch.recurring;
  if (patch.cost_type !== undefined) next.cost_type = patch.cost_type;
  if (patch.beneficiary !== undefined) next.beneficiary = patch.beneficiary;
  if (patch.reimbursable !== undefined) next.reimbursable = patch.reimbursable;
  if (patch.envelope_id !== undefined) next.envelope_id = patch.envelope_id;
  return next;
}
