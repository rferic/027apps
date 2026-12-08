import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackIcon } from "@/components/app/todo/icons";
import {
  GroupDanger,
  GroupSettingsForm,
  MemberSearch,
  RemoveMemberForm,
} from "@/components/app/todo/group-settings";
import { taskEmojiLabels } from "@/lib/app/todo-form-labels";
import { loadTodoGroupSettings } from "@/lib/app/todo";
import { loadModuleIcon } from "@/lib/app/icons";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and one list's settings per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface SettingsPageProps {
  params: Promise<{ id: string }>;
}

/**
 * One list's settings (spec §10): the name, the power game and its season, the
 * members —the owner adds and removes, everybody reads—, and the way out: the
 * owner deletes the list, a member leaves it. The domain decides who may do
 * what; this screen only paints the controls that make sense for the caller.
 */
export default async function TodoGroupSettingsPage({ params }: SettingsPageProps) {
  const user = await requireAppSession();
  const [{ id }, locale, icon] = await Promise.all([
    params,
    requestLocale(),
    loadModuleIcon("todo"),
  ]);
  if (!UUID.test(id)) notFound();

  const settings = await loadTodoGroupSettings(user, id);
  if (!settings) notFound();
  const { group, members, isOwner } = settings;
  const tr = pwaTranslator(locale);
  const backHref = `/app/todo/groups/${group.id}`;

  const settingsLabels = {
    name: tr("Name"),
    power: tr("Power"),
    off: tr("Off"),
    season: tr("Season"),
    endless: tr("Endless"),
    weekly: tr("Weekly"),
    monthly: tr("Monthly"),
    yearly: tr("Yearly"),
    save: tr("Save"),
    saved: tr("Changes saved."),
    failed: tr("Could not update the list. Try again."),
    notAllowed: tr("Only the owner changes the list."),
    lastOwner: tr("The owner cannot leave the list."),
  };

  const searchLabels = {
    addMember: tr("Add member"),
    search: tr("Search a name"),
    hint: tr("Type at least two letters of a name."),
    searching: tr("Searching…"),
    ownerOnly: tr("Only the owner of the list can add people."),
    empty: tr("No people found."),
    failed: tr("Could not search people. Try again."),
    add: tr("Add member"),
    addFailed: tr("Could not add the member. Try again."),
  };

  const dangerLabels = {
    delete: tr("Delete list"),
    deleteConfirm: tr("Delete this list and all its tasks?"),
    leave: tr("Leave list"),
    leaveConfirm: tr("Leave this list? Your tasks become free and your requests expire."),
    cancel: tr("Cancel"),
    failed: tr("Could not update the list. Try again."),
    notAllowed: tr("Only the owner changes the list."),
    lastOwner: tr("The owner cannot leave the list."),
  };

  return (
    <div className="app-page app-todo">
      <header className="app-page-head app-todo-head">
        <Link className="app-icon-button" href={backHref} aria-label={tr("Back")}>
          <BackIcon />
        </Link>
        <span className="app-action-tile" aria-hidden="true" style={moduleToneStyle(icon.color)}>
          {icon.svg ? (
            <ModuleGlyph svg={icon.svg} size={18} />
          ) : (
            moduleFallback({ key: "todo", name: "NotNow" })
          )}
        </span>
        <div className="app-page-head-text">
          <h1 className="app-page-title">{tr("List settings")}</h1>
          <p className="app-page-sub">{group.name}</p>
        </div>
      </header>

      {isOwner ? (
        <GroupSettingsForm
          groupId={group.id}
          name={group.name}
          powerEnabled={group.powerEnabled}
          powerPeriod={group.powerPeriod}
          labels={settingsLabels}
          emoji={taskEmojiLabels(tr)}
        />
      ) : null}

      <section className="app-todo-section">
        <h2 className="app-todo-section-title">{tr("Members")}</h2>
        <ul role="list" className="app-todo-memberlist">
          {members.map((member) => (
            <li key={member.userId} className="app-todo-member">
              <span className="app-todo-member-name">
                {member.displayName || member.userId.slice(0, 8)}
              </span>
              {member.role === "owner" ? (
                <span className="app-todo-tag app-todo-tag--accent">{tr("Owner")}</span>
              ) : isOwner ? (
                <RemoveMemberForm
                  groupId={group.id}
                  userId={member.userId}
                  removeLabel={tr("Remove")}
                  failed={tr("Could not remove the member. Try again.")}
                />
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      {isOwner ? <MemberSearch groupId={group.id} labels={searchLabels} /> : null}

      <GroupDanger groupId={group.id} isOwner={isOwner} labels={dangerLabels} />
    </div>
  );
}
