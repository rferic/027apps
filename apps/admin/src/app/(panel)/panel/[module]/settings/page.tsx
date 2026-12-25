import Link from "next/link";
import { panelLocale } from "@/lib/panel-locale";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import { ModuleActions } from "@/components/module-actions";
import { ModuleAccess } from "@/components/module-access";
import { ModuleDelegable } from "@/components/module-delegable";
import { ModuleMcpExposurePanel } from "@/components/module-mcp-exposure";
import { ModulePublicName } from "@/components/module-public-name";
import { ModuleDemoCard } from "@/components/module-demo-card";
import { ModuleJobRunButton } from "@/components/module-job-run-button";
import { PanelError } from "@/components/panel-error";
import { PanelForbidden } from "@/components/panel-forbidden";
import { ModuleTabs, ModuleBreadcrumb } from "@/components/module-workspace";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { ModuleIcon } from "@/components/ui/module-icon";
import { ModuleSettingsForm, type ModuleSettingItem } from "@/components/ui/module-setting-form";
import { loadDemoStatus } from "@/lib/demo";
import { loadAiConnectors } from "@/lib/ai-connectors";
import { readMcpTools } from "@/lib/module-mcp";
import { loadModuleManifest } from "@/lib/module-manifests";
import { manifestDigest } from "@027apps/core/modules/manifest.js";
import { compareVersions } from "@027apps/core/modules/service.js";
import { formatDate } from "@/lib/format-date";
import { loadModuleMessages } from "@/lib/module-messages";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { loadPanelTimeZone } from "@/lib/panel-settings";
import { requirePanel } from "@/lib/panel-guard";
import { requestOrigin } from "@/lib/request-origin";
import {
  loadModuleDetail,
  loadModuleGrants,
  loadModuleJobRuns,
  loadModuleSettings,
  type ModuleDetail,
  type ModuleGrants,
  type ModuleSetting,
} from "@/lib/panel-modules";

/**
 * The page reads the session, the module and its settings while rendering; the
 * layout's opt-out is not inherited, so this segment opts out of the static
 * shell too.
 */
export const instant = false;

function stateVariant(state: ModuleDetail["state"]): BadgeVariant {
  return state === "active" ? "success" : "neutral";
}

function stateLabel(state: ModuleDetail["state"], messages: TranslationMap): string {
  switch (state) {
    case "active":
      return t("Active", messages);
    case "disabled":
      return t("Disabled", messages);
    default:
      return t("Installed", messages);
  }
}

/** A secret is never in the response: the table only knows it is set. */
function settingValue(setting: ModuleSetting, messages: TranslationMap): string {
  if (setting.is_secret) {
    return setting.configured ? t("Configured", messages) : t("Not configured", messages);
  }
  const value = setting.value;
  // An unset value is a real state, never an em dash that reads as a value.
  if (value === null) return t("Not configured", messages);
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return JSON.stringify(value) ?? t("Not available", messages);
}

function ModuleHeader({
  module,
  messages,
  color,
}: {
  module: ModuleDetail;
  messages: TranslationMap;
  color?: string;
}) {
  return (
    <header className="flex flex-wrap items-center gap-2">
      <ModuleIcon moduleKey={module.key} size={28} color={color} />
      <h1 className="text-base font-bold">{module.name}</h1>
      <Badge variant={stateVariant(module.state)}>{stateLabel(module.state, messages)}</Badge>
      <Badge variant={module.is_public ? "success" : "neutral"}>
        {module.is_public ? t("Public", messages) : t("Private", messages)}
      </Badge>
    </header>
  );
}

function MetaItem({
  label,
  children,
  mono = false,
}: {
  label: string;
  children: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={mono ? "font-mono text-[11px]" : "text-xs"}>{children}</dd>
    </div>
  );
}

function ModuleDetails({
  module,
  locale,
  timeZone,
  messages,
}: {
  module: ModuleDetail;
  locale: Locale;
  timeZone: string;
  messages: TranslationMap;
}) {
  return (
    <section
      aria-labelledby="module-details-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <h2 id="module-details-title" className="text-sm font-semibold">
        {t("Details", messages)}
      </h2>
      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <MetaItem label={t("Key", messages)} mono>
          {module.key}
        </MetaItem>
        <MetaItem label={t("Version", messages)}>{module.version}</MetaItem>
        <MetaItem label={t("Manifest digest", messages)} mono>
          {/* Visually clipped, complete in the tooltip and in the DOM. */}
          <span title={module.manifest_digest} className="block max-w-[14rem] truncate">
            {module.manifest_digest || t("Not available", messages)}
          </span>
        </MetaItem>
        <MetaItem label={t("Installed", messages)}>
          {formatDate(module.installed_at, { locale, timeZone })}
        </MetaItem>
        <MetaItem label={t("Updated", messages)}>
          {formatDate(module.updated_at, { locale, timeZone })}
        </MetaItem>
      </dl>
    </section>
  );
}

function buildSettingItems(
  settings: ModuleSetting[],
  manifest: Awaited<ReturnType<typeof loadModuleManifest>>,
): ModuleSettingItem[] {
  const defs = new Map<
    string,
    NonNullable<typeof manifest>["settings"][number]["settings"][number]
  >();
  for (const group of manifest?.settings ?? []) {
    for (const setting of group.settings) {
      defs.set(`${group.category}.${setting.key}`, setting);
    }
  }
  return settings.map((setting) => toSettingItem(setting, defs.get(setting.key)));
}

function serializeSettingValue(value: ModuleSetting["value"], type: string): string {
  if (type === "bool") return String(value === true);
  if (type === "json") return JSON.stringify(value ?? null, null, 2);
  return value === null || value === undefined ? "" : String(value);
}

function toSettingItem(
  setting: ModuleSetting,
  def:
    | {
        type: string;
        min?: number;
        max?: number;
        step?: number;
        control?: string;
        options?: { value: string; label: string }[];
      }
    | undefined,
): ModuleSettingItem {
  const type = def?.type ?? "string";
  return {
    key: setting.key,
    // Raw English from the manifest: the form translates it with the panel
    // dictionary, which falls back to the manifest text when a key is missing.
    label: setting.label,
    help: setting.help,
    isSecret: setting.is_secret,
    type,
    min: def?.min,
    max: def?.max,
    step: def?.step,
    control: def?.control,
    options: def?.options,
    value: serializeSettingValue(setting.value, type),
  };
}

function ModuleSettingCards({
  settings,
  messages,
}: {
  settings: ModuleSetting[];
  messages: TranslationMap;
}) {
  return (
    <ul className="flex flex-col gap-2 sm:hidden">
      {settings.map((setting) => (
        <li key={setting.key} className="rounded-card border border-border p-3">
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
            <dt className="text-muted-foreground">{t("Key", messages)}</dt>
            <dd>
              <span className="block font-semibold">{t(setting.label, messages)}</span>
              <code className="font-mono text-[11px] text-muted-foreground">{setting.key}</code>
            </dd>
            <dt className="text-muted-foreground">{t("Value", messages)}</dt>
            <dd>{settingValue(setting, messages)}</dd>
          </dl>
        </li>
      ))}
    </ul>
  );
}

function ModuleSettings({
  settings,
  messages,
}: {
  settings: ModuleSetting[];
  messages: TranslationMap;
}) {
  return (
    <section
      aria-labelledby="module-settings-title"
      className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
    >
      <h2 id="module-settings-title" className="text-sm font-semibold">
        {t("Settings", messages)}
      </h2>
      {settings.length === 0 ? (
        <p className="text-xs text-muted-foreground">{t("This module has no settings.", messages)}</p>
      ) : (
        <>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-left text-xs">
              <caption className="sr-only">{t("Settings", messages)}</caption>
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th scope="col" className="py-2 pr-3 font-semibold">
                    {t("Key", messages)}
                  </th>
                  <th scope="col" className="py-2 font-semibold">
                    {t("Value", messages)}
                  </th>
                </tr>
              </thead>
              <tbody>
                {settings.map((setting) => (
                  <tr key={setting.key} className="border-b border-border">
                    <th scope="row" className="py-2 pr-3 text-left font-normal">
                      <span className="block font-semibold">{t(setting.label, messages)}</span>
                      <code className="font-mono text-[11px] text-muted-foreground">{setting.key}</code>
                    </th>
                    <td className="py-2 align-top">{settingValue(setting, messages)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ModuleSettingCards settings={settings} messages={messages} />
        </>
      )}
    </section>
  );
}

const grantLinkClasses =
  "inline-flex min-h-7 items-center rounded-full border border-border bg-muted px-2.5 text-xs font-semibold text-foreground hover:bg-muted/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function ModuleGrants({
  grants,
  isPublic,
  messages,
}: {
  grants: ModuleGrants;
  isPublic: boolean;
  messages: TranslationMap;
}) {
  const empty = grants.users.length === 0 && grants.categories.length === 0;
  return (
    <section
      aria-labelledby="module-grants-title"
      className="flex flex-col gap-3 rounded-card border border-border bg-surface p-4"
    >
      <h2 id="module-grants-title" className="text-sm font-semibold">
        {t("Grants", messages)}
      </h2>
      {isPublic && (
        // Public already opens the module to everyone: saying it here keeps the
        // section from reading like the thing that grants the access.
        <p className="text-xs text-muted-foreground">
          {t(
            "While the module is public, these grants don't change who can use it: they are kept for when it becomes private again, and for invitations that preselect them.",
            messages,
          )}
        </p>
      )}
      {empty ? (
        <p className="text-xs text-muted-foreground">{t("No access has been granted yet.", messages)}</p>
      ) : (
        <>
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold text-muted-foreground">{t("Users", messages)}</h3>
            {grants.users.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("None", messages)}</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {grants.users.map((user) => (
                  <li key={user.id}>
                    <Link href={`/panel/members/${user.id}`} className={grantLinkClasses}>
                      {user.display_name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <h3 className="text-xs font-semibold text-muted-foreground">{t("Categories", messages)}</h3>
            {grants.categories.length === 0 ? (
              <p className="text-xs text-muted-foreground">{t("None", messages)}</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {grants.categories.map((category) => (
                  <li key={category.id}>
                    <Link href={`/panel/categories/${category.id}`} className={grantLinkClasses}>
                      {category.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </section>
  );
}

// The page composes the header, details, settings, grants and actions, each
// with its own loading/error branch; a lower complexity score would only hide
// the flow behind more indirection.
// eslint-disable-next-line complexity
export default async function ModuleSettingsPage({ params }: { params: Promise<{ module: string }> }) {
  const gate = await requirePanel("admin");

  const locale = panelLocale(gate.user);
  const messages = await loadPanelMessages(locale);

  // Generic refusal: it never reveals which routes or roles exist.
  if ("denied" in gate) {
    return <PanelForbidden locale={locale} messages={messages} user={gate.user} />;
  }

  const { module: key } = await params;
  const detail = await loadModuleDetail(key, locale);

  // A missing module is a real 404, before any settings or grants read.
  if (!detail.ok && detail.code === "not_found") notFound();

  if (!detail.ok) {
    return (
      <section className="flex flex-col gap-4">
        <PanelError
          error={detail}
          heading={t("We couldn't load this module.", messages)}
          retryHref={`/panel/${encodeURIComponent(key)}/settings`}
          messages={messages}
        />
      </section>
    );
  }

  const [settings, grants, jobRuns] = await Promise.all([
    loadModuleSettings(key),
    loadModuleGrants(key),
    loadModuleJobRuns(key),
  ]);

  const [timeZone, manifest, demo, origin, aiConnectorsResult, moduleMessages] = await Promise.all([
    loadPanelTimeZone(),
    loadModuleManifest(key),
    loadDemoStatus(),
    requestOrigin(),
    detail.module.key === "finances" ? loadAiConnectors() : Promise.resolve(null),
    loadModuleMessages(key, locale),
  ]);
  const installedModule = detail.module;
  const aiConnectors =
    aiConnectorsResult && aiConnectorsResult.ok
      ? aiConnectorsResult.connectors
          .filter((connector) => connector.archivedAt === null)
          .map((connector) => ({
            id: connector.id,
            name: connector.name,
            provider: connector.provider,
            status: connector.status,
            keyStatus: connector.keyStatus,
          }))
      : [];

  const settingItems: ModuleSettingItem[] = settings.ok
    ? buildSettingItems(settings.settings, manifest)
    : [];

  return (
    <section className="flex flex-col gap-5">
      <ModuleBreadcrumb
        moduleKey={installedModule.key}
        moduleName={installedModule.name}
        currentLabel={t("Settings", messages)}
        messages={messages}
      />
      <ModuleTabs
        moduleKey={installedModule.key}
        route="settings"
        pages={manifest?.admin_pages ?? []}
        role={gate.user.role}
        messages={messages}
        moduleMessages={moduleMessages}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <ModuleHeader module={installedModule} messages={messages} color={manifest?.branding?.color} />
        {(manifest?.admin_pages?.length ?? 0) > 0 && installedModule.state === "active" ? (
          <Link
            href={`/panel/${encodeURIComponent(installedModule.key)}`}
            className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {t("Open module", messages)}
          </Link>
        ) : null}
      </div>
      <ModuleDetails
        module={installedModule}
        locale={locale}
        timeZone={timeZone}
        messages={messages}
      />

      {manifest?.demo && demo?.enabled && !demo.production ? (
        <ModuleDemoCard demo={demo} messages={messages} />
      ) : null}

      {settings.ok ? (
        <section
          aria-labelledby="module-settings-title"
          className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
        >
          <h2 id="module-settings-title" className="text-sm font-semibold">
            {t("Settings", messages)}
          </h2>
          {settingItems.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              {t("This module has no settings.", messages)}
            </p>
          ) : (
            <ModuleSettingsForm
              moduleKey={installedModule.key}
              items={settingItems}
              messages={messages}
              aiConnectors={aiConnectors}
              labels={{
                save: t("Save changes", messages),
                saved: t("Changes saved.", messages),
                failed: t("Save failed", messages),
              }}
            />
          )}
        </section>
      ) : (
        <PanelError
          error={settings}
          heading={t("We couldn't load the module settings.", messages)}
          retryHref={`/panel/${encodeURIComponent(key)}/settings`}
          messages={messages}
        />
      )}

      {manifest?.jobs && manifest.jobs.length > 0 ? (
        <section
          aria-labelledby="module-jobs-title"
          className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
        >
          <h2 id="module-jobs-title" className="text-sm font-semibold">
            {t("Scheduled jobs", messages)}
          </h2>
          <ul className="flex flex-col gap-2 text-xs">
            {manifest.jobs.map((job) => {
              const last = jobRuns.ok ? jobRuns.runs.find((run) => run.job_key === job.key) : undefined;
              return (
                <li key={job.key} className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2 last:border-b-0 last:pb-0">
                  <span className="font-mono text-[11px]">{job.key}</span>
                  <code className="text-[11px] text-muted-foreground">{job.schedule}</code>
                  {last ? (
                    <span className={last.status === "error" ? "text-destructive" : "text-muted-foreground"}>
                      {last.status}
                      {last.duration_ms === undefined ? "" : ` · ${last.duration_ms} ms`}
                    </span>
                  ) : (
                    <span className="text-muted-foreground">—</span>
                  )}
                  <ModuleJobRunButton
                    moduleKey={installedModule.key}
                    jobKey={job.key}
                    label={t("Run now", messages)}
                    failedLabel={t("Save failed", messages)}
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {manifest?.app_actions && manifest.app_actions.length > 0 ? (
        <section
          aria-labelledby="module-app-actions-title"
          className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
        >
          <h2 id="module-app-actions-title" className="text-sm font-semibold">
            {t("App actions", messages)}
          </h2>
          {/* Three labelled columns instead of three floating values: the key
              and the screen are what the app sends and opens, and "owe_expense"
              on its own read as a second, unexplained action. */}
          <table className="w-full text-xs">
            <caption className="sr-only">{t("App actions", messages)}</caption>
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th scope="col" className="pb-1 pr-3 font-medium">
                  {t("Action", messages)}
                </th>
                <th scope="col" className="pb-1 pr-3 font-medium">
                  {t("Key", messages)}
                </th>
                <th scope="col" className="pb-1 font-medium">
                  {t("Screen", messages)}
                </th>
              </tr>
            </thead>
            <tbody>
              {manifest.app_actions.map((action) => (
                <tr key={action.key} className="border-t border-border align-top">
                  <td className="py-2 pr-3 font-semibold">{action.label}</td>
                  <td className="py-2 pr-3">
                    <code className="font-mono text-[11px] text-muted-foreground">
                      {action.key}
                    </code>
                  </td>
                  <td className="py-2">
                    <code className="font-mono text-[11px] text-muted-foreground">
                      {action.screen}
                    </code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">
            {t("The app sends the key and opens the screen. Read-only.", messages)}
          </p>
        </section>
      ) : null}

      <ModuleAccess
        moduleKey={installedModule.key}
        isPublic={installedModule.is_public}
        messages={messages}
      />

      <ModuleDelegable
        moduleKey={installedModule.key}
        isPublic={installedModule.is_public}
        delegable={installedModule.delegable}
        messages={messages}
      />

      <ModulePublicName
        moduleKey={installedModule.key}
        defaultName={installedModule.default_name}
        publicNames={installedModule.public_names}
        locale={locale}
        messages={messages}
      />

      {grants.ok ? (
        <ModuleGrants
          grants={grants.grants}
          isPublic={installedModule.is_public}
          messages={messages}
        />
      ) : (
        <PanelError
          error={grants}
          heading={t("We couldn't load the module grants.", messages)}
          retryHref={`/panel/${encodeURIComponent(key)}/settings`}
          messages={messages}
        />
      )}

      <ModuleMcpExposurePanel
        moduleKey={installedModule.key}
        exposure={installedModule.mcp_exposed}
        optionalEnabled={installedModule.mcp_tools_optional_enabled}
        canWrite={gate.user.role === "super_admin"}
        tools={readMcpTools(manifest?.mcp_tools)}
        adminUrl={`${origin}/mcp/admin`}
        messages={messages}
      />

      <ModuleActions
        moduleKey={installedModule.key}
        name={installedModule.name}
        state={installedModule.state}
        canUninstall={gate.user.role === "super_admin"}
        updateTo={
          manifest?.version &&
          (compareVersions(manifest.version, installedModule.version) > 0 ||
            (compareVersions(manifest.version, installedModule.version) === 0 &&
              manifestDigest(manifest) !== installedModule.manifest_digest))
            ? manifest.version
            : undefined
        }
        messages={messages}
      />
    </section>
  );
}
