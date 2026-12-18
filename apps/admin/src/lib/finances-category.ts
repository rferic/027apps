import type {
  LocalizedCatalogue,
  LocalizedCatalogueCategory,
  LocalizedCatalogueGroup,
} from "@027apps/finances/catalogue.js";

export interface FinancesCategoryLookup {
  leaf: LocalizedCatalogueCategory;
  group: LocalizedCatalogueGroup;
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
