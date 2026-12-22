import {
  CategoryNotFoundError,
  localizedCatalogue,
  type DocumentCategoryColor,
  type DocumentCategoryIcon,
} from "./catalogue";
import { bandLabel, expiryLabel, projectExpiry, type ExpiryBandDays, type ExpiryStatus } from "./expiry";
import type { ProjectedDocumentListItem } from "./list";
import type { DocumentSummary } from "./service";

/**
 * Read-time presentation of a document for the REST API (spec 2026-12-14
 * §6.2, §10.1). It adds the translated category and group labels, their
 * catalogue colour/icon style and the expiry projection (`days_left`,
 * `expiry_status`, visual band) to the stored summary; nothing here is
 * persisted and nothing mentions files or events.
 */
export interface DocumentView extends DocumentSummary {
  category_label: string;
  category_color: DocumentCategoryColor;
  category_icon: DocumentCategoryIcon;
  group_key: string;
  group_label: string;
  group_color: DocumentCategoryColor;
  group_icon: DocumentCategoryIcon;
  days_left: number | null;
  expiry_status: ExpiryStatus;
  band_days: ExpiryBandDays | null;
  expiry_label: string;
  band_label: string | null;
}

/**
 * The name shown in lists, detail and widgets: the document's `title` when
 * present, otherwise the localized category label (documents created before
 * 1.8.0 or without a name).
 */
export function documentDisplayTitle(
  document: Pick<DocumentSummary, "title">,
  categoryLabel: string,
): string {
  const title = document.title?.trim();
  return title && title.length > 0 ? title : categoryLabel;
}

export interface DocumentViewOptions {
  /** Request locale; falls back to English when unsupported. */
  locale?: string | null;
  /** Today in `localization.timezone`, as `YYYY-MM-DD`. */
  today: string;
}

/** Enriches one stored summary with localized category/group and expiry projection. */
export function presentDocument(
  document: DocumentSummary,
  options: DocumentViewOptions,
): DocumentView {
  const catalogue = localizedCatalogue(options.locale);
  const category = catalogue.categories.find((entry) => entry.key === document.category_key);
  if (!category) throw new CategoryNotFoundError(document.category_key);
  const group = catalogue.groups.find((entry) => entry.key === category.group_key);
  const expiry = projectExpiry(document.expires_on, options.today);
  return {
    ...document,
    category_label: category.label,
    category_color: category.color,
    category_icon: category.icon,
    group_key: category.group_key,
    group_label: group?.label ?? category.group_key,
    group_color: group?.color ?? category.color,
    group_icon: group?.icon ?? category.icon,
    days_left: expiry.days_left,
    expiry_status: expiry.expiry_status,
    band_days: expiry.band_days,
    expiry_label: expiryLabel(expiry, options.locale),
    band_label: bandLabel(expiry, options.locale),
  };
}

/** Keeps the projection produced by `listDocuments` and adds the document fields. */
export function presentProjectedDocument(
  item: ProjectedDocumentListItem<DocumentSummary>,
): DocumentView {
  return {
    ...item.document,
    category_label: item.category.label,
    category_color: item.category.color,
    category_icon: item.category.icon,
    group_key: item.category.group_key,
    group_label: item.group.label,
    group_color: item.group.color,
    group_icon: item.group.icon,
    days_left: item.expiry.days_left,
    expiry_status: item.expiry.expiry_status,
    band_days: item.expiry.band_days,
    expiry_label: item.expiry_label,
    band_label: item.band_label,
  };
}
