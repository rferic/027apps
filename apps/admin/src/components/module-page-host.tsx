import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { t } from "@027apps/i18n/t.js";
import { panelLocale } from "@/lib/panel-locale";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { requirePanel } from "@/lib/panel-guard";
import { loadModuleDetail } from "@/lib/panel-modules";
import { loadModuleManifest } from "@/lib/module-manifests";
import { loadModuleMessages } from "@/lib/module-messages";
import { MODULE_PAGES } from "@/lib/module-pages";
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
  return (
    <section className="flex flex-col gap-5">
      <ModuleBreadcrumb
        moduleKey={moduleKey}
        moduleName={detail.module.name}
        currentLabel={pageLabel(route, page, moduleMessages)}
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
      <Page context={context} />
    </section>
  );
}
