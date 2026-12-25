import { redirect } from "next/navigation";
import { dashboardRoute, myModulesRoute } from "@027apps/core/modules/api.js";
import type { ModulesRouteDeps } from "@027apps/core/modules/api.js";
import { readModuleIcon } from "@027apps/core/modules/service.js";
import type { Locale } from "@027apps/i18n/types.js";
import { modulesRouteDeps } from "@/lib/modules-route-deps";
import { requestLocale } from "@/lib/request-locale";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { AppAction, AppModule, AppModuleState, AppWidget, AppWidgetValue } from "./types";

const INTERNAL_ORIGIN = "http://app.internal";
const MODULES_PATH = "/api/v1/me/modules?limit=100";
const DASHBOARD_PATH = "/api/v1/me/dashboard?surface=app";

const MODULE_STATES = new Set<AppModuleState>(["installed", "active", "disabled"]);
const WIDGET_TYPES = new Set<AppWidget["type"]>(["summary", "metric", "list"]);

export interface AppHome {
  modules: AppModule[];
  widgets: AppWidget[];
}

/** A module as the API sends it: branding and icon are resolved from the package. */
type PreparedModule = Omit<AppModule, "color" | "iconSvg">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function readState(value: unknown): AppModuleState | undefined {
  return typeof value === "string" && MODULE_STATES.has(value as AppModuleState)
    ? (value as AppModuleState)
    : undefined;
}

function readAction(value: unknown, moduleKey: string): AppAction | null {
  if (!isRecord(value)) return null;
  const key = readString(value.key);
  const label = readString(value.label);
  const icon = readString(value.icon);
  const screen = readString(value.screen);
  if (!key || !label || !icon || !screen) return null;
  return { key, label, icon, screen, moduleKey };
}

function readActions(value: unknown, moduleKey: string): AppAction[] {
  if (!Array.isArray(value)) return [];
  const actions: AppAction[] = [];
  for (const entry of value) {
    const action = readAction(entry, moduleKey);
    if (action) actions.push(action);
  }
  return actions;
}

function readModule(value: unknown): PreparedModule | null {
  if (!isRecord(value)) return null;
  const key = readString(value.key);
  const name = readString(value.name);
  const version = readString(value.version);
  const state = readState(value.state);
  if (!key || !name || !version || !state) return null;
  return { key, name, version, state, actions: readActions(value.app_actions, key) };
}

function parseModules(body: unknown): PreparedModule[] | null {
  if (!isRecord(body) || !Array.isArray(body.modules)) return null;
  const modules: PreparedModule[] = [];
  for (const entry of body.modules) {
    const appModule = readModule(entry);
    if (!appModule) return null;
    modules.push(appModule);
  }
  return modules;
}

/**
 * Each module's own colour and icon, read from its package on the server: the
 * browser never fetches `/api/v1` for a glyph. One read per module, in
 * parallel, and a module without an icon keeps its initial.
 */
async function withBranding(
  deps: ModulesRouteDeps,
  modules: readonly PreparedModule[],
): Promise<AppModule[]> {
  return Promise.all(
    modules.map(async (appModule) => {
      const icon = await readModuleIcon(deps.modules, appModule.key);
      return { ...appModule, color: icon.color, iconSvg: icon.svg };
    }),
  );
}

function readNumber(value: unknown): number | null {
  const parsed =
    typeof value === "number"
      ? value
      : typeof value === "string" && value.trim() !== ""
        ? Number(value)
        : Number.NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

function readWidgetParams(value: unknown): Record<string, string | number> | undefined {
  if (!isRecord(value)) return undefined;
  const entries = Object.entries(value).filter(
    ([, entry]) => typeof entry === "string" || typeof entry === "number",
  );
  if (entries.length === 0) return undefined;
  return Object.fromEntries(entries) as Record<string, string | number>;
}

// Reads the optional scalar money/count fields the Finances resolver keeps.
// eslint-disable-next-line complexity
function readWidgetValue(value: unknown): AppWidgetValue | null {
  if (!isRecord(value)) return null;
  const raw = value.value;
  if (typeof raw !== "string" && typeof raw !== "number") return null;
  const text = String(raw).trim();
  if (!text) return null;
  const currency = readString(value.currency);
  const amountMinor = readNumber(value.month_total_minor);
  const count = readNumber(value.imports_this_month);
  const detail =
    typeof value.detail === "number"
      ? String(value.detail)
      : readString(value.detail);
  const params = readWidgetParams(value.params);
  return {
    value: text,
    label: readString(value.label) ?? null,
    detail: detail ?? null,
    ...(currency ? { currency } : {}),
    ...(amountMinor !== null ? { amountMinor } : {}),
    ...(count !== null ? { count } : {}),
    ...(params ? { params } : {}),
  };
}

function readWidgetType(value: unknown): AppWidget["type"] {
  return typeof value === "string" && WIDGET_TYPES.has(value as AppWidget["type"])
    ? (value as AppWidget["type"])
    : "summary";
}

function readWidget(value: unknown): AppWidget | null {
  if (!isRecord(value)) return null;
  const key = readString(value.key);
  const title = readString(value.title);
  const moduleKey = readString(value.module_key);
  if (!key || !title || !moduleKey) return null;
  return {
    key,
    title,
    moduleKey,
    type: readWidgetType(value.type),
    icon: readString(value.icon) ?? "box",
    order: typeof value.order === "number" ? value.order : 0,
    data: readWidgetValue(value.data),
  };
}

function parseWidgets(body: unknown): AppWidget[] | null {
  if (!isRecord(body) || !Array.isArray(body.widgets)) return null;
  // A broken widget is dropped, never the page: the module resolver already
  // omits what it cannot answer, and one malformed row must not hide the rest.
  return body.widgets.flatMap((entry) => readWidget(entry) ?? []);
}

async function sessionToken(): Promise<string> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) redirect("/login");
  return token;
}

/**
 * In-process call to a Core route with the session as Bearer and a fixed
 * internal origin (never the client `host`). A transport error, a refusal or a
 * body that is not JSON reaches the app's error state instead of painting a
 * false empty home.
 */
async function callRoute(
  handler: (req: Request) => Promise<Response>,
  path: string,
  token: string,
): Promise<unknown> {
  let response: Response;
  try {
    response = await handler(
      new Request(`${INTERNAL_ORIGIN}${path}`, {
        headers: { authorization: `Bearer ${token}` },
      }),
    );
  } catch {
    throw new Error("app_data_unavailable");
  }
  if (!response.ok) throw new Error("app_data_unavailable");
  try {
    return JSON.parse(await response.text());
  } catch {
    throw new Error("app_data_unavailable");
  }
}

async function readModules(
  deps: ModulesRouteDeps,
  token: string,
  locale: Locale,
): Promise<AppModule[]> {
  // The app paints in the request language (cookie/Accept-Language), which can
  // differ from the profile's: without the parameter the route resolves with
  // the profile and a renamed module falls back to its manifest name.
  const path = `${MODULES_PATH}&locale=${encodeURIComponent(locale)}`;
  const body = await callRoute(myModulesRoute(deps), path, token);
  const modules = parseModules(body);
  if (!modules) throw new Error("app_data_unavailable");
  return withBranding(deps, modules);
}

async function readWidgets(
  deps: ModulesRouteDeps,
  token: string,
): Promise<AppWidget[]> {
  const body = await callRoute(dashboardRoute(deps), DASHBOARD_PATH, token);
  const widgets = parseWidgets(body);
  if (!widgets) throw new Error("app_data_unavailable");
  return widgets;
}

/** `GET /me/modules` for the signed-in profile, in the panel's order. */
export async function loadAppModules(): Promise<AppModule[]> {
  const token = await sessionToken();
  const [deps, locale] = await Promise.all([modulesRouteDeps(), requestLocale()]);
  return readModules(deps, token, locale);
}

/**
 * `GET /me/modules` plus the app dashboard widgets for the Módulos list's live
 * status lines. Modules are mandatory; the widgets are a best-effort summary,
 * so a dashboard failure leaves the list with names and no status instead of
 * hiding every module (the Android view model already reads them this way).
 */
export async function loadAppModulesWithWidgets(): Promise<AppHome> {
  const token = await sessionToken();
  const [deps, locale] = await Promise.all([modulesRouteDeps(), requestLocale()]);
  const [modules, widgets] = await Promise.all([
    readModules(deps, token, locale),
    readWidgets(deps, token).catch((): AppWidget[] => []),
  ]);
  return { modules, widgets };
}

/** `GET /me/modules` plus the app dashboard widgets, with one session read. */
export async function loadAppHome(): Promise<AppHome> {
  const token = await sessionToken();
  const [deps, locale] = await Promise.all([modulesRouteDeps(), requestLocale()]);
  const [modules, widgets] = await Promise.all([
    readModules(deps, token, locale),
    readWidgets(deps, token),
  ]);
  return { modules, widgets };
}
