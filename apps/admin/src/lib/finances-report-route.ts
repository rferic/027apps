import { DomainError } from "@027apps/core/errors.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { FinancesDeps } from "@027apps/finances/service.js";
import {
  buildFinancesReport,
  localizeReport,
  reportQuerySchema,
  type FinancesReport,
  type ReportQueryInput,
} from "@027apps/finances/report.js";
import { reportToCsv } from "@027apps/finances/report-csv.js";

/**
 * Shared plumbing of the Finances report routes (spec §11.1, task 10): the
 * JSON report and the CSV export parse the exact same query and run the same
 * localized use case, so both always carry the same figures and filters.
 */

function parseYear(value: string): number {
  if (!/^\d{4}$/.test(value)) {
    throw new DomainError("validation_failed", "invalid year");
  }
  return Number(value);
}

const OPTIONAL_FILTER_KEYS = [
  "concept",
  "nature",
  "recurring",
  "cost_type",
  "beneficiary",
  "reimbursable",
  "envelope",
  "account_id",
  "bank_account_id",
] as const;

function parseCategories(searchParams: URLSearchParams): string[] {
  const categories = searchParams
    .getAll("categories")
    .flatMap((value) => value.split(","))
    .map((value) => value.trim())
    .filter((value) => value !== "");
  return [...new Set(categories)];
}

function copyOptionalFilters(
  searchParams: URLSearchParams,
  raw: Record<string, unknown>,
): void {
  for (const key of OPTIONAL_FILTER_KEYS) {
    const value = searchParams.get(key);
    if (value !== null && value !== "") raw[key] = value;
  }
}

/** Parses `?from&to&group_by&categories&...&year` into the use-case input. */
export function parseReportSearchParams(searchParams: URLSearchParams): ReportQueryInput {
  const raw: Record<string, unknown> = {
    from: searchParams.get("from") ?? "",
    to: searchParams.get("to") ?? "",
    group_by: searchParams.get("group_by") ?? "category",
  };
  const categories = parseCategories(searchParams);
  if (categories.length > 0) raw.categories = categories;
  copyOptionalFilters(searchParams, raw);
  const year = searchParams.get("year");
  if (year !== null && year !== "") raw.year = parseYear(year);
  const parsed = reportQuerySchema.safeParse(raw);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Invalid report query", parsed.error.flatten());
  }
  return parsed.data;
}

export async function buildLocalizedReport(
  deps: FinancesDeps,
  userId: string,
  query: ReportQueryInput,
  locale: string,
): Promise<FinancesReport> {
  return localizeReport(await buildFinancesReport(deps, userId, query), locale);
}

/** The module's configured default currency, used when the period has no rows. */
export async function readDefaultCurrency(db: QueryClient): Promise<string> {
  try {
    const { rows } = await db.query(
      "select value from public.settings where key = 'finances.default_currency'",
    );
    const value = rows[0]?.value;
    if (typeof value === "string" && value.trim() !== "") return value.trim();
    if (typeof value === "number") return String(value);
  } catch {
    // A missing or unreadable setting falls back to the ISO default below.
  }
  return "EUR";
}

/** One CSV response with attachment headers; the door adds the request id. */
export function reportCsvResponse(
  report: FinancesReport,
  locale: string,
  currency: string,
): Response {
  const csv = reportToCsv(report, { locale, currency });
  return new Response(csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="finances-report-${report.from}_${report.to}.csv"`,
      "cache-control": "no-store",
      pragma: "no-cache",
    },
  });
}
