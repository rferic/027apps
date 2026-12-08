import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import Link from "next/link";
import { FocusRefresh } from "@/components/app/todo/focus-refresh";
import { BackIcon } from "@/components/app/todo/icons";
import { ShowDoneToggle } from "@/components/app/todo/show-done-toggle";
import { TaskCard, type TaskRow, type TaskTag } from "@/components/app/todo/task-card";
import { EmptyState } from "@/components/app/states";
import {
  assigneeLabel,
  dueLabel,
  powerLabel,
  repeatLabel,
} from "@/lib/app/todo-display";
import { loadMyTasks } from "@/lib/app/todo";
import { loadModuleIcon } from "@/lib/app/icons";
import { requireAppSession } from "@/lib/app/session";
import type { MyTaskView } from "@027apps/todo/domain/tasks.js";
import type { Translator } from "@/lib/app/types";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";

/** Reads the session, the locale and the caller's tasks per request. */
export const instant = false;

interface MyTasksPageProps {
  searchParams: Promise<{ done?: string | string[] }>;
}

function taskTags(task: MyTaskView, userId: string, locale: Locale, tr: Translator): TaskTag[] {
  const tags: TaskTag[] = [];
  const power = powerLabel(task);
  if (power !== null) tags.push({ text: power, tone: "accent" });
  const repeat = repeatLabel(task, locale, tr);
  if (repeat !== null) tags.push({ text: repeat });
  if (task.recurrence === "none") {
    const due = dueLabel(task, locale, tr);
    tags.push(due === null ? { text: tr("No date") } : { text: due });
  }
  if (task.state === "done") {
    tags.push({ text: tr("Done"), tone: "accent" });
  }
  tags.push({ text: assigneeLabel(task, userId, tr) });
  return tags;
}

function taskRow(task: MyTaskView, userId: string, locale: Locale, tr: Translator): TaskRow {
  const done = task.state === "done";
  return {
    id: task.id,
    href: `/app/todo/${task.id}`,
    groupName: task.groupName,
    title: task.title,
    done,
    tags: taskTags(task, userId, locale, tr),
    canComplete: !done && task.assigneeId === userId,
    canReopen: done && task.assigneeId === userId,
  };
}

/**
 * «My tasks»: the tasks assigned to the caller in every list, pending first and
 * the finished ones only when «Show done» is on. Completing and undoing happen
 * on the card itself; opening it shows the full task.
 */
export default async function MyTasksPage({ searchParams }: MyTasksPageProps) {
  const user = await requireAppSession();
  const [query, locale, tasks, icon] = await Promise.all([
    searchParams,
    requestLocale(),
    loadMyTasks(user),
    loadModuleIcon("todo"),
  ]);
  const tr = pwaTranslator(locale);
  const showDone = Array.isArray(query.done) ? query.done.includes("1") : query.done === "1";
  const pending = tasks.filter((task) => task.state === "pending");
  const done = tasks.filter((task) => task.state === "done");
  const visible = showDone ? [...pending, ...done] : pending;
  const labels = {
    complete: tr("Complete"),
    reopen: tr("Reopen"),
    failed: tr("Could not update the task. Try again."),
  };

  return (
    <div className="app-page app-todo">
      <FocusRefresh />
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
          <h1 className="app-page-title">{tr("My tasks")}</h1>
        </div>
      </header>

      <ShowDoneToggle checked={showDone} label={tr("Show done")} />

      {tasks.length === 0 ? (
        <EmptyState message={tr("No tasks assigned to you yet.")} />
      ) : visible.length === 0 ? (
        <EmptyState
          message={tr("No pending tasks. Turn on “Show done” to see the finished ones.")}
        />
      ) : (
        <ul role="list" className="app-todo-tasklist">
          {visible.map((task) => (
            <TaskCard key={task.id} row={taskRow(task, user.id, locale, tr)} labels={labels} />
          ))}
        </ul>
      )}
    </div>
  );
}
