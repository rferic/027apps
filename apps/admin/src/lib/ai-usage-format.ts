/**
 * Pure presentation helpers for the Platform → AI usage view. Kept separate
 * from the server loader so the page tests can render the view without a
 * database and the formatters are unit-tested directly.
 */

import type { Locale } from "@027apps/i18n/types.js";
import type { AiUsageOutcome } from "@027apps/core/ai/usage.js";
import { AI_USAGE_OUTCOMES } from "@027apps/core/ai/usage.js";
import { resolveTimeZone } from "@/lib/format-date";

export const AI_USAGE_PAGE_SIZE = 50;

export interface AiUsagePageFilters {
  moduleKey?: string;
  connectorId?: string;
  outcome?: AiUsageOutcome;
  /** Calendar day `YYYY-MM-DD` (UTC), already validated. */
  from?: string;
  to?: string;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function validCalendarDay(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    Number.isNaN(date.getTime()) ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return value;
}

function parseModule(value: string | undefined): string | undefined {
  const trimmed = value?.trim();
  return trimmed ? trimmed : undefined;
}

function parseConnector(value: string | undefined): string | undefined {
  return value && UUID.test(value) ? value : undefined;
}

function parseOutcome(value: string | undefined): AiUsageOutcome | undefined {
  if (!value) return undefined;
  return (AI_USAGE_OUTCOMES as readonly string[]).includes(value)
    ? (value as AiUsageOutcome)
    : undefined;
}

function parseDay(value: string | undefined): string | undefined {
  return value ? (validCalendarDay(value) ?? undefined) : undefined;
}

/** Reads the URL filters, dropping values the view cannot interpret. */
export function parseUsageFilters(
  searchParams: Record<string, string | string[] | undefined>,
): AiUsagePageFilters {
  return {
    moduleKey: parseModule(first(searchParams.module)),
    connectorId: parseConnector(first(searchParams.connector)),
    outcome: parseOutcome(first(searchParams.outcome)),
    from: parseDay(first(searchParams.from)),
    to: parseDay(first(searchParams.to)),
  } as AiUsagePageFilters;
}

export function usagePageCount(total: number): number {
  return Math.max(1, Math.ceil(Math.max(0, total) / AI_USAGE_PAGE_SIZE));
}

export function usageHref(filters: AiUsagePageFilters, page: number): string {
  const params = new URLSearchParams();
  if (filters.moduleKey) params.set("module", filters.moduleKey);
  if (filters.connectorId) params.set("connector", filters.connectorId);
  if (filters.outcome) params.set("outcome", filters.outcome);
  if (filters.from) params.set("from", filters.from);
  if (filters.to) params.set("to", filters.to);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/panel/ai-usage?${query}` : "/panel/ai-usage";
}

/**
 * Micros of the connector's currency as money. Two decimals by default, up to
 * four for the fractions a single AI call costs.
 */
export function formatMicros(micros: number, currency: string, locale: Locale): string {
  const amount = (Number.isFinite(micros) ? micros : 0) / 1_000_000;
  try {
    return new Intl.NumberFormat(locale, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 4,
    }).format(amount);
  } catch {
    return `${amount.toFixed(4)} ${currency}`;
  }
}

export function formatInteger(value: number, locale: Locale): string {
  return new Intl.NumberFormat(locale).format(Number.isFinite(value) ? value : 0);
}

export function formatDateTime(
  value: string,
  { locale, timeZone }: { locale: Locale; timeZone: string },
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat(locale, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: resolveTimeZone(timeZone),
  }).format(date);
}

const MODULE_LABELS: Record<string, string> = {
  finanzas: "Finanzas",
  notnow: "NotNow",
  todo: "NotNow",
  oweno: "OweNo",
  "owe-no": "OweNo",
  fixture: "Fixture",
};

/** Friendly module name for a `module_key`; unknown keys keep their key. */
export function moduleLabel(moduleKey: string): string {
  return MODULE_LABELS[moduleKey] ?? moduleKey.charAt(0).toUpperCase() + moduleKey.slice(1);
}
