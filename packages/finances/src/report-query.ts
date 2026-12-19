import type { LocalizedCatalogue } from "./catalogue.js";

/**
 * URL filter state for the Finances report (spec §10, task 10). The panel page
 * reads the query string with these helpers, the client screen writes links and
 * the CSV export with the same shape, so the report, its drill-down and the CSV
 * always see the exact same filters.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR = /^\d{4}$/;
const CATEGORY_KEY = /^[a-z_]+\.[a-z_]+$/;

export interface FinancesReportFilters {
  from: string | null;
  to: string | null;
  categories: string[];
  concept: string | null;
  nature: string | null;
  recurring: string | null;
  cost_type: string | null;
  beneficiary: string | null;
  reimbursable: string | null;
  envelope: string | null;
}

export const REPORT_BASE_HREF = "/panel/finances/report";
export const REPORT_EXPORT_BASE_HREF = "/api/v1/finances/report/export";

function searchValue(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const value = searchParams[key];
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.join(",").trim();
  return "";
}

function validDate(value: string): string | null {
  return DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? value : null;
}

function allowed(value: string, domain: readonly string[]): string | null {
  return domain.includes(value) ? value : null;
}

export function emptyReportFilters(): FinancesReportFilters {
  return {
    from: null,
    to: null,
    categories: [],
    concept: null,
    nature: null,
    recurring: null,
    cost_type: null,
    beneficiary: null,
    reimbursable: null,
    envelope: null,
  };
}

/** Parses and validates the report filters from the URL against the catalogue. */
export function parseReportFilters(
  searchParams: Record<string, string | string[] | undefined>,
  catalogue: LocalizedCatalogue,
): FinancesReportFilters {
  const leafKeys = new Set(catalogue.leaves.map((leaf) => leaf.key));
  const groupKeys = new Set(catalogue.groups.map((group) => group.key));
  let from = validDate(searchValue(searchParams, "from"));
  let to = validDate(searchValue(searchParams, "to"));
  if (from && to && from > to) to = null;
  const rawCategories = searchValue(searchParams, "categories");
  const categories = [
    ...new Set(
      rawCategories
        .split(",")
        .map((entry) => entry.trim())
        .filter(
          (entry) =>
            (CATEGORY_KEY.test(entry) && leafKeys.has(entry)) || groupKeys.has(entry),
        ),
    ),
  ];
  const envelopeRaw = searchValue(searchParams, "envelope");
  const envelope = envelopeRaw === "none" || UUID.test(envelopeRaw) ? envelopeRaw : null;
  const rawConcept = searchValue(searchParams, "concept");
  const concept = rawConcept.length > 0 && rawConcept.length <= 120 ? rawConcept : null;
  const domains = catalogue.attribute_domains;
  return {
    from,
    to,
    categories,
    concept,
    nature: allowed(searchValue(searchParams, "nature"), domains.nature),
    recurring: allowed(searchValue(searchParams, "recurring"), domains.recurring),
    cost_type: allowed(searchValue(searchParams, "cost_type"), domains.cost_type),
    beneficiary: allowed(searchValue(searchParams, "beneficiary"), domains.beneficiary),
    reimbursable: allowed(searchValue(searchParams, "reimbursable"), domains.reimbursable),
    envelope,
  };
}

/** Explicit `year` or the year of the selected range; null when neither is set. */
export function parseReportYear(
  searchParams: Record<string, string | string[] | undefined>,
  filters: FinancesReportFilters,
): number | null {
  const raw = searchValue(searchParams, "year");
  if (YEAR.test(raw)) {
    const parsed = Number(raw);
    if (parsed >= 2000 && parsed <= 2100) return parsed;
  }
  const end = filters.to ?? filters.from;
  if (end && DATE.test(end)) return Number(end.slice(0, 4));
  return null;
}

/** A catalogue group or leaf key while the report is drilled into that category. */
export function parseReportDetail(
  searchParams: Record<string, string | string[] | undefined>,
  catalogue: LocalizedCatalogue,
): string | null {
  const raw = searchValue(searchParams, "detail");
  if (catalogue.groups.some((group) => group.key === raw)) return raw;
  return catalogue.leaves.some((leaf) => leaf.key === raw) ? raw : null;
}

/** The calendar year at an instant in an IANA time zone (fallback UTC). */
export function currentYearInTimeZone(timeZone: string | null | undefined, now: Date = new Date()): number {
  const zone = typeof timeZone === "string" && timeZone.length > 0 ? timeZone : "UTC";
  try {
    const formatted = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      year: "numeric",
    }).format(now);
    const year = Number(formatted);
    if (Number.isInteger(year)) return year;
  } catch {
    // An invalid zone falls back to UTC instead of the server's local zone.
  }
  return now.getUTCFullYear();
}

export function cleanReportFilters(filters: FinancesReportFilters): FinancesReportFilters {
  return {
    from: filters.from || null,
    to: filters.to || null,
    categories: [...new Set(filters.categories.filter((key) => key !== ""))],
    concept: filters.concept?.trim() || null,
    nature: filters.nature || null,
    recurring: filters.recurring || null,
    cost_type: filters.cost_type || null,
    beneficiary: filters.beneficiary || null,
    reimbursable: filters.reimbursable || null,
    envelope: filters.envelope || null,
  };
}

export function hasReportFilters(filters: FinancesReportFilters): boolean {
  const cleaned = cleanReportFilters(filters);
  return (
    cleaned.from !== null ||
    cleaned.to !== null ||
    cleaned.categories.length > 0 ||
    cleaned.concept !== null ||
    cleaned.nature !== null ||
    cleaned.recurring !== null ||
    cleaned.cost_type !== null ||
    cleaned.beneficiary !== null ||
    cleaned.reimbursable !== null ||
    cleaned.envelope !== null
  );
}

function appendFilters(params: URLSearchParams, filters: FinancesReportFilters): void {
  const cleaned = cleanReportFilters(filters);
  if (cleaned.from) params.set("from", cleaned.from);
  if (cleaned.to) params.set("to", cleaned.to);
  if (cleaned.categories.length > 0) params.set("categories", cleaned.categories.join(","));
  if (cleaned.concept) params.set("concept", cleaned.concept);
  if (cleaned.nature) params.set("nature", cleaned.nature);
  if (cleaned.recurring) params.set("recurring", cleaned.recurring);
  if (cleaned.cost_type) params.set("cost_type", cleaned.cost_type);
  if (cleaned.beneficiary) params.set("beneficiary", cleaned.beneficiary);
  if (cleaned.reimbursable) params.set("reimbursable", cleaned.reimbursable);
  if (cleaned.envelope) params.set("envelope", cleaned.envelope);
}

export interface ReportLinkOptions {
  year?: number | null;
  detail?: string | null;
  baseHref?: string;
  /** Selected group; kept in the panel URL as `account`. */
  accountId?: string | null;
  /** Selected bank account; kept in the panel URL as `bank_account`. */
  bankAccountId?: string | null;
}

/**
 * The panel URL for the same filters. Default range dates are not in the
 * filters state, so they stay out of the URL and each chip can be removed
 * back to the clean report; custom dates travel as normal filters.
 */
export function reportQueryString(
  filters: FinancesReportFilters,
  options: ReportLinkOptions = {},
): string {
  const params = new URLSearchParams();
  if (options.accountId) params.set("account", options.accountId);
  if (options.bankAccountId) params.set("bank_account", options.bankAccountId);
  appendFilters(params, filters);
  if (options.year != null) params.set("year", String(options.year));
  if (options.detail) params.set("detail", options.detail);
  const query = params.toString();
  const base = options.baseHref ?? REPORT_BASE_HREF;
  return query ? `${base}?${query}` : base;
}

/** The CSV export URL with the effective period and every active filter. */
export function reportExportQueryString(
  filters: FinancesReportFilters,
  options: {
    from: string;
    to: string;
    year: number;
    detail?: string | null;
    accountId?: string | null;
    bankAccountId?: string | null;
  },
): string {
  const params = new URLSearchParams();
  if (options.accountId) params.set("account_id", options.accountId);
  if (options.bankAccountId) params.set("bank_account_id", options.bankAccountId);
  const effective = { ...filters, from: options.from, to: options.to };
  appendFilters(params, effective);
  params.set("group_by", "category");
  params.set("year", String(options.year));
  if (options.detail) params.set("detail", options.detail);
  return `${REPORT_EXPORT_BASE_HREF}?${params.toString()}`;
}

/**
 * The twelve calendar months ending with the month of `now`: the first day of
 * the month eleven months back through the last day of `now`'s month. The
 * report's monthly evolution then charts twelve complete monthly buckets.
 */
export function lastTwelveMonthsRange(now: Date = new Date()): { from: string; to: string } {
  const year = now.getFullYear();
  const month = now.getMonth();
  const start = new Date(Date.UTC(year, month - 11, 1));
  const end = new Date(Date.UTC(year, month + 1, 0));
  return {
    from: start.toISOString().slice(0, 10),
    to: end.toISOString().slice(0, 10),
  };
}
