import type { LocalizedDocumentCatalogue } from "./catalogue";
import type { DocumentCategoryColor, DocumentCategoryIcon } from "./catalogue.generated";

/**
 * Paper folders built from the closed catalogue. Counts are derived from the
 * already-loaded visible documents after the non-folder filters (search,
 * holder, state, expiry band, archived) and keep the catalogue order; empty
 * categories stay visible with count 0.
 */
export interface PaperFolderCategory {
  key: string;
  groupKey: string;
  label: string;
  color: DocumentCategoryColor;
  icon: DocumentCategoryIcon;
  count: number;
}

export interface PaperFolderGroup {
  key: string;
  label: string;
  color: DocumentCategoryColor;
  icon: DocumentCategoryIcon;
  count: number;
  categories: PaperFolderCategory[];
}

export function buildPaperFolders(
  catalogue: Pick<LocalizedDocumentCatalogue, "groups" | "categories">,
  categoryKeys: Iterable<string>,
): PaperFolderGroup[] {
  const counts = new Map<string, number>();
  for (const key of categoryKeys) counts.set(key, (counts.get(key) ?? 0) + 1);
  return [...catalogue.groups]
    .sort((left, right) => left.sort_order - right.sort_order)
    .map((group) => {
      const categories = catalogue.categories
        .filter((category) => category.group_key === group.key)
        .sort((left, right) => left.sort_order - right.sort_order)
        .map((category) => ({
          key: category.key,
          groupKey: category.group_key,
          label: category.label,
          color: category.color,
          icon: category.icon,
          count: counts.get(category.key) ?? 0,
        }));
      return {
        key: group.key,
        label: group.label,
        color: group.color,
        icon: group.icon,
        count: categories.reduce((sum, category) => sum + category.count, 0),
        categories,
      };
    });
}

export type PaperFolderPathResult =
  | { ok: true; groupKey?: string; categoryKey?: string }
  | { ok: false };

/**
 * Validates an explicit folder path against the closed catalogue. A category
 * names its own group, so a lone category resolves to it; an unknown group,
 * unknown category or mismatched pair is rejected.
 */
export function resolvePaperFolderPath(
  catalogue: Pick<LocalizedDocumentCatalogue, "groups" | "categories">,
  groupKey: string | undefined,
  categoryKey: string | undefined,
): PaperFolderPathResult {
  const groups = new Set(catalogue.groups.map((group) => group.key));
  const categories = new Map(catalogue.categories.map((category) => [category.key, category]));
  if (groupKey !== undefined && !groups.has(groupKey)) return { ok: false };
  if (categoryKey !== undefined) {
    const category = categories.get(categoryKey);
    if (!category) return { ok: false };
    if (groupKey !== undefined && category.group_key !== groupKey) return { ok: false };
    return { ok: true, groupKey: category.group_key, categoryKey };
  }
  return groupKey !== undefined ? { ok: true, groupKey } : { ok: true };
}
