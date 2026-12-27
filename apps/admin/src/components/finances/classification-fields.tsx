"use client";

import type { ReactNode } from "react";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { EnvelopeOption } from "@027apps/finances/movements.js";
import type {
  Beneficiary,
  CostType,
  Nature,
  Recurring,
  Reimbursable,
} from "@027apps/finances/domain/rules.js";
import { Select } from "@/components/ui/select";
import { FinancesCategoryPicker } from "@/components/finances/category-picker";
import { FinancesAttributeIcon } from "@/components/finances/attribute-icon";
import { financesClassificationLabels } from "@/lib/app/finances-labels";
import type { FinancesClassificationLabels } from "@/lib/app/finances-format";
import { financesCategoryLookup } from "@/lib/finances-category";

type Translate = (text: string, params?: Record<string, string | number>) => string;

export interface ClassificationValue {
  category_key: string | null;
  nature: Nature | null;
  recurring: Recurring | null;
  cost_type: CostType | null;
  beneficiary: Beneficiary | null;
  reimbursable: Reimbursable | null;
  envelope_id: string | null;
}

export interface ClassificationPatch {
  category_key?: string | null;
  nature?: Nature | null;
  recurring?: Recurring | null;
  cost_type?: CostType | null;
  beneficiary?: Beneficiary | null;
  reimbursable?: Reimbursable | null;
  envelope_id?: string | null;
}

function natureLabel(value: Nature | null, tr: Translate): string {
  switch (value) {
    case "one_off":
      return tr("Regular expense");
    case "subscription":
      return tr("Subscription");
    case "refund":
      return tr("Refund");
    case "fee":
      return tr("Fee");
    case "transfer":
      return tr("Transfer");
    default:
      return tr("Not set");
  }
}

function recurringLabel(value: Recurring | null, tr: Translate): string {
  if (value === "yes") return tr("Yes");
  if (value === "no") return tr("No");
  return tr("Not set");
}

function costTypeLabel(value: CostType | null, tr: Translate): string {
  if (value === "fixed") return tr("Fixed");
  if (value === "variable") return tr("Variable");
  return tr("Not set");
}

function beneficiaryLabel(value: Beneficiary | null, tr: Translate): string {
  switch (value) {
    case "me":
      return tr("Me");
    case "partner":
      return tr("Partner");
    case "children":
      return tr("Children");
    case "household":
      return tr("Household");
    case "others":
      return tr("Others");
    default:
      return tr("Not set");
  }
}

function reimbursableLabel(value: Reimbursable | null, tr: Translate): string {
  if (value === "yes") return tr("Yes");
  if (value === "no") return tr("No");
  if (value === "pending") return tr("Pending");
  return tr("Not set");
}

export function categoryLabel(
  key: string | null,
  catalogue: LocalizedCatalogue,
  tr: Translate,
): string {
  if (key === null) return tr("No category");
  return catalogue.leaves.find((leaf) => leaf.key === key)?.label ?? key;
}

export function attributeSummary(
  value: ClassificationValue,
  tr: Translate,
): string {
  return [
    natureLabel(value.nature, tr),
    recurringLabel(value.recurring, tr),
    costTypeLabel(value.cost_type, tr),
    beneficiaryLabel(value.beneficiary, tr),
    reimbursableLabel(value.reimbursable, tr),
  ].join(" · ");
}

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
    <div className={className ? `flex min-w-0 flex-col gap-1 ${className}` : "flex min-w-0 flex-col gap-1"}>
      <label
        htmlFor={id}
        className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground"
      >
        {icon}
        <span>{label}</span>
      </label>
      {children}
    </div>
  );
}

function EnvelopeField({
  id,
  value,
  envelopes,
  labels,
  onChange,
}: {
  id: string;
  value: string | null;
  envelopes: EnvelopeOption[];
  labels: FinancesClassificationLabels;
  onChange: (value: string | null) => void;
}) {
  return (
    <Field
      id={id}
      label={labels.envelope}
      icon={<FinancesAttributeIcon kind="envelope" />}
      className="sm:col-span-2"
    >
      <Select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
      >
        <option value="">{labels.noEnvelope}</option>
        {envelopes.map((envelope) => (
          <option key={envelope.id} value={envelope.id}>
            {envelope.name}
          </option>
        ))}
      </Select>
      <p
        className="mt-1 text-[11px] text-muted-foreground"
        data-testid={`${id}-hint`}
      >
        {labels.envelopeHint}
      </p>
    </Field>
  );
}

function CategoryErrorMessage({
  idPrefix,
  message,
}: {
  idPrefix: string;
  message?: string;
}) {
  if (!message) return null;
  return (
    <p
      id={`${idPrefix}-category-error`}
      role="alert"
      data-testid={`${idPrefix}-category-error`}
      className="text-xs font-semibold text-destructive"
    >
      {message}
    </p>
  );
}

function pickerLabels(labels: FinancesClassificationLabels) {
  return {
    category: labels.category,
    noCategory: labels.noCategory,
    searchPlaceholder: labels.categorySearch,
    searchEmpty: labels.categorySearchEmpty,
    clearSearch: labels.clearSearch,
  };
}

/**
 * The classification editor shared by the in-memory review and the correction
 * dialog of a confirmed movement: category, the five closed attributes and the
 * envelope. Values stay closed to the catalogue and domains. A subscription is
 * always recurring and fixed cost: choosing it sets those values and locks the
 * contradictory options; the pure coherence helper enforces the same invariant
 * on every change.
 */
export function ClassificationFields({
  idPrefix,
  value,
  catalogue,
  envelopes,
  messages,
  categoryError,
  onChange,
}: {
  idPrefix: string;
  value: ClassificationValue;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  messages: TranslationMap;
  /** Field error of the category picker; shown under it with an alert role. */
  categoryError?: string;
  onChange: (patch: ClassificationPatch) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const domains = catalogue.attribute_domains;
  const labels = financesClassificationLabels(tr);
  const subscription = value.nature === "subscription";
  const selectedCategory = financesCategoryLookup(value.category_key, catalogue);
  return (
    <div className="flex min-w-0 flex-col gap-3">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label
            htmlFor={`${idPrefix}-category`}
            className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground"
          >
            <FinancesAttributeIcon kind="category" />
            <span>{labels.category}</span>
          </label>
          <FinancesCategoryPicker
            id={`${idPrefix}-category`}
            value={value.category_key}
            catalogue={catalogue}
            labels={pickerLabels(labels)}
            onChange={(category_key) => onChange({ category_key })}
            testIdPrefix={`${idPrefix}-category-picker`}
          />
          <CategoryErrorMessage idPrefix={idPrefix} message={categoryError} />
        </div>
        {selectedCategory ? (
          <span
            data-testid={`${idPrefix}-category-preview`}
            data-color-slot={selectedCategory.group.color_slot}
            className="mt-4 inline-flex min-w-0 items-center gap-1.5 self-start rounded-full border border-border px-2 py-1 text-[11px] text-muted-foreground"
          >
            <span className="min-w-0 break-words">{selectedCategory.group.label}</span>
          </span>
        ) : null}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field
          id={`${idPrefix}-nature`}
          label={labels.nature}
          icon={<FinancesAttributeIcon kind="nature" />}
        >
          <Select
            id={`${idPrefix}-nature`}
            value={value.nature ?? ""}
            onChange={(event) =>
              onChange({
                nature: (event.target.value || null) as Nature | null,
                ...(event.target.value === "subscription"
                  ? { recurring: "yes" as Recurring, cost_type: "fixed" as CostType }
                  : {}),
              })
            }
          >
            <option value="">{labels.notSet}</option>
            {domains.nature.map((entry) => (
              <option key={entry} value={entry}>
                {natureLabel(entry, tr)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id={`${idPrefix}-recurring`}
          label={labels.recurring}
          icon={<FinancesAttributeIcon kind="recurring" />}
        >
          <Select
            id={`${idPrefix}-recurring`}
            value={subscription ? "yes" : (value.recurring ?? "")}
            onChange={(event) => {
              if (subscription) return;
              onChange({ recurring: (event.target.value || null) as Recurring | null });
            }}
          >
            <option value="">{labels.notSet}</option>
            {domains.recurring.map((entry) => (
              <option
                key={entry}
                value={entry}
                disabled={subscription && entry === "no"}
              >
                {entry === "yes" && subscription
                  ? labels.recurringSubscription
                  : recurringLabel(entry, tr)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id={`${idPrefix}-cost`}
          label={labels.costType}
          icon={<FinancesAttributeIcon kind="cost_type" />}
        >
          <Select
            id={`${idPrefix}-cost`}
            value={subscription ? "fixed" : (value.cost_type ?? "")}
            onChange={(event) => {
              if (subscription) return;
              onChange({ cost_type: (event.target.value || null) as CostType | null });
            }}
          >
            <option value="">{labels.notSet}</option>
            {domains.cost_type.map((entry) => (
              <option
                key={entry}
                value={entry}
                disabled={subscription && entry === "variable"}
              >
                {entry === "fixed" && subscription
                  ? labels.fixedSubscription
                  : costTypeLabel(entry, tr)}
              </option>
            ))}
          </Select>
        </Field>
        {subscription ? (
          <p
            data-testid={`${idPrefix}-subscription-hint`}
            className="rounded-control border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground sm:col-span-2 lg:col-span-3"
          >
            {labels.subscriptionHint}
          </p>
        ) : null}
        <Field
          id={`${idPrefix}-beneficiary`}
          label={labels.beneficiary}
          icon={<FinancesAttributeIcon kind="beneficiary" />}
        >
          <Select
            id={`${idPrefix}-beneficiary`}
            value={value.beneficiary ?? ""}
            onChange={(event) =>
              onChange({ beneficiary: (event.target.value || null) as Beneficiary | null })
            }
          >
            <option value="">{labels.notSet}</option>
            {domains.beneficiary.map((entry) => (
              <option key={entry} value={entry}>
                {beneficiaryLabel(entry, tr)}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id={`${idPrefix}-reimbursable`}
          label={labels.reimbursable}
          icon={<FinancesAttributeIcon kind="reimbursable" />}
        >
          <Select
            id={`${idPrefix}-reimbursable`}
            value={value.reimbursable ?? ""}
            onChange={(event) =>
              onChange({ reimbursable: (event.target.value || null) as Reimbursable | null })
            }
          >
            <option value="">{labels.notSet}</option>
            {domains.reimbursable.map((entry) => (
              <option key={entry} value={entry}>
                {reimbursableLabel(entry, tr)}
              </option>
            ))}
          </Select>
        </Field>
        <EnvelopeField
          id={`${idPrefix}-envelope`}
          value={value.envelope_id}
          envelopes={envelopes}
          labels={labels}
          onChange={(envelope_id) => onChange({ envelope_id })}
        />
      </div>
    </div>
  );
}
