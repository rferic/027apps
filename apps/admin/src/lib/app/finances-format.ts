import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";

export interface FinancesClassificationValue {
  category_key: string | null;
  nature: string | null;
  recurring: string | null;
  cost_type: string | null;
  beneficiary: string | null;
  reimbursable: string | null;
  envelope_id: string | null;
}

export interface FinancesClassificationLabels {
  category: string;
  envelope: string;
  beneficiary: string;
  reimbursable: string;
  nature: string;
  recurring: string;
  costType: string;
  uncategorised: string;
  noCategory: string;
  noEnvelope: string;
  envelopeHint: string;
  notSet: string;
  categorySearch: string;
  categorySearchEmpty: string;
  clearSearch: string;
  subscriptionHint: string;
  recurringSubscription: string;
  fixedSubscription: string;
  natureOption: Record<string, string>;
  recurringOption: Record<string, string>;
  costTypeOption: Record<string, string>;
  beneficiaryOption: Record<string, string>;
  reimbursableOption: Record<string, string>;
}

/** The localized label of a catalogue leaf, or "Uncategorised" for a null key. */
export function financesCategoryLabel(
  key: string | null,
  catalogue: Pick<LocalizedCatalogue, "leaves">,
  labels: Pick<FinancesClassificationLabels, "uncategorised">,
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
export function financesAttributeSummary(
  value: Pick<
    FinancesClassificationValue,
    "nature" | "recurring" | "cost_type" | "beneficiary" | "reimbursable"
  >,
  labels: Pick<
    FinancesClassificationLabels,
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
