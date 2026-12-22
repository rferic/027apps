/**
 * Closed Dates event catalogue: 6 groups, 18 selectable categories and the
 * reserved `source` kind used only by projections from other modules.
 *
 * The generated file is the source of the semantic colour/icon pairs and the
 * nine-locale labels; the SQL check constraint and the API schemas mirror the
 * same keys. Labels are resolved through the catalogue (never through a
 * generic `tr()` key) because some English words collide with core UI copy
 * such as `Home` (home screen vs household).
 */

import {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_COLORS,
  EVENT_CATEGORY_ICONS,
  EVENT_CATEGORY_KEYS,
  EVENT_GOOGLE_CATEGORY,
  EVENT_GROUP_KEYS,
  EVENT_GROUPS,
  EVENT_KINDS,
  EVENT_LOCALES,
  EVENT_SOURCE_CATEGORY,
  type EventGoogleCategory,
  type EventCategory,
  type EventCategoryColor,
  type EventCategoryIcon,
  type EventCategoryKey,
  type EventGroup,
  type EventGroupKey,
  type EventKind,
  type EventLabels,
  type EventLocale,
  type EventSourceCategory,
} from "./catalogue.generated";

export {
  EVENT_CATEGORIES,
  EVENT_CATEGORY_COLORS,
  EVENT_CATEGORY_ICONS,
  EVENT_CATEGORY_KEYS,
  EVENT_GOOGLE_CATEGORY,
  EVENT_GROUP_KEYS,
  EVENT_GROUPS,
  EVENT_KINDS,
  EVENT_LOCALES,
  EVENT_SOURCE_CATEGORY,
  type EventGoogleCategory,
  type EventCategory,
  type EventCategoryColor,
  type EventCategoryIcon,
  type EventCategoryKey,
  type EventGroup,
  type EventGroupKey,
  type EventKind,
  type EventLabels,
  type EventLocale,
  type EventSourceCategory,
};

/** Style projection exposed on every event and on the catalogue endpoint. */
export interface EventCategoryView {
  key: EventKind;
  group_key: EventGroupKey | null;
  color: EventCategoryColor;
  icon: EventCategoryIcon;
  group_color: EventCategoryColor | null;
  group_icon: EventCategoryIcon | null;
}

export interface LocalizedEventGroup {
  key: EventGroupKey;
  label: string;
  sort_order: number;
  color: EventCategoryColor;
  icon: EventCategoryIcon;
}

export interface LocalizedEventCategory {
  key: EventCategoryKey;
  group_key: EventGroupKey;
  label: string;
  sort_order: number;
  color: EventCategoryColor;
  icon: EventCategoryIcon;
}

export interface LocalizedEventSource {
  key: "source";
  label: string;
  color: EventCategoryColor;
  icon: EventCategoryIcon;
}

export interface LocalizedEventCatalogue {
  locale: EventLocale;
  groups: LocalizedEventGroup[];
  categories: LocalizedEventCategory[];
  source: LocalizedEventSource;
}

const FALLBACK_STYLE: EventCategoryView = {
  key: "other",
  group_key: "other",
  color: "graphite",
  icon: "tag",
  group_color: "graphite",
  group_icon: "folder",
};

export function isLocalEventKind(value: unknown): value is EventCategoryKey {
  return typeof value === "string" && (EVENT_CATEGORY_KEYS as readonly string[]).includes(value);
}

export function isEventKind(value: unknown): value is EventKind {
  return typeof value === "string" && (EVENT_KINDS as readonly string[]).includes(value);
}

/** Only birthdays and anniversaries repeat yearly (and are always all-day). */
export function isAnnualKind(kind: string): boolean {
  return kind === "birthday" || kind === "anniversary";
}

/** Reserved kind of events imported from Google Calendar; never selectable on create. */
export function isGoogleKind(kind: string): boolean {
  return kind === "google";
}

/** Static colour/icon metadata of one event kind, including reserved `source`. */
export function categoryStyleFor(kind: string): EventCategoryView {
  if (kind === "source") {
    return {
      key: "source",
      group_key: null,
      color: EVENT_SOURCE_CATEGORY.color,
      icon: EVENT_SOURCE_CATEGORY.icon,
      group_color: null,
      group_icon: null,
    };
  }
  if (kind === "google") {
    return {
      key: "google",
      group_key: null,
      color: EVENT_GOOGLE_CATEGORY.color,
      icon: EVENT_GOOGLE_CATEGORY.icon,
      group_color: null,
      group_icon: null,
    };
  }
  const category = EVENT_CATEGORIES.find((entry) => entry.key === kind);
  if (!category) return { ...FALLBACK_STYLE };
  const group = EVENT_GROUPS.find((entry) => entry.key === category.group_key);
  return {
    key: category.key as EventKind,
    group_key: category.group_key as EventGroupKey,
    color: category.color,
    icon: category.icon,
    group_color: group?.color ?? category.color,
    group_icon: group?.icon ?? category.icon,
  };
}

function normalizeLocale(locale: string | null | undefined): EventLocale {
  const base = String(locale ?? "").toLowerCase().split("-")[0];
  return (EVENT_LOCALES as readonly string[]).includes(base) ? (base as EventLocale) : "en";
}

function translated(row: { labels: EventLabels }, locale: EventLocale): string {
  return row.labels[locale] ?? row.labels.en;
}

/** Closed catalogue with translated labels plus semantic colour/icon metadata. */
export function localizedCatalogue(
  locale: string | null | undefined,
): LocalizedEventCatalogue {
  const resolved = normalizeLocale(locale);
  const groups = [...EVENT_GROUPS]
    .sort((left, right) => left.sort_order - right.sort_order)
    .map((group) => ({
      key: group.key as EventGroupKey,
      label: translated(group, resolved),
      sort_order: group.sort_order,
      color: group.color,
      icon: group.icon,
    }));
  const categories = [...EVENT_CATEGORIES]
    .sort((left, right) => left.sort_order - right.sort_order)
    .map((category) => ({
      key: category.key as EventCategoryKey,
      group_key: category.group_key as EventGroupKey,
      label: translated(category, resolved),
      sort_order: category.sort_order,
      color: category.color,
      icon: category.icon,
    }));
  return {
    locale: resolved,
    groups,
    categories,
    source: {
      key: "source",
      label: translated(EVENT_SOURCE_CATEGORY, resolved),
      color: EVENT_SOURCE_CATEGORY.color,
      icon: EVENT_SOURCE_CATEGORY.icon,
    },
  };
}

/** Translated label of any event kind, including the reserved `source`. */
export function categoryLabel(kind: string, locale: string | null | undefined): string {
  if (kind === "source") return translated(EVENT_SOURCE_CATEGORY, normalizeLocale(locale));
  if (kind === "google") return translated(EVENT_GOOGLE_CATEGORY, normalizeLocale(locale));
  const category = EVENT_CATEGORIES.find((entry) => entry.key === kind);
  return category ? translated(category, normalizeLocale(locale)) : kind;
}
