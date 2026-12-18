import { cache } from "react";
import { getInfra } from "@/lib/api/door";
import { loadModuleManifest } from "@/lib/module-manifests";
import type { PanelRole } from "@/lib/panel-guard";

export type PanelModuleState = "installed" | "active" | "disabled";

export interface PanelModuleNavItem {
  key: string;
  name: string;
  color?: string;
  state: PanelModuleState;
}

/**
 * Pages that stay routable but never appear as panel navigation entries.
 * Finances' import screen is a general action inside the module heading,
 * not a browse section, so it is hidden from the module tabs and sidebar.
 */
export function isHiddenModulePage(moduleKey: string, route: string): boolean {
  return moduleKey === "finances" && route === "import";
}

/** The manifest's admin pages minus the ones that are route-only. */
export function visibleModuleAdminPages<T extends { route: string }>(
  moduleKey: string,
  pages: readonly T[],
): T[] {
  return pages.filter((page) => !isHiddenModulePage(moduleKey, page.route));
}

function readState(value: unknown): PanelModuleState {
  if (value === "installed" || value === "disabled") return value;
  return "active";
}

/**
 * The modules that own a row in the panel sidebar (D27): every installed
 * module with at least one admin page the caller's role can open, whether it
 * is active or not. The menu orders them as the instance catalogue does, so a
 * disabled module stays reachable and opens its settings page directly.
 * Cached per request: the layout and the mobile drawer both ask for it.
 */
export const loadPanelModuleNav = cache(
  async (role: PanelRole): Promise<PanelModuleNavItem[]> => {
    let rows: Record<string, unknown>[] = [];
    try {
      const { settingsDeps } = await getInfra();
      const result = await settingsDeps.db.query(
        "select key, name, state from public.module_registry order by sort_order asc, installed_at desc, key desc",
      );
      rows = result.rows;
    } catch {
      // The panel still renders without module rows; the catalog explains why.
      return [];
    }

    const items: PanelModuleNavItem[] = [];
    for (const row of rows) {
      const key = String(row.key);
      const manifest = await loadModuleManifest(key);
      const pages = visibleModuleAdminPages(key, manifest?.admin_pages ?? []).filter(
        (page) => page.role !== "super_admin" || role === "super_admin",
      );
      if (pages.length === 0) continue;
      items.push({
        key,
        name: manifest?.name ?? String(row.name),
        color: manifest?.branding?.color,
        state: readState(row.state),
      });
    }
    return items;
  },
);
