/**
 * Per-device Papers list view preference. The panel and the PWA persist it in
 * `localStorage` (and Android in its own preferences); it is never sent to the
 * server. The value is one JSON object: `Todos` (`all`) or the folder browser
 * (`folders`) with the last opened group/category. Anything malformed,
 * unknown or no longer in the closed catalogue falls back to `All`.
 */
export type PaperViewMode = "all" | "folders";

export interface PaperViewPreference {
  view: PaperViewMode;
  groupKey?: string;
  categoryKey?: string;
}

export interface PaperViewStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export interface PaperViewCatalogue {
  groups: readonly { key: string }[];
  categories: readonly { key: string; groupKey?: string; group_key?: string }[];
}

export const PAPER_VIEW_STORAGE_KEY = "027apps.papers.view";

const KEY_PATTERN = /^[a-z0-9_.-]{1,64}$/;

export function defaultPaperViewPreference(): PaperViewPreference {
  return { view: "all" };
}

/** Parses the stored JSON; any invalid value is the default `All` view. */
export function parsePaperViewPreference(raw: string | null | undefined): PaperViewPreference {
  if (raw === null || raw === undefined || raw.trim() === "") return defaultPaperViewPreference();
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return defaultPaperViewPreference();
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return defaultPaperViewPreference();
  }
  const record = parsed as Record<string, unknown>;
  if (record.view === "all") return defaultPaperViewPreference();
  if (record.view !== "folders") return defaultPaperViewPreference();
  const groupKey = record.groupKey;
  const categoryKey = record.categoryKey;
  if (groupKey !== undefined && (typeof groupKey !== "string" || !KEY_PATTERN.test(groupKey))) {
    return defaultPaperViewPreference();
  }
  if (
    categoryKey !== undefined &&
    (typeof categoryKey !== "string" || !KEY_PATTERN.test(categoryKey))
  ) {
    return defaultPaperViewPreference();
  }
  if (categoryKey !== undefined && groupKey === undefined) return defaultPaperViewPreference();
  return {
    view: "folders",
    ...(groupKey !== undefined ? { groupKey } : {}),
    ...(categoryKey !== undefined ? { categoryKey } : {}),
  };
}

export function serializePaperViewPreference(preference: PaperViewPreference): string {
  if (preference.view !== "folders") return JSON.stringify({ view: "all" });
  const stored: Record<string, string> = { view: "folders" };
  if (preference.groupKey) stored.groupKey = preference.groupKey;
  if (preference.categoryKey) stored.categoryKey = preference.categoryKey;
  return JSON.stringify(stored);
}

/** Rejects keys that are not in the closed catalogue, falling back to `All`. */
export function validatePaperViewPreference(
  preference: PaperViewPreference,
  catalogue: PaperViewCatalogue,
): PaperViewPreference {
  if (preference.view !== "folders") return defaultPaperViewPreference();
  const groups = new Set(catalogue.groups.map((group) => group.key));
  const categories = new Map(
    catalogue.categories.map((category) => [
      category.key,
      category.groupKey ?? category.group_key ?? "",
    ]),
  );
  if (preference.groupKey !== undefined && !groups.has(preference.groupKey)) {
    return defaultPaperViewPreference();
  }
  if (preference.categoryKey !== undefined) {
    if (preference.groupKey === undefined) return defaultPaperViewPreference();
    const categoryGroup = categories.get(preference.categoryKey);
    if (categoryGroup === undefined || categoryGroup !== preference.groupKey) {
      return defaultPaperViewPreference();
    }
  }
  return {
    view: "folders",
    ...(preference.groupKey !== undefined ? { groupKey: preference.groupKey } : {}),
    ...(preference.categoryKey !== undefined ? { categoryKey: preference.categoryKey } : {}),
  };
}

export function readPaperViewPreference(
  storage: PaperViewStorage | null | undefined,
): PaperViewPreference {
  if (!storage) return defaultPaperViewPreference();
  try {
    return parsePaperViewPreference(storage.getItem(PAPER_VIEW_STORAGE_KEY));
  } catch {
    return defaultPaperViewPreference();
  }
}

export function writePaperViewPreference(
  storage: PaperViewStorage | null | undefined,
  preference: PaperViewPreference,
): void {
  if (!storage) return;
  try {
    storage.setItem(PAPER_VIEW_STORAGE_KEY, serializePaperViewPreference(preference));
  } catch {
    // A browser that denies storage simply keeps the default view.
  }
}

/** Query params for a preference, preserving unrelated existing params. */
export function paperViewSearchParams(
  preference: PaperViewPreference,
  existing?: string | URLSearchParams,
): URLSearchParams {
  const params = new URLSearchParams(existing ?? "");
  if (preference.view === "folders") {
    params.set("view", "folders");
    if (preference.groupKey) params.set("group_key", preference.groupKey);
    else params.delete("group_key");
    if (preference.categoryKey) params.set("category_key", preference.categoryKey);
    else params.delete("category_key");
  } else {
    params.set("view", "all");
    params.delete("group_key");
    params.delete("category_key");
  }
  return params;
}

export interface PaperViewMemoryInput {
  /** The URL already carries a view or filters: sync it instead of restoring. */
  explicit: boolean;
  view: PaperViewMode;
  groupKey?: string | null;
  categoryKey?: string | null;
  catalogue: PaperViewCatalogue;
  storage: PaperViewStorage | null;
  pathname: string;
  search?: string;
}

/**
 * One client-side memory step. An explicit URL writes the validated view into
 * storage and needs no navigation. A plain list visit restores the stored
 * folder view by returning the URL to replace, or null to stay on `All`.
 */
export function paperViewMemoryAction(input: PaperViewMemoryInput): string | null {
  if (input.explicit) {
    const fromUrl: PaperViewPreference =
      input.view === "folders"
        ? {
            view: "folders",
            ...(input.groupKey ? { groupKey: input.groupKey } : {}),
            ...(input.categoryKey ? { categoryKey: input.categoryKey } : {}),
          }
        : defaultPaperViewPreference();
    writePaperViewPreference(input.storage, validatePaperViewPreference(fromUrl, input.catalogue));
    return null;
  }
  const stored = validatePaperViewPreference(
    readPaperViewPreference(input.storage),
    input.catalogue,
  );
  if (stored.view !== "folders") return null;
  const query = paperViewSearchParams(stored, input.search ?? "").toString();
  return query ? `${input.pathname}?${query}` : input.pathname;
}
