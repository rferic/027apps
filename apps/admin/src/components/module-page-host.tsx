import Link from "next/link";
import type { ReactNode } from "react";
import { notFound, redirect } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import { panelLocale } from "@/lib/panel-locale";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { requirePanel } from "@/lib/panel-guard";
import { loadModuleDetail } from "@/lib/panel-modules";
import { loadModuleManifest } from "@/lib/module-manifests";
import { loadModuleMessages } from "@/lib/module-messages";
import { MODULE_PAGES } from "@/lib/module-pages";
import { FinancesGroupBar } from "@/components/finances/group-bar";
import { listAccountsForPanel } from "@027apps/finances/accounts.js";
import { listImportOptions } from "@027apps/finances/movements.js";
import { PanelForbidden } from "@/components/panel-forbidden";
import {
  ModuleBreadcrumb,
  ModuleTabs,
  ModuleUnavailable,
  type ModuleWorkspaceRole,
} from "@/components/module-workspace";
import { getInfra } from "@/lib/api/door";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import type { Locale } from "@027apps/i18n/types.js";

/**
 * Renders one page of a module.
 *
 * Three gates before rendering: the manifest must declare the route, the module
 * must be `active`, and the page's role must reach the caller. The component
 * comes from the static registry, never from a path built with the route
 * params. An unknown route and a missing component are the same 404; an
 * installed-but-inactive module renders a clear unavailable screen that links
 * to its settings page, where it can be configured and activated.
 * `/panel/<key>/settings` is a separate built-in page that stays reachable
 * while disabled.
 */
async function renderForbidden(user: Parameters<typeof panelLocale>[0]) {
  const locale = panelLocale(user);
  const messages = await loadPanelMessages(locale);
  return <PanelForbidden locale={locale} messages={messages} user={user} />;
}

/** The manifest and module must both exist before any page or state check. */
async function resolveModule(moduleKey: string, locale: Locale) {
  const manifest = await loadModuleManifest(moduleKey);
  if (!manifest) notFound();
  const detail = await loadModuleDetail(moduleKey, locale);
  if (!detail.ok) notFound();
  return { manifest, pages: manifest.admin_pages ?? [], detail };
}

type AdminPage = NonNullable<Awaited<ReturnType<typeof loadModuleManifest>>>["admin_pages"][number];

/**
 * The declared page for the route, or a redirect to settings when an active
 * module has no overview. `null` means the page exists but the caller's role
 * cannot open it.
 */
function resolveAdminPage(
  pages: AdminPage[],
  route: string,
  role: ModuleWorkspaceRole,
  base: string,
): AdminPage | null {
  const page = pages.find((candidate) => candidate.route === route);
  if (!page) {
    if (route === "overview") redirect(`${base}/settings`);
    notFound();
  }
  if (page.role === "super_admin" && role !== "super_admin") return null;
  return page;
}

function pageLabel(route: string, page: AdminPage, moduleMessages: Record<string, string>) {
  return route === "overview" ? undefined : t(page.label, moduleMessages);
}

interface FinanceGroupChrome {
  id: string;
  name: string;
  role: string;
  isMember: boolean;
  banks: { id: string; name: string }[];
}

interface FinanceWorkspace {
  active: boolean;
  group: FinanceGroupChrome | null;
  query: Record<string, string>;
  selectedBankId: string | null;
  chooserRoot: boolean;
  dataRoute: boolean;
}

function firstSearchParam(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : value?.[0];
}

function stringQuery(searchParams: Record<string, string | string[] | undefined>): Record<string, string> {
  const record: Record<string, string> = {};
  for (const [key, raw] of Object.entries(searchParams)) {
    const value = firstSearchParam(raw);
    if (value) record[key] = value;
  }
  return record;
}

/** Routes a panel admin without membership can open: read-only bank accounts and member management. */
const FINANCE_ADMIN_ROUTES = new Set(["members", "bank-accounts"]);

// eslint-disable-next-line complexity
async function resolveFinanceWorkspace(input: {
  moduleKey: string;
  route: string;
  searchParams: Record<string, string | string[] | undefined>;
  base: string;
  db: Parameters<typeof listImportOptions>[0]["db"];
  userId: string;
  callerRole: ModuleWorkspaceRole;
}): Promise<FinanceWorkspace> {
  const active = input.moduleKey === "finances";
  const empty: FinanceWorkspace = {
    active,
    group: null,
    query: {},
    selectedBankId: null,
    chooserRoot: active && input.route === "overview",
    dataRoute: false,
  };
  if (!active) return empty;
  const requestedAccountId = (firstSearchParam(input.searchParams.account) ?? "").trim();
  if (requestedAccountId === "") {
    if (input.route !== "overview") redirect(input.base);
    return empty;
  }
  const isPanelAdmin = input.callerRole === "admin" || input.callerRole === "super_admin";
  let group: FinanceGroupChrome;
  if (isPanelAdmin) {
    // The panel is the instance administration surface: it lists and manages
    // every group, including groups the admin is not a member of (creating a
    // group for another owner and rescuing an orphaned group). Non-member
    // admins stay read-only on group data; only the management pages open.
    const accounts = await listAccountsForPanel({ db: input.db }, input.userId, {
      includeAll: true,
    });
    const match = accounts.find((account) => account.id === requestedAccountId);
    if (!match) redirect(input.base);
    group = {
      id: match.id,
      name: match.name,
      role: match.role ?? "none",
      isMember: match.is_member,
      banks: match.bank_accounts
        .filter((bank) => bank.archived_at === null)
        .map((bank) => ({ id: bank.id, name: bank.name })),
    };
  } else {
    const options = await listImportOptions({ db: input.db }, input.userId);
    const match = options.accounts.find((account) => account.id === requestedAccountId);
    if (!match) redirect(input.base);
    group = {
      id: match.id,
      name: match.name,
      role: match.role,
      isMember: true,
      banks: match.bank_accounts.map((bank) => ({ id: bank.id, name: bank.name })),
    };
  }
  const query = stringQuery(input.searchParams);
  let selectedBankId: string | null = null;
  if (group.banks.length > 1) {
    const rawBank = query.bank_account ?? "";
    selectedBankId = group.banks.some((bank) => bank.id === rawBank) ? rawBank : null;
  }
  // The group overview no longer exists: legacy `/panel/finances?account=...`
  // links land on the group's Movimientos tab (or Members for a non-member
  // panel admin), keeping the bank filter when it applies.
  if (input.route === "overview") {
    const target = group.isMember ? "movements" : "members";
    const params = new URLSearchParams({ account: group.id });
    if (group.isMember && selectedBankId) params.set("bank_account", selectedBankId);
    redirect(`${input.base}/${target}?${params.toString()}`);
  }
  if (!group.isMember && !FINANCE_ADMIN_ROUTES.has(input.route)) {
    redirect(`${input.base}/members?account=${encodeURIComponent(group.id)}`);
  }
  return {
    active,
    group,
    query,
    selectedBankId,
    chooserRoot: false,
    dataRoute:
      group.isMember &&
      (input.route === "report" ||
        input.route === "movements" ||
        input.route === "recurring" ||
        input.route === "budgets"),
  };
}

// eslint-disable-next-line complexity
export async function ModulePageHost({
  moduleKey,
  route,
  searchParams = {},
}: {
  moduleKey: string;
  route: string;
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const gate = await requirePanel("admin");
  if ("denied" in gate) return renderForbidden(gate.user);

  const locale = panelLocale(gate.user);
  const { manifest, pages, detail } = await resolveModule(moduleKey, locale);
  const messages = await loadPanelMessages(locale);
  const moduleMessages = await loadModuleMessages(moduleKey, locale);
  const role: ModuleWorkspaceRole = gate.user.role;
  const base = `/panel/${encodeURIComponent(moduleKey)}`;

  if (detail.module.state !== "active") {
    return (
      <section className="flex flex-col gap-5">
        <ModuleBreadcrumb
          moduleKey={moduleKey}
          moduleName={detail.module.name}
          messages={messages}
        />
        <ModuleTabs
          moduleKey={moduleKey}
          route={route}
          pages={pages}
          role={role}
          messages={messages}
          moduleMessages={moduleMessages}
        />
        <ModuleUnavailable
          module={detail.module}
          moduleKey={moduleKey}
          color={manifest.branding?.color}
          messages={messages}
        />
      </section>
    );
  }

  // A module without an overview falls back to the page that can configure and
  // activate it; any other undeclared route is a real 404.
  const page = resolveAdminPage(pages, route, role, base);
  if (!page) return renderForbidden(gate.user);

  const Page = MODULE_PAGES[`${moduleKey}/${route}`];
  if (!Page) notFound();

  // The page gets the platform connection and the caller the gates approved;
  // it reuses the module's service instead of calling its own API over HTTP.
  const { settingsDeps } = await getInfra();
  const context: ModulePageContext = {
    moduleKey,
    caller: { kind: "session", userId: gate.user.id, role: gate.user.role },
    db: settingsDeps.db,
    locale,
    messages: moduleMessages,
    searchParams,
    linkComponent: Link,
  };

  // Finances is group-first: the module root without `account` is the group
  // chooser, every other workspace page requires an accessible group and the
  // group header carries the shared bank-account filter on data views.
  const financeWorkspace = await resolveFinanceWorkspace({
    moduleKey,
    route,
    searchParams,
    base,
    db: settingsDeps.db,
    userId: gate.user.id,
    callerRole: role,
  });
  const financeGroup = financeWorkspace.group;
  const financeChooserRoot = financeWorkspace.chooserRoot;
  const isFinances = financeWorkspace.active;
  // A panel admin who is not a member can only open the group overview and
  // members page; group data and write routes stay membership-scoped.
  const modulePages =
    isFinances && financeGroup !== null && !financeGroup.isMember
      ? pages.filter((candidate) => FINANCE_ADMIN_ROUTES.has(candidate.route))
      : pages;
  // Importing is a general action inside a group workspace, never a tab: the
  // link sits beside the module tabs and is hidden on the import subpage.
  let importAction: ReactNode = null;
  if (isFinances && financeGroup !== null && financeGroup.isMember && route !== "import") {
    const importParams = new URLSearchParams({ account: financeGroup.id });
    if (financeWorkspace.selectedBankId) {
      importParams.set("bank_account", financeWorkspace.selectedBankId);
    }
    importAction = (
      <Link
        href={`${base}/import?${importParams.toString()}`}
        className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-control bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        data-testid="finances-open-import"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="16"
          height="16"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 4v11" />
          <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
          <path d="M4 19h16" />
        </svg>
        {t("Import statement", moduleMessages)}
      </Link>
    );
  }

  return (
    <section className="flex flex-col gap-5">
      <ModuleBreadcrumb
        moduleKey={moduleKey}
        moduleName={detail.module.name}
        currentLabel={
          financeChooserRoot || (isFinances && route === "overview")
            ? undefined
            : pageLabel(route, page, moduleMessages)
        }
        messages={messages}
      />
      {financeGroup ? (
        <FinancesGroupBar
          moduleKey={moduleKey}
          accountId={financeGroup.id}
          groupName={financeGroup.name}
          role={financeGroup.role}
          banks={financeGroup.banks}
          selectedBankId={financeWorkspace.selectedBankId}
          basePath={`${base}/${route}`}
          query={financeWorkspace.query}
          messages={moduleMessages}
          showBankFilter={financeWorkspace.dataRoute}
        />
      ) : null}
      {financeChooserRoot ? null : (
        <ModuleTabs
          moduleKey={moduleKey}
          route={route}
          pages={modulePages}
          role={role}
          messages={messages}
          moduleMessages={moduleMessages}
          accountId={financeGroup?.id ?? null}
          bankAccountId={financeGroup ? financeWorkspace.selectedBankId : null}
          hideOverview={isFinances && financeGroup !== null}
          action={importAction}
        />
      )}
      <Page context={context} />
    </section>
  );
}
