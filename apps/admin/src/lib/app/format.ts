import type { Locale } from "@027apps/i18n/types.js";
import type { Translator } from "./types";

/**
 * Presentation helpers for the web client's money and dates (ADR 0008).
 *
 * Money arrives as integer minor units plus an ISO 4217 code: the server never
 * formats it, and this module is the only place that turns it into text. Dates
 * are calendar dates (`YYYY-MM-DD`) formatted in UTC, so a day never shifts
 * with the viewer's time zone.
 */

/** `12.34` for EUR in English, `12,34` in Spanish; the currency is the code's. */
export function formatMoney(amountMinor: number, currency: string, locale: Locale): string {
  try {
    return new Intl.NumberFormat(locale, { style: "currency", currency }).format(amountMinor / 100);
  } catch {
    // An unknown code must not hide the number: show it with the code instead.
    return `${amountMinor / 100} ${currency}`;
  }
}

/** The decimal separator `Intl` uses for a language, to prefill the form. */
export function decimalSeparator(locale: Locale): string {
  const parts = new Intl.NumberFormat(locale).formatToParts(1.1);
  return parts.find((part) => part.type === "decimal")?.value ?? ".";
}

/** A stored amount as the text the amount field starts with, e.g. `12,34`. */
export function amountInputValue(amountMinor: number, locale: Locale): string {
  const value = (Math.abs(amountMinor) / 100).toFixed(2);
  return value.replace(".", decimalSeparator(locale));
}

/**
 * "12,34", "12.34" and "12" into cents. A missing, zero, negative or
 * three-decimal amount is not money the form can save.
 */
export function parseAmountToMinor(raw: FormDataEntryValue | null | undefined): number | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(value) && value > 0 ? value : null;
}

/**
 * A share as entered in exact mode: like `parseAmountToMinor`, but zero is a
 * valid share and an empty value is not (the caller decides what empty means).
 */
export function parseShareToMinor(raw: FormDataEntryValue | null | undefined): number | null {
  if (typeof raw !== "string") return null;
  const normalized = raw.trim().replace(/\s/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Math.round(Number(normalized) * 100);
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/**
 * A calendar date as `Dec 7, 2026` (English) or `7 dic 2026` (Spanish). It is
 * built and formatted in UTC on purpose: a `date` is a day, not an instant.
 */
export function formatCalendarDate(value: string, locale: Locale): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return "—";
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
    return "—";
  }
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

/** Today's calendar date in UTC, as `YYYY-MM-DD`, for the new-expense form. */
export function todayISO(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** `4 members` / `1 member`, pluralized in the request language. */
export function formatMemberCount(count: number, tr: Translator): string {
  if (count === 1) return tr("{count} member", { count });
  return tr("{count} members", { count });
}

export type BalanceTone = "positive" | "negative" | "zero";

/** Which semantic color a balance uses: owed, owing or settled. */
export function balanceTone(amountMinor: number): BalanceTone {
  if (amountMinor > 0) return "positive";
  if (amountMinor < 0) return "negative";
  return "zero";
}

/**
 * The caller's own balance in words, never a bare zero: "You are owed 12,34 €",
 * "You owe 8,40 €" or "All settled".
 */
export function ownBalanceLabel(
  amountMinor: number,
  currency: string,
  locale: Locale,
  tr: Translator,
): string {
  if (amountMinor > 0) {
    return tr("You are owed {amount}", { amount: formatMoney(amountMinor, currency, locale) });
  }
  if (amountMinor < 0) {
    return tr("You owe {amount}", { amount: formatMoney(-amountMinor, currency, locale) });
  }
  return tr("All settled");
}

/**
 * One member's balance from the viewer's point of view: the viewer gets "You
 * are owed" / "You owe"; anybody else is named. Zero is always "All settled".
 */
export function memberBalanceLabel(input: {
  name: string;
  amountMinor: number;
  isViewer: boolean;
  currency: string;
  locale: Locale;
  tr: Translator;
}): string {
  const { name, amountMinor, isViewer, currency, locale, tr } = input;
  if (amountMinor === 0) return tr("All settled");
  const amount = formatMoney(Math.abs(amountMinor), currency, locale);
  if (isViewer) {
    return amountMinor > 0
      ? tr("You are owed {amount}", { amount })
      : tr("You owe {amount}", { amount });
  }
  return amountMinor > 0
    ? tr("{name} is owed {amount}", { name, amount })
    : tr("{name} owes {amount}", { name, amount });
}
