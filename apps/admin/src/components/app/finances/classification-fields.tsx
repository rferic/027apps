import type { ReactNode } from "react";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type {
  Beneficiary,
  CostType,
  Nature,
  Recurring,
  Reimbursable,
} from "@027apps/finances/domain/rules.js";
import { normalizeClassificationCoherence } from "@027apps/finances/domain/coherence.js";
import {
  financesAttributeSummary,
  financesCategoryLabel,
  type FinancesClassificationLabels,
  type FinancesClassificationValue,
} from "@/lib/app/finances-format";
import { FinancesAttributeIcon } from "@/components/finances/attribute-icon";
import { FinancesCategoryPicker } from "@/components/finances/category-picker";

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
  icon,
  children,
  className,
}: {
  id: string;
  label: string;
  icon?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={className ? `app-fin-field ${className}` : "app-fin-field"}>
      <label className="app-field-label app-fin-field-label" htmlFor={id}>
        {icon}
        <span>{label}</span>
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
  disabledValues = [],
}: {
  id: string;
  value: string | null;
  options: readonly [string, string][];
  labels: string;
  onChange: (value: string | null) => void;
  disabledValues?: readonly string[];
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
        <option key={key} value={key} disabled={disabledValues.includes(key)}>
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

/**
 * Classification editor shared by the PWA review, movement correction and
 * bulk sheets. The category trigger shows the catalogue icon and group colour
 * (or a visible uncategorised warning) and opens a searchable picker; every
 * attribute has its icon, a clear label and a selected value. Choosing
 * `subscription` sets recurring `yes` and cost `fixed` and locks the
 * contradictory options, enforced by the shared coherence helper.
 */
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
  const subscription = value.nature === "subscription";
  const natureOptions = optionList(NATURES, labels.natureOption);
  const recurringOptions: Array<[string, string]> = RECURRING.map((key) => [
    key,
    subscription && key === "yes" ? labels.recurringSubscription : (labels.recurringOption[key] ?? key),
  ]);
  const costTypeOptions: Array<[string, string]> = COST_TYPES.map((key) => [
    key,
    subscription && key === "fixed" ? labels.fixedSubscription : (labels.costTypeOption[key] ?? key),
  ]);
  return (
    <div className="app-fin-classification">
      <Field
        id={`${idPrefix}-category`}
        label={labels.category}
        icon={<FinancesAttributeIcon kind="category" />}
      >
        <FinancesCategoryPicker
          id={`${idPrefix}-category`}
          value={value.category_key}
          catalogue={catalogue}
          labels={{
            category: labels.category,
            noCategory: labels.noCategory,
            searchPlaceholder: labels.categorySearch,
            searchEmpty: labels.categorySearchEmpty,
            clearSearch: labels.clearSearch,
          }}
          onChange={(category_key) => onChange({ category_key })}
          variant="pwa"
          testIdPrefix={`${idPrefix}-category-picker`}
        />
      </Field>

      <div className="app-fin-field-row">
        <Field
          id={`${idPrefix}-envelope`}
          label={labels.envelope}
          icon={<FinancesAttributeIcon kind="envelope" />}
        >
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
        <Field
          id={`${idPrefix}-beneficiary`}
          label={labels.beneficiary}
          icon={<FinancesAttributeIcon kind="beneficiary" />}
        >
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
        <Field
          id={`${idPrefix}-nature`}
          label={labels.nature}
          icon={<FinancesAttributeIcon kind="nature" />}
        >
          <OptionSelect
            id={`${idPrefix}-nature`}
            value={value.nature}
            options={natureOptions}
            labels={labels.nature}
            onChange={(next) =>
              onChange({
                nature: next as Nature | null,
                ...(next === "subscription"
                  ? { recurring: "yes" as Recurring, cost_type: "fixed" as CostType }
                  : {}),
              })
            }
          />
        </Field>
        <Field
          id={`${idPrefix}-recurring`}
          label={labels.recurring}
          icon={<FinancesAttributeIcon kind="recurring" />}
        >
          <OptionSelect
            id={`${idPrefix}-recurring`}
            value={subscription ? "yes" : value.recurring}
            options={recurringOptions}
            labels={labels.recurring}
            disabledValues={subscription ? ["no"] : []}
            onChange={(next) => {
              if (subscription) return;
              onChange({ recurring: next as Recurring | null });
            }}
          />
        </Field>
        <Field
          id={`${idPrefix}-cost-type`}
          label={labels.costType}
          icon={<FinancesAttributeIcon kind="cost_type" />}
        >
          <OptionSelect
            id={`${idPrefix}-cost-type`}
            value={subscription ? "fixed" : value.cost_type}
            options={costTypeOptions}
            labels={labels.costType}
            disabledValues={subscription ? ["variable"] : []}
            onChange={(next) => {
              if (subscription) return;
              onChange({ cost_type: next as CostType | null });
            }}
          />
        </Field>
        <Field
          id={`${idPrefix}-reimbursable`}
          label={labels.reimbursable}
          icon={<FinancesAttributeIcon kind="reimbursable" />}
        >
          <OptionSelect
            id={`${idPrefix}-reimbursable`}
            value={value.reimbursable}
            options={optionList(REIMBURSABLES, labels.reimbursableOption)}
            labels={labels.reimbursable}
            onChange={(next) => onChange({ reimbursable: next as Reimbursable | null })}
          />
        </Field>
      </div>
      {subscription ? (
        <p
          className="app-fin-note app-fin-subscription-hint"
          data-testid={`${idPrefix}-subscription-hint`}
        >
          {labels.subscriptionHint}
        </p>
      ) : null}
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
  // A subscription is always recurring and fixed cost; normalising here keeps
  // the invariant even when a caller sends a contradictory partial patch.
  return normalizeClassificationCoherence(next);
}
