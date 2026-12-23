import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentDetailFacts } from "@/components/app/papers/document-detail-facts";
import { PaperDetailActions } from "@/components/app/papers/paper-detail-actions";
import {
  PaperDetailAlerts,
  PaperFactsCard,
  RenewalHistoryCard,
} from "@/components/app/papers/paper-detail-sections";
import { PaperPageHeader } from "@/components/app/papers/paper-page-header";
import { canOfferAlertsSwitch, projectExpiry } from "@027apps/papers/expiry.js";
import { documentDisplayTitle } from "@027apps/papers/views.js";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadPaperDetail } from "@/lib/app/papers";
import { paperLabels } from "@/lib/app/papers-labels";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and one document per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PaperDetailPageProps {
  params: Promise<{ id: string }>;
}

/**
 * One paper: category, group and subject, expiry band and due-soon line, the
 * masked number with an on-demand reveal, renewal history and state, archive
 * and delete, and the alerts switch only when it has an expiry date and the
 * event port is available. Metadata only: files live in the Android app.
 */
export default async function PaperDetailPage({ params }: PaperDetailPageProps) {
  const user = await requireAppSession();
  const [{ id }, locale, icon, modules] = await Promise.all([
    params,
    requestLocale(),
    loadModuleIcon("papers"),
    loadAppModules(),
  ]);
  if (!UUID.test(id)) notFound();
  const data = await loadPaperDetail(user, locale, id);
  if (!data) notFound();

  const tr = pwaTranslator(locale);
  const { view, link, cycles } = data;
  const expiry = projectExpiry(view.expires_on, data.today);
  const archived = view.archived_at !== null;
  const papersModule = appModuleFor(modules, "papers");
  const alertsAvailable = link !== null;
  const labels = paperLabels(tr, alertsAvailable);
  const displayTitle = documentDisplayTitle(view, view.category_label);
  const showAlerts = canOfferAlertsSwitch(
    { expires_on: view.expires_on, archived_at: view.archived_at },
    alertsAvailable,
  );

  return (
    <div className="app-page app-papers">
      <PaperPageHeader
        backHref="/app/papers"
        backLabel={labels.back}
        title={displayTitle}
        subtitle={view.group_label}
        icon={icon}
        module={papersModule}
      />

      <div className="app-doc-head-actions">
        <Link className="app-btn app-btn--ghost" href={`/app/papers/${view.id}/edit`}>
          {labels.edit}
        </Link>
        {archived ? <span className="app-doc-chip">{labels.archived}</span> : null}
      </div>
      <p data-files-notice="true" className="app-member-note">
        {labels.filesNotice}
      </p>

      <DocumentDetailFacts
        categoryLabel={view.category_label}
        categoryColor={view.category_color}
        categoryIcon={view.category_icon}
        groupLabel={view.group_label}
        groupColor={view.group_color}
        groupIcon={view.group_icon}
        title={view.title}
        subject={view.subject}
        issuer={view.issuer}
        expiry={expiry}
        locale={locale}
        eventLinkAvailable={alertsAvailable}
        archived={archived}
        alertsSummary={
          showAlerts ? (
            <PaperDetailAlerts
              view={view}
              link={link}
              archived={archived}
              labels={labels}
              tr={tr}
            />
          ) : null
        }
      />

      <PaperFactsCard view={view} locale={locale} labels={labels} tr={tr} />
      <RenewalHistoryCard cycles={cycles} locale={locale} labels={labels} />

      <PaperDetailActions
        documentId={view.id}
        state={view.state}
        expiresOn={view.expires_on}
        numberLast4={view.number_last4}
        archived={archived}
        labels={labels}
      />
    </div>
  );
}
