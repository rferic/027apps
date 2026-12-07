import Link from "next/link";
import { notFound } from "next/navigation";
import { BackIcon, OweGroupHeader } from "@/components/app/owe-no/group-header";
import { ImportPanel, type ImportLabels } from "@/components/app/owe-no/import/import-panel";
import {
  commitOweImportAction,
  previewOweImportAction,
} from "@/app/app/owe-no/actions";
import { loadOweGroup, loadOweImportMapping } from "@/lib/app/owe-no";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale, the group and its mapping options per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface ImportPageProps {
  params: Promise<{ id: string }>;
}

/**
 * Splitwise import for one group. Only the group's creator may import (the
 * domain re-checks it); everyone else reads why the screen is not offered
 * instead of a form that would fail on confirm.
 */
export default async function OweNoImportPage({ params }: ImportPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, locale] = await Promise.all([params, requestLocale()]);
  if (!UUID.test(id)) notFound();

  const group = await loadOweGroup(user.id, id);
  if (!group) notFound();

  const tr = pwaTranslator(locale);
  const isCreator = group.created_by === user.id;
  const options = isCreator ? await loadOweImportMapping(user.id, group.id) : [];

  const labels: ImportLabels = {
    title: tr("Import from Splitwise"),
    intro: tr("Upload the group's Splitwise CSV. Nothing is written until you confirm."),
    where: tr("In Splitwise: group → settings → Export as CSV."),
    chooseFile: tr("Choose file"),
    limit: tr("CSV format, up to 2 MB."),
    fileError: tr("The file could not be read."),
    notCsv: tr("That file is not a CSV. Export the group from Splitwise."),
    analyzing: tr("Reading the file…"),
    preview: tr("Preview"),
    movements: tr("Expenses"),
    payments: tr("Payments"),
    derived: tr("No cost (derived)"),
    skipped: tr("Empty rows"),
    duplicates: tr("Already imported"),
    errors: tr("Rows with errors"),
    unresolved: tr("Names that are not in the group"),
    line: tr("Line"),
    date: tr("Date"),
    description: tr("Description"),
    payer: tr("Paid by"),
    amount: tr("Amount"),
    duplicate: tr("duplicate"),
    mappingTitle: tr("Who is who"),
    mappingHint: tr("Choose who each name is. Nothing is created until you confirm."),
    createFictitious: tr("Create without an account"),
    inGroup: tr("In the group"),
    accounts: tr("Accounts"),
    allMapped: tr("Every name is mapped."),
    duplicatesNote: tr("Movements imported before are skipped."),
    confirm: tr("Confirm import"),
    importing: tr("Importing…"),
    resultTitle: tr("Import finished"),
    created: tr("Movements created"),
    alreadyThere: tr("Already there"),
    again: tr("Import another file"),
    forbidden: tr("Only the group's creator can import."),
    validationFailed: tr("The file has rows that cannot be read. Check the preview."),
    conflict: tr("The group changed while importing. Try again."),
    tooLarge: tr("The file is larger than 2 MB. Export the group again or split it."),
    tooManyRows: tr("The file has more than 5000 rows. Split it and import each part."),
    emptyFile: tr("The file is empty. Export the group again."),
    failed: tr("Something went wrong. Try again."),
  };

  return (
    <div className="app-page app-owe">
      <OweGroupHeader
        groupId={group.id}
        name={group.name}
        sub={labels.title}
        backHref={`/app/owe-no/${group.id}`}
        backLabel={tr("Back")}
        settingsLabel={tr("Group settings")}
      />

      <h2 className="app-settings-heading">{labels.title}</h2>

      {isCreator ? (
        <ImportPanel
          groupId={group.id}
          locale={locale}
          labels={labels}
          options={options}
          preview={previewOweImportAction}
          commit={commitOweImportAction}
        />
      ) : (
        <section className="app-settings-section">
          <p className="app-member-sub">{labels.forbidden}</p>
          <Link className="app-btn app-btn--ghost" href={`/app/owe-no/${group.id}`}>
            <BackIcon />
            {tr("Back")}
          </Link>
        </section>
      )}
    </div>
  );
}
