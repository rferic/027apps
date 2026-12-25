import {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_COLORS,
  DOCUMENT_CATEGORY_ICONS,
  DOCUMENT_EXPIRY_LABELS,
  DOCUMENT_GROUPS,
  DOCUMENT_LOCALES,
  DOCUMENT_STATES,
  type DocumentCategory,
  type DocumentCategoryColor,
  type DocumentCategoryIcon,
  type DocumentGroup,
  type DocumentLabelSet,
  type DocumentLocale,
} from "./catalogue.generated";

export {
  DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_COLORS,
  DOCUMENT_CATEGORY_ICONS,
  DOCUMENT_EXPIRY_LABELS,
  DOCUMENT_GROUPS,
  DOCUMENT_LOCALES,
  DOCUMENT_STATES,
  type DocumentCategory,
  type DocumentCategoryColor,
  type DocumentCategoryIcon,
  type DocumentGroup,
  type DocumentLabelSet,
  type DocumentLocale,
};

export interface LocalizedDocumentGroup {
  key: string;
  label: string;
  sort_order: number;
  color: DocumentCategoryColor;
  icon: DocumentCategoryIcon;
}

export interface LocalizedDocumentCategory {
  key: string;
  group_key: string;
  label: string;
  sort_order: number;
  is_fallback: boolean;
  color: DocumentCategoryColor;
  icon: DocumentCategoryIcon;
}

export interface LocalizedDocumentCatalogue {
  locale: DocumentLocale;
  groups: LocalizedDocumentGroup[];
  categories: LocalizedDocumentCategory[];
}

function normalizeLocale(locale: string | null | undefined): DocumentLocale {
  const base = String(locale ?? "").toLowerCase().split("-")[0];
  return (DOCUMENT_LOCALES as readonly string[]).includes(base)
    ? (base as DocumentLocale)
    : "en";
}

function translated(row: { labels: Record<DocumentLocale, string> }, locale: DocumentLocale): string {
  return row.labels[locale] ?? row.labels.en;
}

/** The closed category catalogue with labels in the requested locale. */
export function localizedCatalogue(locale: string | null | undefined): LocalizedDocumentCatalogue {
  const resolved = normalizeLocale(locale);
  const groups = [...DOCUMENT_GROUPS]
    .sort((left, right) => left.sort_order - right.sort_order)
    .map((group) => ({
      key: group.key,
      label: translated(group, resolved),
      sort_order: group.sort_order,
      color: group.color,
      icon: group.icon,
    }));
  const categories = [...DOCUMENT_CATEGORIES]
    .sort((left, right) => left.sort_order - right.sort_order)
    .map((category) => ({
      key: category.key,
      group_key: category.group_key,
      label: translated(category, resolved),
      sort_order: category.sort_order,
      is_fallback: category.is_fallback,
      color: category.color,
      icon: category.icon,
    }));
  return { locale: resolved, groups, categories };
}

export class CategoryNotFoundError extends Error {
  readonly code = "category_not_found";

  constructor(key: string) {
    super(`category_not_found: ${key}`);
    this.name = "CategoryNotFoundError";
  }
}

export function findCategory(key: string): DocumentCategory | undefined {
  return DOCUMENT_CATEGORIES.find((category) => category.key === key);
}

/**
 * Resolves a category key against the closed catalogue. Unknown keys are
 * rejected with `category_not_found` and never created on the fly.
 */
export function requireCategory(key: string): DocumentCategory {
  const category = findCategory(key);
  if (!category) throw new CategoryNotFoundError(key);
  return category;
}
