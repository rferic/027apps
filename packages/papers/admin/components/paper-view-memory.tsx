"use client";

import { useEffect } from "react";
import {
  paperViewMemoryAction,
  type PaperViewMode,
  type PaperViewStorage,
} from "../../src/preferences";

interface CatalogueProps {
  groups: readonly string[];
  categories: readonly { key: string; groupKey: string }[];
}

function browserStorage(): PaperViewStorage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/**
 * Remembers the last Papers view on this device. An explicit URL writes it to
 * `localStorage`; a plain list visit restores the stored folder view by
 * replacing the URL. No preference ever leaves the browser.
 */
export function PaperViewMemory({
  view,
  groupKey,
  categoryKey,
  explicit,
  groups,
  categories,
}: {
  view: PaperViewMode;
  groupKey?: string;
  categoryKey?: string;
  explicit: boolean;
  groups: readonly string[];
  categories: readonly { key: string; groupKey: string }[];
}) {
  useEffect(() => {
    if (typeof window === "undefined") return;
    const pathname = window.location.pathname;
    const search = window.location.search;
    const target = paperViewMemoryAction({
      explicit,
      view,
      groupKey: groupKey ?? null,
      categoryKey: categoryKey ?? null,
      catalogue: {
        groups: groups.map((key) => ({ key })),
        categories: categories.map((category) => ({
          key: category.key,
          groupKey: category.groupKey,
        })),
      },
      storage: browserStorage(),
      pathname,
      search,
    });
    if (target && `${pathname}${search}` !== target) {
      window.location.replace(target);
    }
  }, [view, groupKey, categoryKey, explicit, groups, categories]);

  return null;
}
