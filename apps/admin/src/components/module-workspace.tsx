import Link from "next/link";
import type { ReactNode } from "react";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import type { ModuleManifest } from "@027apps/core/modules/manifest.js";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { ModuleIcon } from "@/components/ui/module-icon";
import type { ModuleDetail, ModuleState } from "@/lib/panel-modules";
import { visibleModuleAdminPages } from "@/lib/panel-module-nav";

export type ModuleWorkspaceRole = "user" | "admin" | "super_admin";

const linkClasses =
  "hover:text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

/**
 * Workspace breadcrumb shared by every module screen: `Platform / <module>`
 * plus the page currently open when there is one.
 */
export function ModuleBreadcrumb({
  moduleKey,
  moduleName,
  currentLabel,
  messages,
}: {
  moduleKey: string;
  moduleName: string;
  currentLabel?: string;
  messages: TranslationMap;
}) {
  const base = `/panel/${encodeURIComponent(moduleKey)}`;
  return (
    <nav aria-label={t("Breadcrumb", messages)} className="text-xs text-muted-foreground">
      <Link href="/panel" className={linkClasses}>
        {t("Platform", messages)}
      </Link>
      <span aria-hidden="true"> / </span>
      <Link href={base} className={linkClasses}>
        {moduleName}
      </Link>
      {currentLabel ? (
        <>
          <span aria-hidden="true"> / </span>
          <span className="font-semibold text-foreground">{currentLabel}</span>
        </>
      ) : null}
    </nav>
  );
}

/**
 * The module's own pages, plus its built-in Settings page, as tabs. The
 * manifest decides which pages exist and who may open them; a page the caller
 * cannot reach is not advertised. `settings` is reserved in the manifest, so
 * this tab is always the built-in page.
 */
export function ModuleTabs({
  moduleKey,
  route,
  pages,
  role,
  messages,
  moduleMessages,
  accountId = null,
  bankAccountId = null,
  hideOverview = false,
  action = null,
}: {
  moduleKey: string;
  route: string;
  pages: ModuleManifest["admin_pages"];
  role: ModuleWorkspaceRole;
  messages: TranslationMap;
  moduleMessages: Record<string, string>;
  /** Selected group and bank filter, kept on the module links of a group workspace. */
  accountId?: string | null;
  bankAccountId?: string | null;
  /** A module's `overview` is its entry/chooser, never a tab inside a group workspace. */
  hideOverview?: boolean;
  /** A module-wide action rendered at the end of the tab row (never a tab itself). */
  action?: ReactNode;
}) {
  const base = `/panel/${encodeURIComponent(moduleKey)}`;
  const withAccount = (href: string): string => {
    if (!accountId) return href;
    const params = new URLSearchParams({ account: accountId });
    if (bankAccountId) params.set("bank_account", bankAccountId);
    return `${href}?${params.toString()}`;
  };
  const entries = visibleModuleAdminPages(moduleKey, pages)
    .filter((page) => page.route !== "settings")
    .filter((page) => !(hideOverview && page.route === "overview"))
    .filter((page) => page.role !== "super_admin" || role === "super_admin")
    .map((page) => ({
      route: page.route,
      label: t(page.label, moduleMessages),
      // Routines' first page (`today`) is the module home, like `overview`.
      href: withAccount(
        page.route === "overview" || (moduleKey === "routines" && page.route === "today")
          ? base
          : `${base}/${page.route}`,
      ),
    }));
  entries.push({
    route: "settings",
    label: t("Settings", messages),
    href: `${base}/settings`,
  });

  return (
    <nav
      aria-label={t("Module pages", messages)}
      className="flex flex-wrap gap-1 border-b border-border pb-2"
    >
      {entries.map((entry) => {
        const current = entry.route === route;
        return (
          <Link
            key={entry.route}
            href={entry.href}
            aria-current={current ? "page" : undefined}
            className={`inline-flex min-h-11 items-center rounded-control px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              current
                ? "bg-muted text-foreground"
                : "text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            {entry.label}
          </Link>
        );
      })}
      {action}
    </nav>
  );
}

function stateVariant(state: ModuleState): BadgeVariant {
  return state === "active" ? "success" : "neutral";
}

function stateLabel(state: ModuleState, messages: TranslationMap): string {
  switch (state) {
    case "active":
      return t("Active", messages);
    case "disabled":
      return t("Disabled", messages);
    default:
      return t("Installed", messages);
  }
}

/**
 * The screen a disabled or installed-but-inactive module shows instead of any
 * of its pages. It never loads module data; it only points to the settings
 * page where the administrator can configure or activate it.
 */
export function ModuleUnavailable({
  module,
  moduleKey,
  color,
  messages,
}: {
  module: ModuleDetail;
  moduleKey: string;
  color?: string;
  messages: TranslationMap;
}) {
  const base = `/panel/${encodeURIComponent(moduleKey)}`;
  const installed = module.state === "installed";
  return (
    <div
      role="status"
      className="flex flex-col items-start gap-3 rounded-card border border-border bg-surface p-4"
    >
      <header className="flex flex-wrap items-center gap-2">
        <ModuleIcon moduleKey={moduleKey} size={28} color={color} />
        <h1 className="text-base font-bold">{module.name}</h1>
        <Badge variant={stateVariant(module.state)}>{stateLabel(module.state, messages)}</Badge>
      </header>
      <p className="text-xs text-muted-foreground">
        {installed
          ? t("This module is installed but not active. Open its settings to activate it.", messages)
          : t(
              "This module is disabled. Open its settings to configure it or activate it.",
              messages,
            )}
      </p>
      <Link
        href={`${base}/settings`}
        className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {t("Open settings", messages)}
      </Link>
    </div>
  );
}
