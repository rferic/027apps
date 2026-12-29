import type { IconName } from "@027apps/core/icons";
import {
  FINANCES_CATEGORIES,
  FINANCES_COLOR_SLOTS,
  FINANCES_GROUPS,
  FINANCES_LOCALES,
  type FinancesCategory,
  type FinancesColorSlot,
  type FinancesGroup,
  type FinancesLocale,
} from "./catalogue.generated";
import type {
  Beneficiary,
  CostType,
  Nature,
  Recurring,
  Reimbursable,
} from "./rules";

export {
  FINANCES_CATEGORIES,
  FINANCES_COLOR_SLOTS,
  FINANCES_GROUPS,
  FINANCES_LOCALES,
  type FinancesCategory,
  type FinancesColorSlot,
  type FinancesGroup,
  type FinancesLocale,
};

/** The five closed attribute domains (spec §5.2). */
export const FINANCES_ATTRIBUTE_DOMAINS: {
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
  color_slot: FinancesColorSlot;
  icon: IconName;
}

export interface LocalizedCatalogueCategory {
  key: string;
  group_key: string;
  direction: "expense" | "income" | "internal";
  label: string;
  sort_order: number;
  icon: IconName;
}

export interface LocalizedCatalogue {
  locale: FinancesLocale;
  groups: LocalizedCatalogueGroup[];
  leaves: LocalizedCatalogueCategory[];
  categories: LocalizedCatalogueCategory[];
  attribute_domains: typeof FINANCES_ATTRIBUTE_DOMAINS;
}

function normalizeLocale(locale: string | null | undefined): FinancesLocale {
  const base = String(locale ?? "").toLowerCase().split("-")[0];
  return (FINANCES_LOCALES as readonly string[]).includes(base)
    ? (base as FinancesLocale)
    : "en";
}

function groupLabel(group: FinancesGroup, locale: FinancesLocale): string {
  return group.labels[locale] ?? group.labels.en;
}

function categoryLabel(category: FinancesCategory, locale: FinancesLocale): string {
  return category.labels[locale] ?? category.labels.en;
}

/**
 * The closed catalogue with labels in the requested locale. Groups and leaves
 * keep their stable order; an unsupported locale falls back to English.
 */
export function localizedCatalogue(locale: string | null | undefined): LocalizedCatalogue {
  const resolved = normalizeLocale(locale);
  const groups = [...FINANCES_GROUPS]
    .sort((left, right) => left.sort_order - right.sort_order)
    .map((group) => ({
      key: group.key,
      label: groupLabel(group, resolved),
      sort_order: group.sort_order,
      color_slot: group.color_slot,
      icon: group.icon,
    }));
  const leaves = [...FINANCES_CATEGORIES]
    .sort((left, right) => left.sort_order - right.sort_order)
    .map((category) => ({
      key: category.key,
      group_key: category.group_key,
      direction: category.direction,
      label: categoryLabel(category, resolved),
      sort_order: category.sort_order,
      icon: category.icon,
    }));
  return {
    locale: resolved,
    groups,
    leaves,
    categories: leaves,
    attribute_domains: FINANCES_ATTRIBUTE_DOMAINS,
  };
}
