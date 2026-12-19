import type {
  LocalizedCatalogue,
  LocalizedCatalogueCategory,
  LocalizedCatalogueGroup,
} from "@027apps/finances/catalogue.js";

export interface FinancesCategoryLookup {
  leaf: LocalizedCatalogueCategory;
  group: LocalizedCatalogueGroup;
}

export interface FinancesVisibleCategoryGroup {
  group: LocalizedCatalogueGroup;
  leaves: LocalizedCatalogueCategory[];
}

/** Case- and diacritic-insensitive search normalisation. */
export function normalizeFinancesSearch(value: string): string {
  return value
    .toLocaleLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "");
}

/**
 * Filters the closed catalogue by localized leaf/group label or stable key,
 * accent- and case-insensitively. A group whose label matches keeps all its
 * leaves; otherwise only matching leaves remain; empty groups disappear.
 */
export function filterFinancesCatalogue(
  catalogue: Pick<LocalizedCatalogue, "groups" | "leaves">,
  query: string,
): FinancesVisibleCategoryGroup[] {
  const needle = normalizeFinancesSearch(query.trim());
  return catalogue.groups
    .map((group) => {
      const leaves = catalogue.leaves.filter((leaf) => leaf.group_key === group.key);
      if (leaves.length === 0) return null;
      if (needle === "") return { group, leaves };
      const groupMatches =
        normalizeFinancesSearch(group.label).includes(needle) ||
        normalizeFinancesSearch(group.key).includes(needle);
      const matchingLeaves = leaves.filter(
        (leaf) =>
          normalizeFinancesSearch(leaf.label).includes(needle) ||
          normalizeFinancesSearch(leaf.key).includes(needle),
      );
      if (!groupMatches && matchingLeaves.length === 0) return null;
      return { group, leaves: groupMatches ? leaves : matchingLeaves };
    })
    .filter((entry): entry is FinancesVisibleCategoryGroup => entry !== null);
}

/** Resolves a leaf key to its leaf and parent group (colour slot and icon). */
export function financesCategoryLookup(
  key: string | null | undefined,
  catalogue: Pick<LocalizedCatalogue, "groups" | "leaves">,
): FinancesCategoryLookup | null {
  if (!key) return null;
  const leaf = catalogue.leaves.find((entry) => entry.key === key);
  if (!leaf) return null;
  const group = catalogue.groups.find((entry) => entry.key === leaf.group_key);
  if (!group) return null;
  return { leaf, group };
}

/** Resolves a group key to its catalogue entry. */
export function financesGroupLookup(
  key: string | null | undefined,
  catalogue: Pick<LocalizedCatalogue, "groups">,
): LocalizedCatalogueGroup | null {
  if (!key) return null;
  return catalogue.groups.find((entry) => entry.key === key) ?? null;
}
