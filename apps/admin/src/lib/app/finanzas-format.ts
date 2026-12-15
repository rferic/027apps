import type { LocalizedCatalogue } from "@027apps/finanzas/catalogue.js";

export interface FinanzasClassificationValue {
  category_key: string | null;
  nature: string | null;
  recurring: string | null;
  cost_type: string | null;
  beneficiary: string | null;
  reimbursable: string | null;
  envelope_id: string | null;
}

export interface FinanzasClassificationLabels {
  category: string;
  envelope: string;
  beneficiary: string;
  reimbursable: string;
  nature: string;
  recurring: string;
  costType: string;
  uncategorised: string;
  noEnvelope: string;
  notSet: string;
  natureOption: Record<string, string>;
  recurringOption: Record<string, string>;
  costTypeOption: Record<string, string>;
  beneficiaryOption: Record<string, string>;
  reimbursableOption: Record<string, string>;
}

/** The localized label of a catalogue leaf, or "Uncategorised" for a null key. */
export function finanzasCategoryLabel(
  key: string | null,
  catalogue: Pick<LocalizedCatalogue, "leaves">,
  labels: Pick<FinanzasClassificationLabels, "uncategorised">,
): string {
  if (key === null) return labels.uncategorised;
  return catalogue.leaves.find((leaf) => leaf.key === key)?.label ?? key;
}

function attributeLabel(
  value: string | null,
  options: Record<string, string>,
  notSet: string,
): string {
  if (!value) return notSet;
  return options[value] ?? value;
}

/** The five closed attributes as one readable line. */
export function finanzasAttributeSummary(
  value: Pick<
    FinanzasClassificationValue,
    "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable"
  >,
  labels: Pick<
    FinanzasClassificationLabels,
    | "natureOption"
    | "recurringOption"
    | "costTypeOption"
    | "beneficiaryOption"
    | "reimbursableOption"
    | "notSet"
  >,
): string {
  const parts = [
    attributeLabel(value.nature, labels.natureOption, labels.notSet),
    attributeLabel(value.recurring, labels.recurringOption, labels.notSet),
    attributeLabel(value.cost_type, labels.costTypeOption, labels.notSet),
    attributeLabel(value.beneficiary, labels.beneficiaryOption, labels.notSet),
    attributeLabel(value.reimbursable, labels.reimbursableOption, labels.notSet),
  ];
  return parts.join(" · ");
}
