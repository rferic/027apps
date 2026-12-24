import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import { formatMoney } from "./format";
import type { AppModule, AppWidget, Translator } from "./types";

/**
 * One module's live summary for the Módulos list (direction B, approved in
 * `docs/design/modules-screen.md`). The dashboard widget the server already
 * resolves for Inicio is the source: no extra request and no invented data.
 */
export interface ModuleStatus {
  /** Localized one-line summary; null when the module ships no usable widget. */
  text: string | null;
  /** Trailing counter (pending tasks); null when the status has no number. */
  badge: string | null;
  /** Warning tone when something is due soon (a renewal in the next 30 days). */
  urgent: boolean;
  /** Whether the module counts for the «With news» filter: badge or urgent. */
  news: boolean;
}

export interface ModuleWithStatus {
  module: AppModule;
  status: ModuleStatus;
}

export interface ModuleStatusOptions {
  locale: Locale;
  tr: Translator;
  /** Each module's own locale catalog, as Inicio loads it for its widgets. */
  translations?: ReadonlyMap<string, TranslationMap>;
}

const EMPTY: ModuleStatus = { text: null, badge: null, urgent: false, news: false };

/** A module counts as news with a counter or an urgent hint, never colour alone. */
function status(
  text: string | null,
  extra: Partial<Pick<ModuleStatus, "badge" | "urgent" | "news">> = {},
): ModuleStatus {
  const badge = extra.badge ?? null;
  const urgent = extra.urgent ?? false;
  return {
    text,
    badge,
    urgent,
    news: extra.news ?? (badge !== null || urgent),
  };
}

function integerOf(value: string | undefined): number | null {
  if (value === undefined || !/^-?\d+$/.test(value.trim())) return null;
  return Number(value);
}

function widgetFor(
  widgets: readonly AppWidget[],
  module: AppModule,
  preferredPrefix?: string,
): AppWidget | undefined {
  const own = widgets.filter((widget) => widget.moduleKey === module.key);
  if (preferredPrefix) {
    const preferred = own.find((widget) => widget.key.startsWith(preferredPrefix));
    if (preferred) return preferred;
  }
  return own[0] ?? widgets.find((widget) => widget.key.startsWith(`${module.key}.`));
}

/** A module's own text key when its package translates it; otherwise the main catalog. */
function localizer(options: ModuleStatusOptions, moduleKey: string) {
  const messages = options.translations?.get(moduleKey);
  return (key: string, params?: Record<string, string | number>): string => {
    if (messages && key in messages) return t(key, messages, params);
    return options.tr(key, params);
  };
}

function oweNoStatus(
  module: AppModule,
  widgets: readonly AppWidget[],
  options: ModuleStatusOptions,
): ModuleStatus {
  const data = widgetFor(widgets, module, "owe-no")?.data;
  const count = integerOf(data?.value);
  if (count === null) return EMPTY;
  return status(`${count} ${count === 1 ? options.tr("group") : options.tr("groups")}`);
}

function todoStatus(
  module: AppModule,
  widgets: readonly AppWidget[],
  options: ModuleStatusOptions,
): ModuleStatus {
  const data = widgetFor(widgets, module, "todo")?.data;
  const count = integerOf(data?.value);
  if (count === null) return EMPTY;
  if (count <= 0) return status(options.tr("Nothing pending"));
  return status(
    count === 1
      ? options.tr("1 open task")
      : options.tr("{count} open tasks", { count }),
    { badge: String(count) },
  );
}

function financesStatus(
  module: AppModule,
  widgets: readonly AppWidget[],
  options: ModuleStatusOptions,
): ModuleStatus {
  const data = widgetFor(widgets, module, "finances")?.data;
  if (!data) return EMPTY;
  const amount = data.amountMinor ?? integerOf(data.value);
  const currency = data.currency ?? data.label ?? "EUR";
  if (amount === null || !/^[A-Z]{3}$/.test(currency)) return EMPTY;
  return status(`${formatMoney(amount, currency, options.locale)} · ${options.tr("Spent this month")}`);
}

function datesStatus(
  module: AppModule,
  widgets: readonly AppWidget[],
  options: ModuleStatusOptions,
): ModuleStatus {
  const data = widgetFor(widgets, module, "dates")?.data;
  if (!data) return EMPTY;
  const localize = localizer(options, module.key);
  const days = integerOf(data.value);
  const title =
    data.params?.title !== undefined
      ? String(data.params.title)
      : t(data.detail ?? "", options.translations?.get(module.key), data.params);
  if (days === null || days <= 0 || !title) {
    return status(localize("No upcoming events."));
  }
  return status(localize("Next: {title}", { title }));
}

// eslint-disable-next-line complexity -- the resolver's renewal rules mirror the widget.
function papersStatus(
  module: AppModule,
  widgets: readonly AppWidget[],
  options: ModuleStatusOptions,
): ModuleStatus {
  const data = widgetFor(widgets, module, "papers")?.data;
  if (!data) return EMPTY;
  const localize = localizer(options, module.key);
  const days = integerOf(data.value);
  const label = data.label ?? "";
  if (label === "No expiry date" || !data.detail) {
    return status(localize("No expiry date"));
  }
  const labelText = localize(label || "Next renewal");
  const detailText = localize(data.detail, data.params);
  if (!detailText) return EMPTY;
  const withDays =
    days !== null && days > 0
      ? `${detailText} · ${days} ${days === 1 ? options.tr("day") : options.tr("days")}`
      : detailText;
  return status(`${labelText}: ${withDays}`, {
    urgent: days !== null && days >= 0 && days <= 30,
  });
}

function genericStatus(
  module: AppModule,
  widgets: readonly AppWidget[],
  options: ModuleStatusOptions,
): ModuleStatus {
  const data = widgetFor(widgets, module)?.data;
  if (!data) return EMPTY;
  const localize = localizer(options, module.key);
  const detail = data.detail ? localize(data.detail, data.params) : null;
  const label = data.label ? localize(data.label, data.params) : null;
  const text = detail ?? label ?? data.value ?? null;
  return status(text, { news: data.count !== null && data.count !== undefined && data.count > 0 });
}

/** The one-line summary shown on a module's row in the Módulos list. */
export function moduleStatus(
  module: AppModule,
  widgets: readonly AppWidget[],
  options: ModuleStatusOptions,
): ModuleStatus {
  switch (module.key) {
    case "owe-no":
      return oweNoStatus(module, widgets, options);
    case "todo":
      return todoStatus(module, widgets, options);
    case "finances":
      return financesStatus(module, widgets, options);
    case "dates":
      return datesStatus(module, widgets, options);
    case "papers":
      return papersStatus(module, widgets, options);
    default:
      return genericStatus(module, widgets, options);
  }
}

/** Modules in the panel's order, each paired with its status. Never reorders. */
export function modulesWithStatus(
  modules: readonly AppModule[],
  widgets: readonly AppWidget[],
  options: ModuleStatusOptions,
): ModuleWithStatus[] {
  return modules.map((module) => ({
    module,
    status: moduleStatus(module, widgets, options),
  }));
}

/** The header subtitle: «5 active modules», «1 active module» or none. */
export function activeModulesLabel(count: number, tr: Translator): string {
  if (count === 0) return tr("No active modules");
  if (count === 1) return tr("1 active module");
  return tr("{count} active modules", { count });
}

/** Case- and accent-insensitive search, so «papel» finds «Papeles» and «papeles». */
export function normalizeSearch(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

/**
 * Filters by module name or visible status and by the «With news» chip.
 * Keeps the panel's order; an empty query with the chip off returns everything.
 */
export function filterModuleRows(
  rows: readonly ModuleWithStatus[],
  query: string,
  onlyNews: boolean,
): ModuleWithStatus[] {
  const needle = normalizeSearch(query);
  return rows.filter(({ module, status: rowStatus }) => {
    if (onlyNews && !rowStatus.news) return false;
    if (!needle) return true;
    return normalizeSearch(`${module.name} ${rowStatus.text ?? ""}`).includes(needle);
  });
}
