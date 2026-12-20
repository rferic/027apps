import type { ComponentType } from "react";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FixtureOverview from "@027apps/fixture/admin/overview/page";
import DocumentsHoldersPanelPage from "@/components/documents/holders-page";
import DocumentsOverviewPage from "@/components/documents/overview-page";
import DocumentsPage from "@/components/documents/documents-page";
import FinanzasImports from "@027apps/finanzas/admin/imports/page";
import FinanzasMembers from "@027apps/finanzas/admin/members/page";
import FinanzasOverview from "@027apps/finanzas/admin/overview/page";
import FinanzasReport from "@027apps/finanzas/admin/report/page";
import FinanzasRules from "@027apps/finanzas/admin/rules/page";
import FinanzasImportPage from "@/components/finanzas/import-page";
import OweNoGroups from "@/components/owe-no/groups-page";
import OweNoOverview from "@027apps/owe-no/admin/overview/page";
import TodoOverviewPage from "@/components/todo/overview-page";

/**
 * Static registry of module admin pages.
 *
 * Next/Turbopack cannot bundle a path built from route params, so every page a
 * module ships is imported here explicitly and keyed by `<module>/<route>`. The
 * manifest decides whether the route exists and who may see it; this map only
 * says which component renders it. A manifest page without an entry 404s: the
 * panel never renders a package's page from an untrusted path.
 */
export const MODULE_PAGES: Record<string, ComponentType<{ context: ModulePageContext }>> = {
  "documents/overview": DocumentsOverviewPage,
  "documents/documents": DocumentsPage,
  "documents/holders": DocumentsHoldersPanelPage,
  "fixture/overview": FixtureOverview,
  "finanzas/overview": FinanzasOverview,
  "finanzas/members": FinanzasMembers,
  "finanzas/imports": FinanzasImports,
  "finanzas/import": FinanzasImportPage,
  "finanzas/rules": FinanzasRules,
  "finanzas/report": FinanzasReport,
  "owe-no/overview": OweNoOverview,
  "owe-no/groups": OweNoGroups,
  "todo/overview": TodoOverviewPage,
};
