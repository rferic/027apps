import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import Link from "next/link";
import { BackIcon } from "@/components/app/todo/icons";
import { TaskForm } from "@/components/app/todo/task-form";
import { EmptyState } from "@/components/app/states";
import { loadTodoListsWithMembers } from "@/lib/app/todo";
import { emptyTask, taskEmojiLabels, taskFormLabels } from "@/lib/app/todo-form-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and the caller's lists per request. */
export const instant = false;

interface NewTaskPageProps {
  searchParams: Promise<{ group?: string | string[] }>;
}

/**
 * The new-task form. A task is created inside a list, so the screen first asks
 * where; the people of the chosen list are the holders it may start with, the
 * list decides whether power may be set, and a periodic task can keep the same
 * person at every period. The deadline stored here is the one the Android app
 * shows.
 */
export default async function NewTaskPage({ searchParams }: NewTaskPageProps) {
  const user = await requireAppSession();
  const [query, locale, lists, icon] = await Promise.all([
    searchParams,
    requestLocale(),
    loadTodoListsWithMembers(user),
    loadModuleIcon("todo"),
  ]);
  const tr = pwaTranslator(locale);
  const requested = Array.isArray(query.group) ? query.group[0] : query.group;
  const selected = lists.find((list) => list.id === requested) ?? lists[0];

  return (
    <div className="app-page app-todo">
      <header className="app-page-head app-todo-head">
        <Link className="app-icon-button" href="/app/todo" aria-label={tr("Back")}>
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
          <h1 className="app-page-title">{tr("New task")}</h1>
        </div>
      </header>

      {selected ? (
        <TaskForm
          groups={lists.map((list) => ({
            id: list.id,
            name: list.name,
            powerEnabled: list.powerEnabled,
            members: list.members.map((member) => ({
              id: member.userId,
              displayName: member.displayName,
            })),
          }))}
          groupId={selected.id}
          userId={user.id}
          initial={emptyTask()}
          labels={taskFormLabels(tr)}
          emoji={taskEmojiLabels(tr)}
          cancelHref="/app/todo"
        />
      ) : (
        <>
          <EmptyState
            title={tr("No lists yet.")}
            message={tr("Create the first list to add tasks.")}
          />
          <Link className="app-btn app-btn--primary" href="/app/todo">
            {tr("Back")}
          </Link>
        </>
      )}
    </div>
  );
}
