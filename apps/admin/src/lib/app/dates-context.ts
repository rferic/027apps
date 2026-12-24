import { monthRange } from "@027apps/dates/panel.js";
import { safeMonth } from "./dates-display";

/**
 * Small navigation context for the Dates screens of `/app`: which tab the
 * person came from and which month they were looking at. The URLs carry it so
 * refreshing, opening an event or editing it never resets the calendar month
 * the person was browsing (audit N4).
 */

export type DatesTab = "upcoming" | "calendar";

export interface DatesContext {
  tab: DatesTab;
  month: string | null;
}

type QueryValue = string | string[] | undefined;

export interface DatesContextQuery {
  tab?: QueryValue;
  view?: QueryValue;
  month?: QueryValue;
}

function first(value: QueryValue): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** A real `YYYY-MM` month, unlike a hand-edited or empty query value. */
export function isValidMonth(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}$/.test(value)) return false;
  try {
    monthRange(value);
    return true;
  } catch {
    return false;
  }
}

/** The requested tab, with Upcoming as the default screen. */
export function datesTabOf(query: DatesContextQuery): DatesTab {
  const requested = first(query.tab) ?? first(query.view);
  return requested === "calendar" ? "calendar" : "upcoming";
}

/** The list page's tab and a safe month (the current one when absent/invalid). */
export function resolveDatesListQuery(query: DatesContextQuery): {
  tab: DatesTab;
  month: string;
} {
  return { tab: datesTabOf(query), month: safeMonth(first(query.month)) };
}

/** Explicit context carried by event detail, edit and create URLs. */
export function explicitDatesContext(query: DatesContextQuery): DatesContext {
  const rawMonth = first(query.month);
  return {
    tab: datesTabOf(query),
    month: isValidMonth(rawMonth) ? rawMonth : null,
  };
}

/** `?tab=calendar&month=YYYY-MM`, `?month=YYYY-MM` or an empty string. */
export function datesContextQuery(context: DatesContext): string {
  const params = new URLSearchParams();
  if (context.tab === "calendar") params.set("tab", "calendar");
  if (context.month) params.set("month", context.month);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/** The Dates list (Upcoming or Calendar) that preserves the context. */
export function datesListHref(context: DatesContext): string {
  return `/app/dates${datesContextQuery(context)}`;
}

/** One event's detail link that remembers the list tab and month. */
export function datesEventHref(eventId: string, context: DatesContext): string {
  return `/app/dates/${eventId}${datesContextQuery(context)}`;
}

export const DATES_CONTEXT_TAB_FIELD = "return_tab";
export const DATES_CONTEXT_MONTH_FIELD = "return_month";

/** Hidden form fields that carry the context through server actions. */
export function datesContextFields(context: DatesContext): Record<string, string> {
  const fields: Record<string, string> = {};
  if (context.tab === "calendar") fields[DATES_CONTEXT_TAB_FIELD] = "calendar";
  if (context.month) fields[DATES_CONTEXT_MONTH_FIELD] = context.month;
  return fields;
}

/** Reads and validates the context hidden fields of a Dates form. */
export function datesContextFromFormData(formData: FormData): DatesContext {
  const tab = formData.get(DATES_CONTEXT_TAB_FIELD) === "calendar" ? "calendar" : "upcoming";
  const rawMonth = formData.get(DATES_CONTEXT_MONTH_FIELD);
  const month = typeof rawMonth === "string" && isValidMonth(rawMonth) ? rawMonth : null;
  return { tab, month };
}
