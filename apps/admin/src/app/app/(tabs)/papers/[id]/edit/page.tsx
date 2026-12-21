import { notFound } from "next/navigation";
import { PaperForm } from "@/components/app/papers/paper-form";
import { PaperPageHeader } from "@/components/app/papers/paper-page-header";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadPaperEditForm } from "@/lib/app/papers";
import { paperLabels } from "@/lib/app/papers-labels";
import { requireAppSession } from "@/lib/app/session";
import { documentListCatalogueOptions } from "@/lib/document-expiry";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and the edited document per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface EditPaperPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Edit one paper: the same fields as create, the current number never filled
 * in (empty keeps it, the checkbox removes it) and the alerts switch only with
 * an expiry date, a non-archived document and the event port available.
 */
export default async function EditPaperPage({ params }: EditPaperPageProps) {
  const user = await requireAppSession();
  const [{ id }, locale, icon, modules] = await Promise.all([
    params,
    requestLocale(),
    loadModuleIcon("papers"),
    loadAppModules(),
  ]);
  if (!UUID.test(id)) notFound();
  const data = await loadPaperEditForm(user, locale, id);
  if (!data) notFound();
  const tr = pwaTranslator(locale);
  const labels = paperLabels(tr, data.available);
  const papersModule = appModuleFor(modules, "papers");
  const catalogue = documentListCatalogueOptions(locale);
  const { view } = data;

  return (
    <div className="app-page app-papers">
      <PaperPageHeader
        backHref={`/app/papers/${view.id}`}
        backLabel={labels.back}
        title={labels.editDocument}
        icon={icon}
        module={papersModule}
      />

      <PaperForm
        mode="edit"
        documentId={view.id}
        initial={{
          holderId: view.holder_id,
          holderName: view.holder_name,
          categoryKey: view.category_key,
          subject: view.subject ?? "",
          issuer: view.issuer ?? "",
          issuedOn: view.issued_on ?? "",
          expiresOn: view.expires_on ?? "",
          visibility: view.visibility,
          alertsEnabled: view.alerts_enabled,
          hasNumber: view.number_last4 !== null,
          archived: view.archived_at !== null,
        }}
        groups={catalogue.groups}
        categories={catalogue.categories}
        holders={[]}
        eventLinkAvailable={data.available}
        labels={labels}
        cancelHref={`/app/papers/${view.id}`}
      />
    </div>
  );
}
