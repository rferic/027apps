import Link from "next/link";
import { notFound } from "next/navigation";
import {
  PaperFolderBreadcrumbs,
  PaperFolderList,
  PaperViewTabs,
  type PaperFolderBreadcrumbItem,
} from "@027apps/papers/admin/components/folder-view";
import { PaperViewMemory } from "@027apps/papers/admin/components/paper-view-memory";
import type { PaperFolderGroup } from "@027apps/papers/folders.js";
import type { PaperViewMode } from "@027apps/papers/preferences.js";
import {
  DocumentListFilters,
  type DocumentListFiltersValue,
} from "@/components/app/papers/document-list-filters";
import { DueSoonBlock } from "@/components/app/papers/due-soon-block";
import { PaperListSection } from "@/components/app/papers/paper-list";
import { PaperPageHeader } from "@/components/app/papers/paper-page-header";
import { FocusRefresh } from "@/components/app/todo/focus-refresh";
import { documentListCatalogueOptions } from "@/lib/document-expiry";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadPaperList, type PaperListData } from "@/lib/app/papers";
import { paperLabels, type PaperLabels } from "@/lib/app/papers-labels";
import { parsePaperListQuery, type PaperListQuery } from "@/lib/app/papers-query";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Translator } from "@/lib/app/types";

/** Reads the session, the locale and the list per request. */
export const instant = false;

interface PapersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

type CatalogueOptions = ReturnType<typeof documentListCatalogueOptions>;
type AppModule = Awaited<ReturnType<typeof loadAppModules>>[number];

function hasSearchValues(params: Record<string, string | string[] | undefined>): boolean {
  return Object.values(params).some((value) => {
    if (Array.isArray(value)) {
      return value.some((entry) => typeof entry === "string" && entry.trim() !== "");
    }
    return typeof value === "string" && value.trim() !== "";
  });
}

function nullable(value: string | null): string | undefined {
  return value ?? undefined;
}

function preservedFilters(query: PaperListQuery): URLSearchParams {
  const next = new URLSearchParams();
  if (query.q) next.set("q", query.q);
  if (query.state) next.set("state", query.state);
  if (query.expiry_status) next.set("expiry_status", query.expiry_status);
  if (query.sort === "category") next.set("sort", "category");
  if (query.include_archived) next.set("include_archived", "1");
  return next;
}

function paperViewHref(query: PaperListQuery, target: PaperViewMode): string {
  const next = preservedFilters(query);
  next.set("view", target);
  return `/app/papers?${next.toString()}`;
}

function paperFolderHref(
  query: PaperListQuery,
  folder: { group_key?: string; category_key?: string },
): string {
  const next = preservedFilters(query);
  next.set("view", "folders");
  if (folder.group_key) next.set("group_key", folder.group_key);
  if (folder.category_key) next.set("category_key", folder.category_key);
  return `/app/papers?${next.toString()}`;
}

function commonFilterValues(query: PaperListQuery): DocumentListFiltersValue {
  return {
    ...(query.q ? { q: query.q } : {}),
    ...(query.state ? { state: query.state } : {}),
    ...(query.expiry_status ? { expiry_status: query.expiry_status } : {}),
    sort: query.sort,
    include_archived: query.include_archived,
  };
}

function allFilterValues(query: PaperListQuery): DocumentListFiltersValue {
  return {
    ...commonFilterValues(query),
    ...(query.category_key ? { category_key: query.category_key } : {}),
    ...(query.group_key ? { group_key: query.group_key } : {}),
  };
}

function folderFilterValues(
  query: PaperListQuery,
  folderGroupKey: string | null,
  folderCategoryKey: string | null,
): DocumentListFiltersValue {
  return {
    ...commonFilterValues(query),
    ...(folderCategoryKey ? { category_key: folderCategoryKey } : {}),
    ...(folderGroupKey ? { group_key: folderGroupKey } : {}),
  };
}

function folderBreadcrumbs(
  labels: PaperLabels,
  query: PaperListQuery,
  group: PaperFolderGroup | undefined,
  category: PaperFolderGroup["categories"][number] | undefined,
): PaperFolderBreadcrumbItem[] {
  const items: PaperFolderBreadcrumbItem[] = [];
  if (group) items.push({ label: labels.viewByCategory, href: paperFolderHref(query, {}) });
  else items.push({ label: labels.viewByCategory });
  if (group) {
    if (category) {
      items.push({
        label: group.label,
        href: paperFolderHref(query, { group_key: group.key }),
      });
    } else {
      items.push({ label: group.label });
    }
  }
  if (category) items.push({ label: category.label });
  return items;
}

function findFolder(
  data: PaperListData,
  groupKey: string | null,
  categoryKey: string | null,
): {
  group: PaperFolderGroup | undefined;
  category: PaperFolderGroup["categories"][number] | undefined;
} {
  const group = groupKey ? data.folders.find((entry) => entry.key === groupKey) : undefined;
  const category = categoryKey
    ? group?.categories.find((entry) => entry.key === categoryKey)
    : undefined;
  return { group, category };
}

function PaperFoldersView({
  data,
  labels,
  locale,
  tr,
  query,
  catalogue,
}: {
  data: PaperListData;
  labels: PaperLabels;
  locale: string;
  tr: Translator;
  query: PaperListQuery;
  catalogue: CatalogueOptions;
}) {
  if (data.filterError) {
    return (
      <PaperListSection
        data={data}
        locale={locale}
        labels={labels}
        tr={tr}
        emptyMessage={labels.noDocumentsInCategory}
      />
    );
  }
  const { group, category } = findFolder(data, data.folderGroupKey, data.folderCategoryKey);
  const breadcrumbs = folderBreadcrumbs(labels, query, group, category);
  const level = category ? "category" : group ? "group" : "root";
  return (
    <>
      <DocumentListFilters
        action="/app/papers"
        labels={labels}
        groups={catalogue.groups}
        categories={catalogue.categories}
        view="folders"
        showCatalogue={false}
        value={folderFilterValues(query, data.folderGroupKey, data.folderCategoryKey)}
      />
      <section data-paper-folders="true" data-folder-level={level} className="app-doc-card">
        <PaperFolderBreadcrumbs label={labels.breadcrumb} items={breadcrumbs} />
        {category ? (
          <>
            <h2 className="app-doc-section-title">{category.label}</h2>
            <PaperListSection
              data={data}
              locale={locale}
              labels={labels}
              tr={tr}
              emptyMessage={labels.noDocumentsInCategory}
            />
          </>
        ) : group ? (
          <PaperFolderList
            kind="categories"
            heading={group.label}
            items={group.categories}
            hrefFor={(key) => paperFolderHref(query, { group_key: group.key, category_key: key })}
            countTemplate={labels.documentsCount}
          />
        ) : (
          <PaperFolderList
            kind="groups"
            heading={labels.viewByCategory}
            items={data.folders}
            hrefFor={(key) => paperFolderHref(query, { group_key: key })}
            countTemplate={labels.documentsCount}
          />
        )}
      </section>
    </>
  );
}

function PaperAllView({
  data,
  labels,
  locale,
  tr,
  query,
  catalogue,
}: {
  data: PaperListData;
  labels: PaperLabels;
  locale: string;
  tr: Translator;
  query: PaperListQuery;
  catalogue: CatalogueOptions;
}) {
  return (
    <>
      <DueSoonBlock items={data.dueSoon} locale={locale} />
      <DocumentListFilters
        action="/app/papers"
        labels={labels}
        groups={catalogue.groups}
        categories={catalogue.categories}
        view="all"
        value={allFilterValues(query)}
      />
      <PaperListSection data={data} locale={locale} labels={labels} tr={tr} />
    </>
  );
}

/**
 * Papers in the PWA: either the "All" list (visible documents filtered by
 * category, group, state and expiry band, ordered by expiry or by category,
 * with the due-soon block and each expiry band) or the "By category" folder
 * browser over the closed 10 × 38 catalogue with visible counts. Only
 * metadata is shown: there are no files here. The chosen view lives in
 * `localStorage` and never reaches the server.
 */
export default async function PapersPage({ searchParams }: PapersPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [params, locale, icon, modules] = await Promise.all([
    searchParams,
    requestLocale(),
    loadModuleIcon("papers"),
    loadAppModules(),
  ]);
  const query = parsePaperListQuery(params);
  const data = await loadPaperList(user, locale, query);
  if (!data) notFound();
  const tr = pwaTranslator(locale);
  const labels = paperLabels(tr, data.available);
  const papersModule: AppModule | undefined = appModuleFor(modules, "papers");
  const title = papersModule?.name ?? labels.papers;
  const catalogue = documentListCatalogueOptions(locale);
  const view: PaperViewMode = query.view ?? "all";

  return (
    <div className="app-page app-papers">
      <FocusRefresh />
      <PaperPageHeader
        backHref="/app/modules"
        backLabel={labels.back}
        title={title}
        icon={icon}
        module={papersModule}
      />

      <p data-files-notice="true" className="app-member-note">
        {labels.filesNotice}
      </p>

      <Link className="app-btn app-btn--primary" href="/app/papers/new">
        {labels.newDocument}
      </Link>

      <PaperViewTabs
        view={view}
        allHref={paperViewHref(query, "all")}
        foldersHref={paperViewHref(query, "folders")}
        labels={{
          all: labels.viewAll,
          byCategory: labels.viewByCategory,
          view: labels.viewLabel,
        }}
      />
      <PaperViewMemory
        view={view}
        groupKey={nullable(data.folderGroupKey)}
        categoryKey={nullable(data.folderCategoryKey)}
        explicit={hasSearchValues(params)}
        groups={catalogue.groups.map((group) => group.value)}
        categories={catalogue.categories.map((category) => ({
          key: category.value,
          groupKey: category.groupKey,
        }))}
      />

      {view === "folders" ? (
        <PaperFoldersView
          data={data}
          labels={labels}
          locale={locale}
          tr={tr}
          query={query}
          catalogue={catalogue}
        />
      ) : (
        <PaperAllView
          data={data}
          labels={labels}
          locale={locale}
          tr={tr}
          query={query}
          catalogue={catalogue}
        />
      )}
    </div>
  );
}
