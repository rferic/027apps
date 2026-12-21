import {
  localizedCatalogue,
  requireCategory,
  type LocalizedDocumentCategory,
  type LocalizedDocumentGroup,
} from "./catalogue";
import {
  bandLabel,
  expiryLabel,
  projectExpiry,
  type ExpiryProjection,
  type ExpiryStatus,
} from "./expiry";
import type { DocumentState } from "./renewals";

/**
 * The documents list as a read-time projection (spec 2026-12-14 §6.2):
 * default order is expiry ascending with expired first and no-expiry last;
 * sorting by category uses the closed catalogue's group and category order;
 * filters cover category, group (key or list of its categories), state, expiry
 * status and `q` over holder, subject and the translated category name.
 */
export interface DocumentListDocument {
  id: string;
  holder_id: string;
  holder_name?: string | null;
  category_key: string;
  subject: string | null;
  state?: DocumentState;
  expires_on: string | null;
  archived_at?: string | null;
}

export interface DocumentListFilters {
  category_key?: string | null;
  /** A `group_key` (for example `vehicle`) or the category keys of the group. */
  group_key?: string | readonly string[] | null;
  state?: DocumentState | readonly DocumentState[] | null;
  expiry_status?: ExpiryStatus | readonly ExpiryStatus[] | null;
  q?: string | null;
  include_archived?: boolean;
}

export interface DocumentListOptions extends DocumentListFilters {
  /** Today in `localization.timezone`, as `YYYY-MM-DD`. */
  today: string;
  locale?: string | null;
  sort?: "expiry" | "category";
}

export interface ProjectedDocumentListItem<T extends DocumentListDocument> {
  document: T;
  category: LocalizedDocumentCategory;
  group: LocalizedDocumentGroup;
  expiry: ExpiryProjection;
  expiry_label: string;
  band_label: string | null;
}

function searchKey(value: string | null | undefined): string {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLocaleLowerCase()
    .trim();
}

function asList<T>(value: T | readonly T[] | null | undefined): T[] | null {
  if (value === null || value === undefined) return null;
  return Array.isArray(value) ? [...value] : [value as T];
}

function compareExpiry<T extends DocumentListDocument>(left: T, right: T): number {
  const a = left.expires_on;
  const b = right.expires_on;
  if (a === b) return left.id.localeCompare(right.id);
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

export function listDocuments<T extends DocumentListDocument>(
  documents: readonly T[],
  options: DocumentListOptions,
): ProjectedDocumentListItem<T>[] {
  const catalogue = localizedCatalogue(options.locale);
  const categoryByKey = new Map(catalogue.categories.map((category) => [category.key, category]));
  const groupByKey = new Map(catalogue.groups.map((group) => [group.key, group]));

  if (options.category_key) requireCategory(options.category_key);

  const groupFilter = options.group_key;
  const groupCategoryKeys =
    typeof groupFilter === "string"
      ? new Set(
          catalogue.categories
            .filter((category) => category.group_key === groupFilter)
            .map((category) => category.key),
        )
      : Array.isArray(groupFilter)
        ? new Set(groupFilter)
        : null;
  const stateFilter = asList(options.state);
  const statusFilter = asList(options.expiry_status);
  const query = searchKey(options.q);

  const rows: ProjectedDocumentListItem<T>[] = [];
  for (const document of documents) {
    if (!options.include_archived && document.archived_at) continue;
    const category = categoryByKey.get(document.category_key);
    if (!category) requireCategory(document.category_key);
    const foundCategory = category!;
    if (options.category_key && foundCategory.key !== options.category_key) continue;
    if (groupCategoryKeys && !groupCategoryKeys.has(foundCategory.key)) continue;
    if (stateFilter && document.state && !stateFilter.includes(document.state)) continue;
    if (stateFilter && !document.state && stateFilter.length > 0) continue;
    const expiry = projectExpiry(document.expires_on, options.today);
    if (statusFilter && !statusFilter.includes(expiry.expiry_status)) continue;
    if (query.length > 0) {
      const haystack = [
        document.holder_name,
        document.subject,
        foundCategory.label,
      ]
        .map((value) => searchKey(value))
        .join("\n");
      if (!haystack.includes(query)) continue;
    }
    const group = groupByKey.get(foundCategory.group_key)!;
    rows.push({
      document,
      category: foundCategory,
      group,
      expiry,
      expiry_label: expiryLabel(expiry, options.locale),
      band_label: bandLabel(expiry, options.locale),
    });
  }

  if (options.sort === "category") {
    rows.sort((left, right) => {
      const byGroup = left.group.sort_order - right.group.sort_order;
      if (byGroup !== 0) return byGroup;
      const byCategory = left.category.sort_order - right.category.sort_order;
      if (byCategory !== 0) return byCategory;
      return compareExpiry(left.document, right.document);
    });
  } else {
    rows.sort((left, right) => compareExpiry(left.document, right.document));
  }
  return rows;
}
