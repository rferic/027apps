import {
  FINANZAS_CATEGORIES,
  FINANZAS_GROUPS,
  FINANZAS_LOCALES,
  type FinanzasCategory,
  type FinanzasGroup,
  type FinanzasLocale,
} from "./catalogue.generated";
import type {
  Beneficiary,
  CostType,
  Nature,
  Recurring,
  Reimbursable,
} from "./rules";

export {
  FINANZAS_CATEGORIES,
  FINANZAS_GROUPS,
  FINANZAS_LOCALES,
  type FinanzasCategory,
  type FinanzasGroup,
  type FinanzasLocale,
};

/** The five closed attribute domains (spec §5.2). */
export const FINANZAS_ATTRIBUTE_DOMAINS: {
  nature: readonly Nature[];
  recurring: readonly Recurring[];
  cost_type: readonly CostType[];
  beneficiary: readonly Beneficiary[];
  reimbursable: readonly Reimbursable[];
} = {
  nature: ["one_off", "subscription", "refund", "fee", "transfer"],
  recurring: ["yes", "no"],
  cost_type: ["fixed", "variable"],
  beneficiary: ["me", "partner", "children", "household", "others"],
  reimbursable: ["yes", "no", "pending"],
};

export interface LocalizedCatalogueGroup {
  key: string;
  label: string;
  sort_order: number;
}

export interface LocalizedCatalogueCategory {
  key: string;
  group_key: string;
  direction: "expense" | "income" | "internal";
  label: string;
  sort_order: number;
}

export interface LocalizedCatalogue {
  locale: FinanzasLocale;
  groups: LocalizedCatalogueGroup[];
  leaves: LocalizedCatalogueCategory[];
  categories: LocalizedCatalogueCategory[];
  attribute_domains: typeof FINANZAS_ATTRIBUTE_DOMAINS;
}

function normalizeLocale(locale: string | null | undefined): FinanzasLocale {
  const base = String(locale ?? "").toLowerCase().split("-")[0];
  return (FINANZAS_LOCALES as readonly string[]).includes(base)
    ? (base as FinanzasLocale)
    : "en";
}

function groupLabel(group: FinanzasGroup, locale: FinanzasLocale): string {
  return group.labels[locale] ?? group.labels.en;
}

function categoryLabel(category: FinanzasCategory, locale: FinanzasLocale): string {
  return category.labels[locale] ?? category.labels.en;
}

/**
 * The closed catalogue with labels in the requested locale. Groups and leaves
 * keep their stable order; an unsupported locale falls back to English.
 */
export function localizedCatalogue(locale: string | null | undefined): LocalizedCatalogue {
  const resolved = normalizeLocale(locale);
  const groups = [...FINANZAS_GROUPS]
    .sort((left, right) => left.sort_order - right.sort_order)
    .map((group) => ({
      key: group.key,
      label: groupLabel(group, resolved),
      sort_order: group.sort_order,
    }));
  const leaves = [...FINANZAS_CATEGORIES]
    .sort((left, right) => left.sort_order - right.sort_order)
    .map((category) => ({
      key: category.key,
      group_key: category.group_key,
      direction: category.direction,
      label: categoryLabel(category, resolved),
      sort_order: category.sort_order,
    }));
  return {
    locale: resolved,
    groups,
    leaves,
    categories: leaves,
    attribute_domains: FINANZAS_ATTRIBUTE_DOMAINS,
  };
}
