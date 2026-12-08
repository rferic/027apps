import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackIcon } from "@/components/app/todo/icons";
import { LiveRefresh } from "@/components/app/live-refresh";
import { RequestTaskButton } from "@/components/app/todo/requests/request-task-button";
import { EmptyState } from "@/components/app/states";
import { assigneeLabel, dueLabel, powerLabel, repeatLabel } from "@/lib/app/todo-display";
import { loadLiveUpdatesEnabled } from "@/lib/app/live-updates";
import { loadTodoGroupDetail } from "@/lib/app/todo";
import { loadModuleIcon } from "@/lib/app/icons";
import { requireAppSession } from "@/lib/app/session";
import type { Translator } from "@/lib/app/types";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { TaskView } from "@027apps/todo/domain/tasks.js";

/** Reads the session, the locale and one list per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface GroupPageProps {
  params: Promise<{ id: string }>;
}

function taskTags(task: TaskView, userId: string, locale: Locale, tr: Translator) {
  const tags: { text: string; accent?: boolean }[] = [];
  const power = powerLabel(task);
  if (power !== null) tags.push({ text: power, accent: true });
  const repeat = repeatLabel(task, locale, tr);
  if (repeat !== null) tags.push({ text: repeat });
  if (task.recurrence === "none") {
    const due = dueLabel(task, locale, tr);
    tags.push({ text: due ?? tr("No date") });
  }
  tags.push({ text: assigneeLabel(task, userId, tr) });
  return tags;
}

/**
 * One NotNow list: its pending tasks and the only action this screen owns —
 * asking the holder for a task. Requesting needs to see what others hold, so
 * this is the door the inbox is fed from; editing, completing and undoing stay
 * on the task itself. The power results of the list hang from the header.
 */
export default async function TodoGroupPage({ params }: GroupPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, locale, icon] = await Promise.all([
    params,
    requestLocale(),
    loadModuleIcon("todo"),
  ]);
  if (!UUID.test(id)) notFound();

  const detail = await loadTodoGroupDetail(user, id);
  if (!detail) notFound();
  const liveEnabled = await loadLiveUpdatesEnabled();

  const tr = pwaTranslator(locale);
  const { group, tasks } = detail;
  const pending = tasks.filter((task) => task.state === "pending");

  const askLabels = {
    ask: tr("Ask for it"),
    asked: tr("Asked"),
    failed: tr("We couldn't update the request."),
    exists: tr("Somebody already asked for it."),
    unavailable: tr("That task cannot be asked for now."),
  };

  return (
    <div className="app-page app-todo">
      <LiveRefresh enabled={liveEnabled} screen="todo" id={group.id} />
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
        <div className="app-page-head-text app-page-head-text--grow">
          <h1 className="app-page-title">{group.name}</h1>
          <p className="app-page-sub">{tr("{count} pending", { count: pending.length })}</p>
        </div>
        {group.powerEnabled ? (
          <Link
            className="app-icon-button app-icon-button--trailing app-icon-button--power"
            href={`/app/todo/groups/${group.id}/power`}
            aria-label={tr("Power")}
          >
            ⚡
          </Link>
        ) : null}
      </header>

      {pending.length === 0 ? (
        <EmptyState message={tr("No pending tasks")} />
      ) : (
        <ul role="list" className="app-todo-tasklist">
          {pending.map((task) => {
            const mine = task.assigneeId === user.id;
            const canAsk = task.assigneeId !== null && !mine;
            const tags = taskTags(task, user.id, locale, tr);
            return (
              <li key={task.id}>
                <div className="app-todo-task">
                  <span className="app-todo-state-form" aria-hidden="true">
                    <span className="app-todo-task-ring" />
                  </span>
                  <Link className="app-todo-task-body" href={`/app/todo/${task.id}`}>
                    <span className="app-todo-task-group">{group.name}</span>
                    <span className="app-todo-task-title">{task.title}</span>
                    <span className="app-todo-tags">
                      {tags.map((tag, index) => (
                        <span
                          key={`${tag.text}-${index}`}
                          className={`app-todo-tag${tag.accent ? " app-todo-tag--accent" : ""}`}
                        >
                          {tag.text}
                        </span>
                      ))}
                    </span>
                  </Link>
                  {canAsk ? <RequestTaskButton taskId={task.id} labels={askLabels} /> : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
