import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentListFilters } from "@/components/app/papers/document-list-filters";
import { DueSoonBlock } from "@/components/app/papers/due-soon-block";
import { PaperListSection } from "@/components/app/papers/paper-list";
import { PaperPageHeader } from "@/components/app/papers/paper-page-header";
import { FocusRefresh } from "@/components/app/todo/focus-refresh";
import { documentListCatalogueOptions } from "@/lib/document-expiry";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadPaperList } from "@/lib/app/papers";
import { paperLabels } from "@/lib/app/papers-labels";
import { parsePaperListQuery } from "@/lib/app/papers-query";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and the list per request. */
export const instant = false;

interface PapersPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Papers in the PWA: the visible documents filtered by category, group, state
 * and expiry band, ordered by expiry or by category, with the due-soon block
 * and each expiry band. Only metadata is shown: there are no files here.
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
  const papersModule = appModuleFor(modules, "papers");
  const title = papersModule?.name ?? labels.papers;
  const catalogue = documentListCatalogueOptions(locale);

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

      <DueSoonBlock items={data.dueSoon} locale={locale} />

      <DocumentListFilters
        action="/app/papers"
        labels={labels}
        groups={catalogue.groups}
        categories={catalogue.categories}
        value={{
          ...(query.q ? { q: query.q } : {}),
          ...(query.category_key ? { category_key: query.category_key } : {}),
          ...(query.group_key ? { group_key: query.group_key } : {}),
          ...(query.state ? { state: query.state } : {}),
          ...(query.expiry_status ? { expiry_status: query.expiry_status } : {}),
          sort: query.sort,
          include_archived: query.include_archived,
        }}
      />

      <PaperListSection data={data} locale={locale} labels={labels} tr={tr} />
    </div>
  );
}
