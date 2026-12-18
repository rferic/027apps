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
import { CategoryIcon } from "@/components/finances/category-icon";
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
      return tr("One-off");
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
  if (key === null) return tr("Uncategorised");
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
  children,
}: {
  id: string;
  label: string;
  children: ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <label htmlFor={id} className="text-[11px] font-semibold text-muted-foreground">
        {label}
      </label>
      {children}
    </div>
  );
}

function CategoryField({
  id,
  value,
  catalogue,
  tr,
  onChange,
}: {
  id: string;
  value: string | null;
  catalogue: LocalizedCatalogue;
  tr: Translate;
  onChange: (value: string | null) => void;
}) {
  const selected = financesCategoryLookup(value, catalogue);
  return (
    <Field id={id} label={tr("Category")}>
      <Select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
      >
        <option value="">{tr("Uncategorised")}</option>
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
      {selected ? (
        <span
          data-testid={`${id}-preview`}
          data-color-slot={selected.group.color_slot}
          className="flex min-w-0 flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground"
        >
          <CategoryIcon
            icon={selected.leaf.icon}
            colorSlot={selected.group.color_slot}
            size={22}
            iconSize={13}
          />
          <span className="min-w-0 break-words">{selected.leaf.label}</span>
          <span className="font-mono text-[10px] break-all">{selected.leaf.key}</span>
        </span>
      ) : null}
    </Field>
  );
}

function EnvelopeField({
  id,
  value,
  envelopes,
  tr,
  onChange,
}: {
  id: string;
  value: string | null;
  envelopes: EnvelopeOption[];
  tr: Translate;
  onChange: (value: string | null) => void;
}) {
  return (
    <Field id={id} label={tr("Envelope")}>
      <Select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value === "" ? null : event.target.value)}
      >
        <option value="">{tr("No envelope")}</option>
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
        {tr("Envelopes are optional budget pots for a goal (holidays, Christmas). Assign a movement to one during review or with a rule; the report groups spending and yearly cost by envelope.")}
      </p>
    </Field>
  );
}

/**
 * The classification editor shared by the in-memory review and the correction
 * dialog of a confirmed movement: category, the five closed attributes and the
 * envelope. Values stay closed to the catalogue and domains.
 */
export function ClassificationFields({
  idPrefix,
  value,
  catalogue,
  envelopes,
  messages,
  onChange,
}: {
  idPrefix: string;
  value: ClassificationValue;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  messages: TranslationMap;
  onChange: (patch: ClassificationPatch) => void;
}) {
  const tr: Translate = (text, params) => t(text, messages, params);
  const domains = catalogue.attribute_domains;
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
      <CategoryField
        id={`${idPrefix}-category`}
        value={value.category_key}
        catalogue={catalogue}
        tr={tr}
        onChange={(category_key) => onChange({ category_key })}
      />
      <Field id={`${idPrefix}-nature`} label={tr("Nature")}>
        <Select
          id={`${idPrefix}-nature`}
          value={value.nature ?? ""}
          onChange={(event) =>
            onChange({ nature: (event.target.value || null) as Nature | null })
          }
        >
          <option value="">{tr("Not set")}</option>
          {domains.nature.map((entry) => (
            <option key={entry} value={entry}>
              {natureLabel(entry, tr)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${idPrefix}-recurring`} label={tr("Recurring")}>
        <Select
          id={`${idPrefix}-recurring`}
          value={value.recurring ?? ""}
          onChange={(event) =>
            onChange({ recurring: (event.target.value || null) as Recurring | null })
          }
        >
          <option value="">{tr("Not set")}</option>
          {domains.recurring.map((entry) => (
            <option key={entry} value={entry}>
              {recurringLabel(entry, tr)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${idPrefix}-cost`} label={tr("Cost type")}>
        <Select
          id={`${idPrefix}-cost`}
          value={value.cost_type ?? ""}
          onChange={(event) =>
            onChange({ cost_type: (event.target.value || null) as CostType | null })
          }
        >
          <option value="">{tr("Not set")}</option>
          {domains.cost_type.map((entry) => (
            <option key={entry} value={entry}>
              {costTypeLabel(entry, tr)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${idPrefix}-beneficiary`} label={tr("Beneficiary")}>
        <Select
          id={`${idPrefix}-beneficiary`}
          value={value.beneficiary ?? ""}
          onChange={(event) =>
            onChange({ beneficiary: (event.target.value || null) as Beneficiary | null })
          }
        >
          <option value="">{tr("Not set")}</option>
          {domains.beneficiary.map((entry) => (
            <option key={entry} value={entry}>
              {beneficiaryLabel(entry, tr)}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`${idPrefix}-reimbursable`} label={tr("Reimbursable")}>
        <Select
          id={`${idPrefix}-reimbursable`}
          value={value.reimbursable ?? ""}
          onChange={(event) =>
            onChange({ reimbursable: (event.target.value || null) as Reimbursable | null })
          }
        >
          <option value="">{tr("Not set")}</option>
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
        tr={tr}
        onChange={(envelope_id) => onChange({ envelope_id })}
      />
    </div>
  );
}
