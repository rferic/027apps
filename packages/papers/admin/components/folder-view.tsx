import type { ReactNode } from "react";
import type {
  DocumentCategoryColor,
} from "../../src/catalogue.generated";
import { CategoryChip } from "./category-style";
import type { IconName } from "@027apps/core/icons";

export interface PaperViewTabsLabels {
  all: string;
  byCategory: string;
  view: string;
}

/** `All | By category` segmented links shared by the panel and the PWA. */
export function PaperViewTabs({
  view,
  allHref,
  foldersHref,
  labels,
}: {
  view: "all" | "folders";
  allHref: string;
  foldersHref: string;
  labels: PaperViewTabsLabels;
}) {
  return (
    <nav
      aria-label={labels.view}
      className="paper-view-tabs"
      data-paper-view-selector="true"
    >
      <a
        href={allHref}
        className="paper-view-tab"
        aria-current={view === "all" ? "true" : undefined}
        data-paper-view="all"
      >
        {labels.all}
      </a>
      <a
        href={foldersHref}
        className="paper-view-tab"
        aria-current={view === "folders" ? "true" : undefined}
        data-paper-view="folders"
      >
        {labels.byCategory}
      </a>
    </nav>
  );
}

export interface PaperFolderBreadcrumbItem {
  label: string;
  href?: string;
}

/** Folder path with links back to the root and to the parent group. */
export function PaperFolderBreadcrumbs({
  label,
  items,
}: {
  label: string;
  items: readonly PaperFolderBreadcrumbItem[];
}) {
  return (
    <nav aria-label={label} className="paper-breadcrumb" data-folder-breadcrumbs="true">
      <ol className="paper-breadcrumb-list">
        {items.map((item, index) => (
          <li key={`${item.href ?? "current"}-${index}`} className="paper-breadcrumb-item">
            {item.href ? (
              <a href={item.href} className="paper-breadcrumb-link">
                {item.label}
              </a>
            ) : (
              <span className="paper-breadcrumb-current" aria-current="page">
                {item.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export interface PaperFolderListItem {
  key: string;
  label: string;
  color: DocumentCategoryColor;
  icon: IconName;
  count: number;
}

/** Folder list for the 10 groups or a group's categories, with visible counts. */
export function PaperFolderList({
  kind,
  items,
  hrefFor,
  countTemplate,
  heading,
  emptyLabel,
}: {
  kind: "groups" | "categories";
  items: readonly PaperFolderListItem[];
  hrefFor: (key: string) => string;
  /** Localized `Documents: {count}` template. */
  countTemplate: string;
  heading?: ReactNode;
  emptyLabel?: string;
}) {
  if (items.length === 0 && emptyLabel) {
    return <PaperFolderEmpty message={emptyLabel} />;
  }
  return (
    <div className="paper-folder-section" data-folder-list={kind}>
      {heading ? <h2 className="paper-folder-heading">{heading}</h2> : null}
      <ul className="paper-folder-list">
        {items.map((item) => (
          <li key={item.key}>
            <a
              href={hrefFor(item.key)}
              className="paper-folder-link"
              data-folder-kind={kind}
              data-folder-key={item.key}
              data-folder-count={item.count}
            >
              <CategoryChip
                kind={kind === "groups" ? "group" : "category"}
                label={item.label}
                color={item.color}
                icon={item.icon}
              />
              <span className="paper-folder-count">
                {countTemplate.replace("{count}", String(item.count))}
              </span>
              <span className="paper-folder-chevron" aria-hidden="true">
                ›
              </span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PaperFolderEmpty({ message }: { message: string }) {
  return (
    <p className="paper-folder-empty" data-folder-empty="true">
      {message}
    </p>
  );
}
