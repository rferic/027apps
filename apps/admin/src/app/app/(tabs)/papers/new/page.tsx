import { notFound } from "next/navigation";
import { PaperForm } from "@/components/app/papers/paper-form";
import { PaperPageHeader } from "@/components/app/papers/paper-page-header";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadPaperCreateForm } from "@/lib/app/papers";
import { paperLabels } from "@/lib/app/papers-labels";
import { requireAppSession } from "@/lib/app/session";
import { documentListCatalogueOptions } from "@/lib/document-expiry";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and the form options per request. */
export const instant = false;

/**
 * New paper: mandatory holder and category from the seeded catalogue, optional
 * subject, number and dates, and the alerts switch only once an expiry date is
 * entered and the event port is available. No file input exists.
 */
export default async function NewPaperPage() {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [locale, icon, modules] = await Promise.all([
    requestLocale(),
    loadModuleIcon("papers"),
    loadAppModules(),
  ]);
  const data = await loadPaperCreateForm(user, locale);
  if (!data) notFound();
  const tr = pwaTranslator(locale);
  const labels = paperLabels(tr, data.available);
  const papersModule = appModuleFor(modules, "papers");
  const catalogue = documentListCatalogueOptions(locale);

  return (
    <div className="app-page app-papers">
      <PaperPageHeader
        backHref="/app/papers"
        backLabel={labels.back}
        title={labels.newDocument}
        icon={icon}
        module={papersModule}
      />

      <PaperForm
        mode="create"
        initial={{
          holderId: "",
          holderName: null,
          categoryKey: "",
          subject: "",
          issuer: "",
          issuedOn: "",
          expiresOn: "",
          visibility: data.defaultVisibility,
          alertsEnabled: false,
          hasNumber: false,
          archived: false,
        }}
        groups={catalogue.groups}
        categories={catalogue.categories}
        holders={data.holders}
        eventLinkAvailable={data.available}
        labels={labels}
        cancelHref="/app/papers"
      />
    </div>
  );
}
