import type { CSSProperties } from "react";
import Link from "next/link";
import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import { FocusRefresh } from "@/components/app/todo/focus-refresh";
import { BackIcon, ChevronIcon, MailIcon } from "@/components/app/todo/icons";
import { ListCreate } from "@/components/app/todo/list-create";
import { ActionDock, ActionDockActions } from "@/components/ui/action-dock";
import { taskEmojiLabels } from "@/lib/app/todo-form-labels";
import { EmptyState } from "@/components/app/states";
import { formatMemberCount } from "@/lib/app/format";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { loadMyTasks, loadTodoLists, loadTodoRequests } from "@/lib/app/todo";
import { requireAppSession } from "@/lib/app/session";
import type { Translator } from "@/lib/app/types";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and both data sets per request. */
export const instant = false;

/** The ring is the share of the list's tasks already done. */
function donePercent(taskCount: number, doneCount: number): number {
  if (taskCount <= 0) return 0;
  return Math.round((doneCount / taskCount) * 100);
}

function pendingText(count: number, tr: Translator): string {
  return count === 0 ? tr("No pending tasks") : tr("{count} pending", { count });
}

/**
 * NotNow's door: «My tasks» first, then the lists (the API's groups) with their
 * member and pending counts and the share already done. A list is created here;
 * its tasks are opened from «My tasks» or a new task, so this screen never
 * invents the list panel the Android app has.
 */
export default async function TodoListsPage() {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [locale, lists, mine, incoming, icon, modules] = await Promise.all([
    requestLocale(),
    loadTodoLists(user),
    loadMyTasks(user),
    loadTodoRequests(user, "incoming"),
    loadModuleIcon("todo"),
    loadAppModules(),
  ]);
  const tr = pwaTranslator(locale);
  // The instance may rename the module: paint the name `/me/modules` resolved.
  const todoModule = appModuleFor(modules, "todo");
  const title = todoModule?.name ?? "NotNow";
  const pendingMine = mine.filter((task) => task.state === "pending").length;
  const pendingRequests = incoming.filter((request) => request.state === "pending").length;

  return (
    <div className="app-page app-todo">
      <FocusRefresh />
      <header className="app-page-head app-todo-head">
        <Link className="app-icon-button" href="/app/modules" aria-label={tr("Back")}>
          <BackIcon />
        </Link>
        <span className="app-action-tile" aria-hidden="true" style={moduleToneStyle(icon.color)}>
          {icon.svg ? (
            <ModuleGlyph svg={icon.svg} size={18} />
          ) : (
            moduleFallback(todoModule ?? { key: "todo", name: "NotNow" })
          )}
        </span>
        <div className="app-page-head-text app-page-head-text--grow">
          <h1 className="app-page-title">{title}</h1>
        </div>
        <Link
          className="app-icon-button app-icon-button--trailing"
          href="/app/todo/requests"
          aria-label={tr("Requests")}
        >
          <MailIcon />
          {pendingRequests > 0 ? (
            <span className="app-icon-badge">{pendingRequests}</span>
          ) : null}
        </Link>
      </header>

      <Link href="/app/todo/my" className="app-todo-mytasks">
        <span className="app-todo-tile" aria-hidden="true">
          ✓
        </span>
        <span className="app-todo-info">
          <span className="app-todo-name">{tr("My tasks")}</span>
          <span className="app-todo-sub">
            {tr("{count} pending for you", { count: pendingMine })}
          </span>
        </span>
        <ChevronIcon />
      </Link>

      {lists.length === 0 ? (
        <EmptyState title={tr("No lists yet.")} message={tr("Create the first list to add tasks.")} />
      ) : (
        <ul role="list" className="app-todo-lists">
          {lists.map((list) => {
            const percent = donePercent(list.taskCount, list.doneCount);
            return (
              <li key={list.id}>
                <Link className="app-todo-list-row" href={`/app/todo/groups/${list.id}`}>
                  <span className="app-todo-tile" aria-hidden="true">
                    ☰
                  </span>
                  <span className="app-todo-info">
                    <span className="app-todo-name">{list.name}</span>
                    <span className="app-todo-sub">
                      {formatMemberCount(list.memberCount, tr)} · {pendingText(list.pendingCount, tr)}
                    </span>
                  </span>
                  {list.powerEnabled ? (
                    <span className="app-todo-tag app-todo-tag--accent" aria-hidden="true">
                      ⚡
                    </span>
                  ) : null}
                  <span
                    className="app-todo-ring"
                    style={{ "--p": `${percent}%` } as CSSProperties}
                    aria-hidden="true"
                  >
                    <b>{percent}%</b>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <ActionDock>
        <ActionDockActions>
          <ListCreate
            labels={{
              newList: tr("New list"),
              name: tr("Name"),
              power: tr("Power"),
              season: tr("Season"),
              endless: tr("Endless"),
              weekly: tr("Weekly"),
              monthly: tr("Monthly"),
              yearly: tr("Yearly"),
              save: tr("Save"),
              cancel: tr("Cancel"),
              failed: tr("Could not create the list. Try again."),
            }}
            emoji={taskEmojiLabels(tr)}
          />
          {lists.length > 0 ? (
            <Link className="app-btn app-btn--primary" href="/app/todo/new">
              {tr("New task")}
            </Link>
          ) : null}
        </ActionDockActions>
      </ActionDock>
    </div>
  );
}
