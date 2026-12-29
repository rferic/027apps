import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import {
  localizedCatalogue,
  type DocumentCategoryColor,
} from "@027apps/papers/catalogue.js";
import type { Translator } from "@/lib/app/types";
import type { IconName } from "@027apps/core/icons";

/** Copy of the documents list filters and order controls (panel and PWA). */
export interface DocumentListLabels {
  search: string;
  category: string;
  group: string;
  allCategories: string;
  allGroups: string;
  sortBy: string;
  sortExpiry: string;
  sortCategory: string;
  filter: string;
  state: string;
  allStates: string;
  pending: string;
  inProgress: string;
  renewed: string;
  expiry: string;
  allExpiryStatuses: string;
  noExpiryDate: string;
  expired: string;
  due7: string;
  due30: string;
  due60: string;
  upToDate: string;
  includeArchived: string;
  filters: string;
  clearFilters: string;
}

export interface DocumentFilterOption {
  value: string;
  label: string;
  color?: DocumentCategoryColor;
  icon?: IconName;
}

export interface DocumentCategoryFilterOption extends DocumentFilterOption {
  groupKey: string;
}

/** Panel labels, translated through the panel's core catalogue. */
export function panelDocumentListLabels(messages: TranslationMap): DocumentListLabels {
  return {
    search: t("Search documents", messages),
    category: t("Category", messages),
    group: t("Group", messages),
    allCategories: t("All categories", messages),
    allGroups: t("All groups", messages),
    sortBy: t("Sort by", messages),
    sortExpiry: t("Expiry date", messages),
    sortCategory: t("Category order", messages),
    filter: t("Filter", messages),
    state: t("State", messages),
    allStates: t("All states", messages),
    pending: t("Pending", messages),
    inProgress: t("In progress", messages),
    renewed: t("Renewed", messages),
    expiry: t("Expiry", messages),
    allExpiryStatuses: t("All expiry states", messages),
    noExpiryDate: t("No expiry date", messages),
    expired: t("Expired", messages),
    due7: t("≤ {days} days", messages, { days: 7 }),
    due30: t("≤ {days} days", messages, { days: 30 }),
    due60: t("≤ {days} days", messages, { days: 60 }),
    upToDate: t("Up to date", messages),
    includeArchived: t("Include archived", messages),
    filters: t("Filters", messages),
    clearFilters: t("Clear filters", messages),
  };
}

/** PWA labels, translated with the app's request-locale translator. */
export function appDocumentListLabels(tr: Translator): DocumentListLabels {
  return {
    search: tr("Search documents"),
    category: tr("Category"),
    group: tr("Group"),
    allCategories: tr("All categories"),
    allGroups: tr("All groups"),
    sortBy: tr("Sort by"),
    sortExpiry: tr("Expiry date"),
    sortCategory: tr("Category order"),
    filter: tr("Filter"),
    state: tr("State"),
    allStates: tr("All states"),
    pending: tr("Pending"),
    inProgress: tr("In progress"),
    renewed: tr("Renewed"),
    expiry: tr("Expiry"),
    allExpiryStatuses: tr("All expiry states"),
    noExpiryDate: tr("No expiry date"),
    expired: tr("Expired"),
    due7: tr("≤ {days} days", { days: 7 }),
    due30: tr("≤ {days} days", { days: 30 }),
    due60: tr("≤ {days} days", { days: 60 }),
    upToDate: tr("Up to date"),
    includeArchived: tr("Include archived"),
    filters: tr("Filters"),
    clearFilters: tr("Clear filters"),
  };
}

/** Group and category filter options from the closed catalogue, localized. */
export function documentListCatalogueOptions(locale: string | null | undefined): {
  groups: DocumentFilterOption[];
  categories: DocumentCategoryFilterOption[];
} {
  const catalogue = localizedCatalogue(locale);
  return {
    groups: catalogue.groups.map((group) => ({
      value: group.key,
      label: group.label,
      color: group.color,
      icon: group.icon,
    })),
    categories: catalogue.categories.map((category) => ({
      value: category.key,
      label: category.label,
      groupKey: category.group_key,
      color: category.color,
      icon: category.icon,
    })),
  };
}
