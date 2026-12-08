import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import Link from "next/link";
import { FocusRefresh } from "@/components/app/todo/focus-refresh";
import { BackIcon } from "@/components/app/todo/icons";
import { ShowDoneToggle } from "@/components/app/todo/show-done-toggle";
import { TaskCard, type TaskRow, type TaskTag } from "@/components/app/todo/task-card";
import { EmptyState } from "@/components/app/states";
import { dueTag, plannedTag, powerLabel, repeatLabel } from "@/lib/app/todo-display";
import { loadMyTasks, loadProfileTimezone } from "@/lib/app/todo";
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

function taskTags(
  task: MyTaskView,
  context: { userId: string; locale: Locale; tr: Translator; timezone: string },
): TaskTag[] {
  const { locale, tr, timezone } = context;
  const tags: TaskTag[] = [];
  const power = powerLabel(task);
  if (power !== null) tags.push({ text: power, tone: "accent" });
  const repeat = repeatLabel(task, locale, tr);
  if (repeat !== null) tags.push({ text: repeat });
  // The planned day and the deadline are their own chips, as in the app; this
  // list spans lists, so a deadline's red uses the profile's zone.
  const planned = plannedTag(task, locale, tr);
  if (planned !== null) tags.push(planned);
  const due = dueTag(task, { timezone }, locale, tr);
  if (due !== null) tags.push(due);
  if (task.recurrence === "none" && planned === null && due === null) {
    tags.push({ text: tr("No date") });
  }
  if (task.state === "done") {
    tags.push({ text: tr("Done"), tone: "accent" });
  }
  return tags;
}

function taskRow(
  task: MyTaskView,
  context: { userId: string; locale: Locale; tr: Translator; timezone: string },
): TaskRow {
  const done = task.state === "done";
  return {
    id: task.id,
    href: `/app/todo/${task.id}`,
    groupName: task.groupName,
    title: task.title,
    done,
    tags: taskTags(task, context),
    canComplete: !done && task.assigneeId === context.userId,
    canReopen: done && task.assigneeId === context.userId,
  };
}

/**
 * «My tasks»: the tasks assigned to the caller in every list, pending first and
 * the finished ones only when «Show done» is on. Completing and undoing happen
 * on the card itself; opening it shows the full task.
 */
export default async function MyTasksPage({ searchParams }: MyTasksPageProps) {
  const user = await requireAppSession();
  const [query, locale, tasks, icon, timezone] = await Promise.all([
    searchParams,
    requestLocale(),
    loadMyTasks(user),
    loadModuleIcon("todo"),
    loadProfileTimezone(user.id),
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

      <ShowDoneToggle checked={showDone} label={tr("Show done")} basePath="/app/todo/my" />

      {tasks.length === 0 ? (
        <EmptyState message={tr("No tasks assigned to you yet.")} />
      ) : visible.length === 0 ? (
        <EmptyState
          message={tr("No pending tasks. Turn on “Show done” to see the finished ones.")}
        />
      ) : (
        <ul role="list" className="app-todo-tasklist">
          {visible.map((task) => (
            <TaskCard
              key={task.id}
              row={taskRow(task, { userId: user.id, locale, tr, timezone })}
              labels={labels}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
