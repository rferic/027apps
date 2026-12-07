import Link from "next/link";
import { notFound } from "next/navigation";
import { CategoryManager } from "@/components/app/owe-no/category-manager";
import { GroupTitleForm } from "@/components/app/owe-no/group-title";
import { OweGroupHeader } from "@/components/app/owe-no/group-header";
import { createCategoryAction, renameGroupAction } from "@/app/app/owe-no/actions";
import { formatMemberCount } from "@/lib/app/format";
import { loadOweGroupSettings } from "@/lib/app/owe-no";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale, the group and its categories per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Chevron() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

interface SettingsPageProps {
  params: Promise<{ id: string }>;
}

/**
 * One group's settings: the editable title with the emoji palette and the
 * group's categories. Only the creator can rename it (the domain refuses
 * anyone else); every active member reads the same values, as in the app.
 */
export default async function OweNoSettingsPage({ params }: SettingsPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, locale] = await Promise.all([params, requestLocale()]);
  if (!UUID.test(id)) notFound();

  const loaded = await loadOweGroupSettings(user.id, id);
  if (!loaded) notFound();

  const tr = pwaTranslator(locale);
  const isCreator = loaded.group.created_by === user.id;

  return (
    <div className="app-page app-owe">
      <OweGroupHeader
        groupId={loaded.group.id}
        name={loaded.group.name}
        sub={`${formatMemberCount(loaded.group.members, tr)} · ${loaded.group.currency}`}
        backHref={`/app/owe-no/${loaded.group.id}`}
        backLabel={tr("Back")}
        settingsLabel={tr("Group settings")}
      />

      <h2 className="app-settings-heading">{tr("Group settings")}</h2>

      <div className="app-settings-card">
        {isCreator ? (
          <GroupTitleForm
            groupId={loaded.group.id}
            initialName={loaded.group.name}
            rename={renameGroupAction}
            labels={{
              name: tr("Group name"),
              save: tr("Save"),
              saved: tr("Saved."),
              failed: tr("Could not save the name. Try again."),
              emoji: {
                insert: tr("Insert emoji"),
                home: tr("Home & cleaning"),
                kitchen: tr("Kitchen & shopping"),
                family: tr("Family & pets"),
                papers: tr("Papers & money"),
                health: tr("Health & sport"),
                travel: tr("Travel & fun"),
              },
            }}
          />
        ) : (
          <div className="app-settings-row">
            <span className="app-settings-name">{tr("Group name")}</span>
            <span className="app-settings-value">{loaded.group.name}</span>
          </div>
        )}
        <div className="app-settings-row">
          <span className="app-settings-name">{tr("Currency")}</span>
          <span className="app-settings-value">{loaded.group.currency}</span>
        </div>
        <div className="app-settings-row">
          <span className="app-settings-name">{tr("Members")}</span>
          <span className="app-settings-value">
            {formatMemberCount(loaded.group.members, tr)}
          </span>
        </div>
      </div>

      {isCreator ? (
        <Link className="app-settings-link" href={`/app/owe-no/${loaded.group.id}/import`}>
          <span className="app-settings-row">
            <span className="app-settings-name">{tr("Import from Splitwise")}</span>
            <span className="app-settings-value">CSV</span>
            <Chevron />
          </span>
        </Link>
      ) : null}

      <CategoryManager
        groupId={loaded.group.id}
        categories={loaded.categories}
        create={createCategoryAction}
        labels={{
          title: tr("Categories"),
          newCategory: tr("New category"),
          create: tr("Create category"),
          name: tr("Name"),
          noCategories: tr("No categories yet."),
          exists: tr("That category already exists."),
          failed: tr("Something went wrong. Try again."),
        }}
      />
    </div>
  );
}
