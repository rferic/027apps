import type { LocalizedCatalogue } from "@027apps/finances/catalogue.js";
import type { RecurringSeriesView } from "@027apps/finances/recurring.js";
import type { Translator } from "@/lib/app/types";

/**
 * Shared recurring-expenses UI helpers for the panel and the PWA. Series come
 * already ordered by estimated next date from the API; these helpers only
 * resolve localized labels and accessible text.
 */

/** Localized leaf label with its group as fallback (catalogue keys are stable). */
export function recurringCategoryLabel(
  series: Pick<RecurringSeriesView, "category_key" | "group_key">,
  catalogue: LocalizedCatalogue,
): string {
  const leaf = catalogue.leaves.find((entry) => entry.key === series.category_key);
  if (leaf) return leaf.label;
  const group = catalogue.groups.find((entry) => entry.key === series.group_key);
  return group?.label ?? series.category_key;
}

export function recurringFrequencyLabel(
  frequency: RecurringSeriesView["frequency"],
  tr: Translator,
): string {
  switch (frequency) {
    case "weekly":
      return tr("Weekly");
    case "biweekly":
      return tr("Every 2 weeks");
    case "quarterly":
      return tr("Every 3 months");
    case "annual":
      return tr("Yearly");
    default:
      return tr("Monthly");
  }
}

export function recurringStatusLabel(
  status: RecurringSeriesView["status"],
  tr: Translator,
): string {
  if (status === "confirmed") return tr("Confirmed");
  if (status === "muted") return tr("Silenced");
  return tr("Detected");
}

export function recurringPriceTrendLabel(
  series: Pick<RecurringSeriesView, "price_changed" | "price_trend">,
  tr: Translator,
): string | null {
  if (!series.price_changed) return null;
  return series.price_trend === "decrease" ? tr("Price decreased") : tr("Price increased");
}

export function recurringOccurrencesText(count: number, tr: Translator): string {
  return tr("{count} occurrences", { count });
}

/** A marked series with a single occurrence relies on an estimate, not a pattern. */
export function recurringIsEstimated(
  series: Pick<RecurringSeriesView, "source" | "occurrence_count">,
): boolean {
  return series.source === "marked" && series.occurrence_count < 2;
}

export function recurringSourceLabel(
  series: Pick<RecurringSeriesView, "source">,
  tr: Translator,
): string {
  return series.source === "marked" ? tr("Marked") : tr("Detected");
}
