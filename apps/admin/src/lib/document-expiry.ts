import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { localizedCatalogue } from "@027apps/documents/catalogue.js";
import type { Translator } from "@/lib/app/types";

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
}

export interface DocumentFilterOption {
  value: string;
  label: string;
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
  };
}

/** Group and category filter options from the closed catalogue, localized. */
export function documentListCatalogueOptions(locale: string | null | undefined): {
  groups: DocumentFilterOption[];
  categories: DocumentCategoryFilterOption[];
} {
  const catalogue = localizedCatalogue(locale);
  return {
    groups: catalogue.groups.map((group) => ({ value: group.key, label: group.label })),
    categories: catalogue.categories.map((category) => ({
      value: category.key,
      label: category.label,
      groupKey: category.group_key,
    })),
  };
}
