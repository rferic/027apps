import type { ComponentType } from "react";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import FixtureOverview from "@027apps/fixture/admin/overview/page";
import DatesOverview from "@/components/dates/overview-page";
import DatesUpcoming from "@/components/dates/upcoming-page";
import PapersOverviewPage from "@/components/papers/overview-page";
import PapersPage from "@/components/papers/documents-page";
import FinancesCategoriesPage from "@/components/finances/categories-page";
import FinancesImports from "@027apps/finances/admin/imports/page";
import FinancesImportPage from "@/components/finances/import-page";
import FinancesBankAccountsPage from "@/components/finances/bank-accounts-page";
import FinancesMembersPage from "@/components/finances/members-page";
import FinancesMovementsPage from "@/components/finances/movements-page";
import FinancesOverviewPage from "@/components/finances/overview-page";
import FinancesBudgetsPage from "@/components/finances/budgets-page";
import FinancesRecurringPage from "@/components/finances/recurring-page";
import FinancesReportPage from "@/components/finances/report-page";
import FinancesRulesPage from "@/components/finances/rules-page";
import FinancesEnvelopesPage from "@/components/finances/envelopes-page";
import OweNoGroups from "@/components/owe-no/groups-page";
import OweNoOverview from "@027apps/owe-no/admin/overview/page";
import TodoOverviewPage from "@/components/todo/overview-page";
import RoutinesTodayPanelPage, { RoutinesAllPanelPage } from "@/components/routines/panel-pages";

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
  "dates/overview": DatesOverview,
  "dates/upcoming": DatesUpcoming,
  "papers/overview": PapersOverviewPage,
  "papers/papers": PapersPage,
  "fixture/overview": FixtureOverview,
  "finances/overview": FinancesOverviewPage,
  "finances/bank-accounts": FinancesBankAccountsPage,
  "finances/members": FinancesMembersPage,
  "finances/imports": FinancesImports,
  "finances/import": FinancesImportPage,
  "finances/movements": FinancesMovementsPage,
  "finances/recurring": FinancesRecurringPage,
  "finances/budgets": FinancesBudgetsPage,
  "finances/rules": FinancesRulesPage,
  "finances/envelopes": FinancesEnvelopesPage,
  "finances/report": FinancesReportPage,
  "finances/categories": FinancesCategoriesPage,
  "owe-no/overview": OweNoOverview,
  "owe-no/groups": OweNoGroups,
  "todo/overview": TodoOverviewPage,
  "routines/today": RoutinesTodayPanelPage,
  "routines/all": RoutinesAllPanelPage,
};
