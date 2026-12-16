import Link from "next/link";
import { panelLocale } from "@/lib/panel-locale";
import { redirect } from "next/navigation";
import { modulesRoute } from "@027apps/core/modules/api.js";
import { manifestDigest } from "@027apps/core/modules/manifest.js";
import { compareVersions } from "@027apps/core/modules/service.js";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import { PanelForbidden } from "@/components/panel-forbidden";
import { Badge, type BadgeVariant } from "@/components/ui/badge";
import { Pagination } from "@/components/ui/pagination";
import { FilterSelect } from "@/components/ui/filter-select";
import { RowLink, clickableRowClass } from "@/components/ui/row-link";
import { ModuleIcon } from "@/components/ui/module-icon";
import { ModuleOrderControl } from "@/components/module-order-control";
import { ModuleUpdateButton } from "@/components/module-update-button";
import { loadModuleManifest } from "@/lib/module-manifests";
import { modulesRouteDeps } from "@/lib/modules-route-deps";
import { loadPanelMessages } from "@/lib/panel-i18n";
import { requirePanel } from "@/lib/panel-guard";
import {
  firstParam,
  PANEL_PAGE_SIZE,
  pageCount,
  pageHref,
  pageOffset,
  parsePage,
} from "@/lib/panel-pagination";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * The page refreshes/reads the Supabase session while rendering; the layout's
 * opt-out is not inherited, so this segment opts out of the static shell too.
 */
export const instant = false;

/** Only the fields this page shows, taken from `listModules` (`ModuleView`). */
interface ModuleRow {
  key: string;
  name: string;
  version: string;
  state: string;
  is_public: boolean;
  manifest_digest: string;
}

/** Per-module package facts: branding, pages and whether an update is available. */
interface ModuleBranding {
  color: string;
  description: string;
  hasPages: boolean;
  /** Packaged version that differs from the installed one, when there is an update. */
  updateTo?: string;
}

type Catalogue =
  | { ok: true; modules: ModuleRow[]; total: number }
  | { ok: false; code?: string; message?: string; requestId?: string };

type CatalogueErrorFields = Omit<Extract<Catalogue, { ok: false }>, "ok">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readModule(value: unknown): ModuleRow | null {
  if (!isRecord(value)) return null;
  const key = readString(value.key);
  const name = readString(value.name);
  const version = readString(value.version);
  const state = readString(value.state);
  if (!key || !name || !version || !state) return null;
  return {
    key,
    name,
    version,
    state,
    is_public: value.is_public === true,
    manifest_digest: readString(value.manifest_digest) ?? "",
  };
}

/** Public envelope fields only: the API never returns internals here. */
function errorFields(value: unknown, headerRequestId?: string): CatalogueErrorFields {
  const error = isRecord(value) && isRecord(value.error) ? value.error : {};
  const code = readString(error.code);
  const message = readString(error.message);
  const requestId = readString(error.request_id) ?? headerRequestId;
  return {
    ...(code ? { code } : {}),
    ...(message ? { message } : {}),
    ...(requestId ? { requestId } : {}),
  };
}

function readModules(value: unknown): ModuleRow[] | null {
  if (!isRecord(value) || !Array.isArray(value.modules)) return null;
  const modules: ModuleRow[] = [];
  for (const entry of value.modules) {
    const row = readModule(entry);
    // One malformed row invalidates the whole page: a partial table would look
    // complete while silently hiding modules.
    if (!row) return null;
    modules.push(row);
  }
  return modules;
}

function readCount(value: unknown): number | null {
  return typeof value === "number" && Number.isInteger(value) && value >= 0 ? value : null;
}

function parseCatalogue(body: unknown): Catalogue | null {
  if (!isRecord(body)) return null;
  const modules = readModules(body);
  const total = readCount(body.total);
  if (!modules || total === null) return null;
  return { ok: true, modules, total };
}

/**
 * In-process call to `/api/v1/modules`: the page never builds a URL from the
 * client's `x-forwarded-host`/`host` (that would let a forged header send the
 * session elsewhere — SSRF + session exfiltration) and never leaves the
 * process. The access token travels as `Authorization: Bearer`, exactly as the
 * proxy would forward it, so the page still never reads the database for
 * catalogue content. Failures keep the envelope's public fields only.
 */
async function loadCatalogue(input: {
  offset: number;
  state: StateFilter;
  visibility: PublicFilter;
  locale: Locale;
}): Promise<Catalogue> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) redirect("/login");

  const params = new URLSearchParams();
  params.set("limit", String(PANEL_PAGE_SIZE));
  params.set("offset", String(Math.max(0, input.offset)));
  // The filter travels to the Core, which filters and counts the same set.
  params.set("state", input.state);
  if (input.visibility !== "all") params.set("public", input.visibility);
  // Names come back resolved for the panel's own language.
  params.set("locale", input.locale);

  let res: Response;
  try {
    res = await modulesRoute(await modulesRouteDeps())(
      // Fixed internal origin: nothing from the incoming request is trusted.
      new Request(`http://panel.internal/api/v1/modules?${params.toString()}`, {
        headers: { authorization: `Bearer ${token}` },
      }),
    );
  } catch {
    return { ok: false };
  }

  const headerRequestId = res.headers.get("x-request-id") ?? undefined;
  let body: unknown;
  try {
    body = JSON.parse(await res.text());
  } catch {
    return { ok: false, ...(headerRequestId ? { requestId: headerRequestId } : {}) };
  }

  if (!res.ok) return { ok: false, ...errorFields(body, headerRequestId) };

  return parseCatalogue(body) ?? { ok: false };
}

function stateVariant(state: string): BadgeVariant {
  return state === "active" ? "success" : "neutral";
}

/**
 * The packaged version an installed module can update to: a newer manifest,
 * or a same-version manifest whose digest changed (an explicit sync).
 */
function packagedUpdateTo(
  manifest: Awaited<ReturnType<typeof loadModuleManifest>>,
  module: ModuleRow,
): string | undefined {
  if (!manifest) return undefined;
  const order = compareVersions(manifest.version, module.version);
  if (order > 0) return manifest.version;
  if (order === 0 && manifestDigest(manifest) !== module.manifest_digest) {
    return manifest.version;
  }
  return undefined;
}

function stateLabel(state: string, messages: TranslationMap): string {
  switch (state) {
    case "active":
      return t("Active", messages);
    case "disabled":
      return t("Disabled", messages);
    default:
      return t("Installed", messages);
  }
}

function publicLabel(isPublic: boolean, messages: TranslationMap): string {
  return isPublic ? t("Yes", messages) : t("No", messages);
}

type StateFilter = "all" | "installed" | "active" | "disabled";
type PublicFilter = "all" | "yes" | "no";

/**
 * Deliberate exception to "every list starts on the live state": the module
 * catalogue starts on All, because a disabled module is still part of it.
 */
const DEFAULT_STATE: StateFilter = "all";

interface ModulesSearchParams {
  state?: string | string[];
  public?: string | string[];
  page?: string | string[];
}

function parseStateFilter(value: string | undefined): StateFilter {
  return value === "installed" || value === "active" || value === "disabled" || value === "all"
    ? value
    : DEFAULT_STATE;
}

/** The default (`all`) is omitted so the canonical URL stays clean. */
function stateParam(state: StateFilter): StateFilter | undefined {
  return state === DEFAULT_STATE ? undefined : state;
}

function parsePublicFilter(value: string | undefined): PublicFilter {
  return value === "yes" || value === "no" ? value : "all";
}

function ModulesFilter({
  state,
  visibility,
  messages,
}: {
  state: StateFilter;
  visibility: PublicFilter;
  messages: TranslationMap;
}) {
  const filtered = state !== DEFAULT_STATE || visibility !== "all";
  const params: Record<string, string> = {};
  const stateValue = stateParam(state);
  if (stateValue) params.state = stateValue;
  if (visibility !== "all") params.public = visibility;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <FilterSelect
        name="state"
        id="modules-state"
        label={t("State", messages)}
        value={state}
        basePath="/panel/modules"
        params={params}
        options={[
          // A real value, never the empty option. It is the default, so it is
          // omitted from the canonical URL (see `stateParam`).
          { value: "all", label: t("All", messages) },
          { value: "installed", label: t("Installed", messages) },
          { value: "active", label: t("Active", messages) },
          { value: "disabled", label: t("Disabled", messages) },
        ]}
      />
      <FilterSelect
        name="public"
        id="modules-public"
        label={t("Public", messages)}
        value={visibility === "all" ? "" : visibility}
        basePath="/panel/modules"
        params={params}
        options={[
          { value: "", label: t("All", messages) },
          { value: "yes", label: t("Yes", messages) },
          { value: "no", label: t("No", messages) },
        ]}
      />
      {filtered && (
        <Link
          href="/panel/modules"
          className="min-h-11 py-3 text-xs font-semibold text-accent hover:underline"
        >
          {t("Clear filter", messages)}
        </Link>
      )}
    </div>
  );
}

function ModulesTable({
  modules,
  messages,
  branding,
  reorderable,
}: {
  modules: ModuleRow[];
  messages: TranslationMap;
  branding: Map<string, ModuleBranding>;
  reorderable: boolean;
}) {
  return (
    <div className="hidden overflow-x-auto sm:block">
      <table className="w-full border-separate border-spacing-0 text-left text-xs">
        <caption className="sr-only">{t("Modules", messages)}</caption>
        <thead>
          <tr className="text-muted-foreground">
            {reorderable && (
              <th scope="col" className="border-b border-border py-2 pr-3 font-semibold">
                {t("Order", messages)}
              </th>
            )}
            <th scope="col" className="border-b border-border py-2 pr-3 font-semibold">
              {t("Key", messages)}
            </th>
            <th scope="col" className="border-b border-border py-2 pr-3 font-semibold">
              {t("Name", messages)}
            </th>
            <th scope="col" className="border-b border-border py-2 pr-3 font-semibold">
              {t("Version", messages)}
            </th>
            <th scope="col" className="border-b border-border py-2 pr-3 font-semibold">
              {t("State", messages)}
            </th>
            <th scope="col" className="border-b border-border py-2 font-semibold">
              {t("Public", messages)}
            </th>
          </tr>
        </thead>
        <tbody>
          {modules.map((module, index) => {
            const updateTo = branding.get(module.key)?.updateTo;
            return (
              <tr key={module.key} className={clickableRowClass}>
                {reorderable && (
                  <td className="border-b border-border py-2 pr-3">
                    <ModuleOrderControl
                      moduleKey={module.key}
                      name={module.name}
                      canMoveUp={index > 0}
                      canMoveDown={index < modules.length - 1}
                      messages={messages}
                    />
                  </td>
                )}
                <td className="border-b border-border py-2 pr-3 font-mono text-[11px]">{module.key}</td>
                <td className="border-b border-border py-2 pr-3 font-semibold">
                  <ModuleIcon
                    moduleKey={module.key}
                    size={16}
                    color={branding.get(module.key)?.color}
                    className="mr-2 align-[-2px]"
                  />
                  <RowLink
                    href={`/panel/${encodeURIComponent(module.key)}/settings`}
                    label={module.name}
                    className="text-accent"
                  >
                    {module.name}
                  </RowLink>{" "}
                  {module.state === "active" && branding.get(module.key)?.hasPages ? (
                    <Link
                      href={`/panel/${encodeURIComponent(module.key)}`}
                      className="ml-2 text-[11px] font-normal text-accent hover:underline"
                    >
                      {t("Open module", messages)}
                    </Link>
                  ) : null}
                </td>
                <td className="border-b border-border py-2 pr-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{module.version}</span>
                    {updateTo ? (
                      <ModuleUpdateButton
                        moduleKey={module.key}
                        version={updateTo}
                        messages={messages}
                      />
                    ) : null}
                  </div>
                </td>
                <td className="border-b border-border py-2 pr-3">
                  <Badge variant={stateVariant(module.state)}>
                    {stateLabel(module.state, messages)}
                  </Badge>
                </td>
                <td className="border-b border-border py-2">
                  {publicLabel(module.is_public, messages)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function ModulesCards({
  modules,
  messages,
  branding,
  reorderable,
}: {
  modules: ModuleRow[];
  messages: TranslationMap;
  branding: Map<string, ModuleBranding>;
  reorderable: boolean;
}) {
  return (
    <ul className="flex flex-col gap-2 sm:hidden">
      {modules.map((module, index) => {
        const updateTo = branding.get(module.key)?.updateTo;
        return (
          <li key={module.key}>
            <div className="flex min-h-11 flex-col gap-3 rounded-card border border-border bg-surface p-3">
              <Link
                href={`/panel/${encodeURIComponent(module.key)}/settings`}
                className="flex items-start gap-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-control bg-muted">
                  <ModuleIcon
                    moduleKey={module.key}
                    size={22}
                    color={branding.get(module.key)?.color}
                  />
                </span>
                <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold">{module.name}</span>
                    <Badge variant={stateVariant(module.state)}>
                      {stateLabel(module.state, messages)}
                    </Badge>
                  </span>
                  {branding.get(module.key)?.description ? (
                    <span className="line-clamp-2 text-xs text-muted-foreground">
                      {branding.get(module.key)!.description}
                    </span>
                  ) : null}
                </span>
              </Link>
              <span className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground">
                <span>
                  {t("Key", messages)} <code className="font-mono text-foreground">{module.key}</code>
                </span>
                <span>
                  {t("Version", messages)} <span className="text-foreground">{module.version}</span>
                </span>
                <span>
                  {t("Public", messages)}{" "}
                  <span className="text-foreground">{publicLabel(module.is_public, messages)}</span>
                </span>
              </span>
              <div className="flex flex-wrap items-center gap-3 text-[11px]">
                <Link href={`/panel/${encodeURIComponent(module.key)}/settings`} className="font-semibold text-muted-foreground hover:text-foreground hover:underline">
                  {t("Settings", messages)}
                </Link>
                {module.state === "active" && branding.get(module.key)?.hasPages ? (
                  <Link href={`/panel/${encodeURIComponent(module.key)}`} className="font-semibold text-accent hover:underline">
                    {t("Open module", messages)}
                  </Link>
                ) : null}
                {updateTo ? (
                  <ModuleUpdateButton
                    moduleKey={module.key}
                    version={updateTo}
                    messages={messages}
                  />
                ) : null}
              </div>
              {reorderable ? (
                <div className="flex items-center gap-2 border-t border-border pt-2">
                  <span className="text-[11px] font-semibold text-muted-foreground">
                    {t("Order", messages)}
                  </span>
                  <ModuleOrderControl
                    moduleKey={module.key}
                    name={module.name}
                    canMoveUp={index > 0}
                    canMoveDown={index < modules.length - 1}
                    messages={messages}
                  />
                </div>
              ) : null}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Public error codes mapped to a readable message; unknown codes stay as-is. */
function errorCodeLabel(code: string, messages: TranslationMap): string {
  switch (code) {
    case "internal":
      return t("Something went wrong on the server.", messages);
    case "insufficient_scope":
      return t("You do not have permission to do that.", messages);
    case "rate_limited":
      return t("Too many requests. Wait a moment and try again.", messages);
    case "not_found":
      return t("We could not find what you asked for.", messages);
    default:
      return code;
  }
}

function CatalogueError({
  error,
  messages,
}: {
  error: CatalogueErrorFields;
  messages: TranslationMap;
}) {
  return (
    <div role="alert" className="rounded-card border border-destructive bg-surface p-4 text-xs">
      <h2 className="text-sm font-semibold text-destructive">
        {t("We couldn't load the module catalogue.", messages)}
      </h2>
      {error.code && <p className="mt-2 text-muted-foreground">{errorCodeLabel(error.code, messages)}</p>}
      {error.message && (
        <p className="mt-1 text-muted-foreground">
          {t("Details: {message}", messages, { message: error.message })}
        </p>
      )}
      {error.requestId && (
        <p className="mt-2 text-muted-foreground">
          {t("Request ID", messages)}:{" "}
          <code className="select-all font-mono">{error.requestId}</code>
        </p>
      )}
      <Link href="/panel/modules" className="mt-2 inline-block font-semibold text-accent hover:underline">
        {t("Try again", messages)}
      </Link>
    </div>
  );
}

function CatalogueEmpty({
  filtered,
  messages,
}: {
  filtered: boolean;
  messages: TranslationMap;
}) {
  if (filtered) {
    return (
      <div className="rounded-card border border-border bg-surface p-6">
        <h2 className="text-sm font-semibold">{t("No modules match this filter.", messages)}</h2>
        <Link
          href="/panel/modules"
          className="mt-2 inline-block text-xs font-semibold text-accent hover:underline"
        >
          {t("Clear filter", messages)}
        </Link>
      </div>
    );
  }
  return (
    <div className="rounded-card border border-border bg-surface p-6">
      <h2 className="text-sm font-semibold">{t("No modules are installed yet.", messages)}</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        {t("Install a module to make its features available to the instance.", messages)}
      </p>
      <Link
        href="/panel/modules/install"
        className="mt-3 inline-flex min-h-11 items-center rounded-control border border-transparent bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
      >
        {t("Install module", messages)}
      </Link>
    </div>
  );
}

function CatalogueList({
  modules,
  messages,
  branding,
  reorderable,
}: {
  modules: ModuleRow[];
  messages: TranslationMap;
  branding: Map<string, ModuleBranding>;
  reorderable: boolean;
}) {
  return (
    <>
      <ModulesTable modules={modules} messages={messages} branding={branding} reorderable={reorderable} />
      <ModulesCards modules={modules} messages={messages} branding={branding} reorderable={reorderable} />
    </>
  );
}

function ModulesBody({
  catalogue,
  state,
  visibility,
  page,
  messages,
  branding,
}: {
  catalogue: Catalogue;
  state: StateFilter;
  visibility: PublicFilter;
  page: number;
  messages: TranslationMap;
  branding: Map<string, ModuleBranding>;
}) {
  if (!catalogue.ok) return <CatalogueError error={catalogue} messages={messages} />;

  const filters = {
    state: stateParam(state),
    public: visibility === "all" ? undefined : visibility,
  };
  // The Core already filtered (and counted) this page: filter nothing here.
  const filtered = state !== DEFAULT_STATE || visibility !== "all";
  // The order is global: arrows only make sense over the whole catalogue on
  // its first page, where a neighbour is actually visible next to the row.
  const reorderable = !filtered && page === 1 && catalogue.modules.length > 1;

  return (
    <>
      <ModulesFilter state={state} visibility={visibility} messages={messages} />
      {filtered && catalogue.modules.length > 0 ? (
        <p className="text-[11px] text-muted-foreground">
          {t("Clear filters to reorder", messages)}
        </p>
      ) : null}
      {catalogue.total === 0 || catalogue.modules.length === 0 ? (
        <CatalogueEmpty filtered={filtered} messages={messages} />
      ) : (
        <CatalogueList
          modules={catalogue.modules}
          messages={messages}
          branding={branding}
          reorderable={reorderable}
        />
      )}
      <Pagination
        page={page}
        pages={pageCount(catalogue.total)}
        hrefFor={(target) => pageHref("/panel/modules", filters, target)}
        messages={messages}
      />
    </>
  );
}

export default async function ModulesPage({
  searchParams,
}: {
  searchParams?: Promise<ModulesSearchParams>;
} = {}) {
  const gate = await requirePanel("admin");

  const locale = panelLocale(gate.user);
  const messages = await loadPanelMessages(locale);

  // Generic refusal: it never reveals which routes or roles exist.
  if ("denied" in gate) {
    return <PanelForbidden locale={locale} messages={messages} user={gate.user} />;
  }

  const params = (await searchParams) ?? {};
  const state = parseStateFilter(firstParam(params.state));
  const visibility = parsePublicFilter(firstParam(params.public));
  const page = parsePage(firstParam(params.page));

  const catalogue = await loadCatalogue({ offset: pageOffset(page), state, visibility, locale });
  if (catalogue.ok && page > pageCount(catalogue.total)) {
    const target = pageCount(catalogue.total);
    redirect(
      pageHref(
        "/panel/modules",
        {
          state: stateParam(state),
          public: visibility === "all" ? undefined : visibility,
        },
        target,
      ),
    );
  }

  // Branding, its one-line pitch and any available update per module, read
  // from the package manifests (cached per request).
  const branding = new Map<string, ModuleBranding>(
    catalogue.ok
      ? await Promise.all(
          catalogue.modules.map(async (module): Promise<[string, ModuleBranding]> => {
            const manifest = await loadModuleManifest(module.key);
            const updateTo = packagedUpdateTo(manifest, module);
            return [
              module.key,
              {
                color: manifest?.branding.color ?? "slate",
                description: manifest?.branding.description ?? "",
                hasPages: (manifest?.admin_pages.length ?? 0) > 0,
                ...(updateTo ? { updateTo } : {}),
              },
            ];
          }),
        )
      : [],
  );

  return (
    <section className="flex flex-col gap-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h1 className="text-base font-bold">{t("Modules", messages)}</h1>
          <p className="text-xs text-muted-foreground">
            {t("Modules installed on this instance.", messages)}
          </p>
        </div>
        <Link
          href="/panel/modules/install"
          className="inline-flex min-h-11 items-center rounded-control border border-transparent bg-primary px-3 text-xs font-semibold text-primary-foreground hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {t("Install module", messages)}
        </Link>
      </header>

      <div className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
        <ModulesBody
          catalogue={catalogue}
          branding={branding}
          state={state}
          visibility={visibility}
          page={page}
          messages={messages}
        />
      </div>
    </section>
  );
}
