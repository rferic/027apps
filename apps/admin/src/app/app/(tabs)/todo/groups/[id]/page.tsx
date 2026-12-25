import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackIcon, GearIcon, MailIcon } from "@/components/app/todo/icons";
import { LiveRefresh } from "@/components/app/live-refresh";
import {
  GroupTaskClaim,
  GroupTaskDelete,
  GroupTaskState,
  type GroupTaskControlLabels,
} from "@/components/app/todo/group-task-controls";
import { RequestTaskButton } from "@/components/app/todo/requests/request-task-button";
import { ShowDoneToggle } from "@/components/app/todo/show-done-toggle";
import { EmptyState } from "@/components/app/states";
import { assigneeLabel, dueTag, plannedTag, powerLabel, repeatLabel } from "@/lib/app/todo-display";
import type { TodoTagView } from "@/lib/app/todo-display";
import { loadLiveUpdatesEnabled } from "@/lib/app/live-updates";
import { loadTodoGroupDetail, loadTodoRequests } from "@/lib/app/todo";
import { loadModuleIcon } from "@/lib/app/icons";
import { requireAppSession } from "@/lib/app/session";
import type { Translator } from "@/lib/app/types";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { TaskView } from "@027apps/todo/domain/tasks.js";
import { ActionDock, ActionDockActions } from "@/components/ui/action-dock";

/** Reads the session, the locale and one list per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface GroupPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string | string[] }>;
}

function taskTags(
  task: TaskView,
  context: { userId: string; locale: Locale; tr: Translator; timezone: string },
): TodoTagView[] {
  const { userId, locale, tr, timezone } = context;
  const tags: TodoTagView[] = [];
  const power = powerLabel(task);
  if (power !== null) tags.push({ text: power, tone: "accent" });
  const repeat = repeatLabel(task, locale, tr);
  if (repeat !== null) tags.push({ text: repeat });
  // Planned and deadline are two chips, as the app's card paints them; the
  // deadline turns red once its list's day is over.
  const planned = plannedTag(task, locale, tr);
  if (planned !== null) tags.push(planned);
  const due = dueTag(task, { timezone }, locale, tr);
  if (due !== null) tags.push(due);
  if (task.recurrence === "none" && planned === null && due === null) {
    tags.push({ text: tr("No date") });
  }
  // A finished task is history: its old holder is no longer a question.
  if (task.state !== "done") tags.push({ text: assigneeLabel(task, userId, tr) });
  return tags;
}

/**
 * One NotNow list: its tasks, the actions each card owns (take a free task,
 * complete or undo its own, ask for somebody else's, delete with confirmation),
 * the «Show done» switch, and the doors to the list's settings and the requests
 * inbox. A done task the caller can no longer act on still shows its state.
 */
export default async function TodoGroupPage({ params, searchParams }: GroupPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, query, locale, icon, incoming] = await Promise.all([
    params,
    searchParams,
    requestLocale(),
    loadModuleIcon("todo"),
    loadTodoRequests(user, "incoming"),
  ]);
  if (!UUID.test(id)) notFound();

  const detail = await loadTodoGroupDetail(user, id);
  if (!detail) notFound();
  const liveEnabled = await loadLiveUpdatesEnabled();

  const tr = pwaTranslator(locale);
  const { group, tasks } = detail;
  const pending = tasks.filter((task) => task.state === "pending");
  const done = tasks.filter((task) => task.state === "done");
  const showDone = Array.isArray(query.done) ? query.done.includes("1") : query.done === "1";
  const visible = showDone ? [...pending, ...done] : pending;
  const pendingRequests = incoming.filter((request) => request.state === "pending").length;

  const askLabels = {
    ask: tr("Ask for it"),
    asked: tr("Asked"),
    failed: tr("We couldn't update the request."),
    exists: tr("Somebody already asked for it."),
    unavailable: tr("That task cannot be asked for now."),
  };

  const controlLabels: GroupTaskControlLabels = {
    complete: tr("Complete"),
    reopen: tr("Undo"),
    claim: tr("Claim"),
    delete: tr("Delete"),
    deleteConfirm: tr("Delete this task?"),
    cancel: tr("Cancel"),
    failed: tr("Could not update the task. Try again."),
    conflict: tr("Somebody changed the task first. Open it again."),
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
        {group.powerEnabled ? (
          <Link
            className="app-icon-button app-icon-button--trailing app-icon-button--power"
            href={`/app/todo/groups/${group.id}/power`}
            aria-label={tr("Power")}
          >
            ⚡
          </Link>
        ) : null}
        <Link
          className="app-icon-button app-icon-button--trailing"
          href={`/app/todo/groups/${group.id}/settings`}
          aria-label={tr("List settings")}
        >
          <GearIcon />
        </Link>
      </header>

      <ShowDoneToggle
        checked={showDone}
        label={tr("Show done")}
        basePath={`/app/todo/groups/${group.id}`}
      />

      {visible.length === 0 ? (
        <EmptyState message={tr("No pending tasks")} />
      ) : (
        <ul role="list" className="app-todo-tasklist">
          {visible.map((task) => {
            const mine = task.assigneeId === user.id;
            const free = task.assigneeId === null;
            const finished = task.state === "done";
            const canAsk = !finished && !free && !mine;
            const canDelete = finished ? mine : free || mine;
            const tags = taskTags(task, {
              userId: user.id,
              locale,
              tr,
              timezone: group.timezone,
            });
            return (
              <li key={task.id}>
                <div className={`app-todo-task${finished ? " app-todo-task--done" : ""}`}>
                  <GroupTaskState
                    taskId={task.id}
                    done={finished}
                    enabled={mine}
                    labels={controlLabels}
                  />
                  <Link className="app-todo-task-body" href={`/app/todo/${task.id}`}>
                    <span className="app-todo-task-group">{group.name}</span>
                    <span className="app-todo-task-title">{task.title}</span>
                    <span className="app-todo-tags">
                      {tags.map((tag, index) => (
                        <span
                          key={`${tag.text}-${index}`}
                          className={`app-todo-tag${tag.tone ? ` app-todo-tag--${tag.tone}` : ""}`}
                        >
                          {tag.text}
                        </span>
                      ))}
                    </span>
                  </Link>
                  {canAsk ? <RequestTaskButton taskId={task.id} labels={askLabels} /> : null}
                  {!finished && free ? (
                    <GroupTaskClaim taskId={task.id} labels={controlLabels} />
                  ) : null}
                  {canDelete ? (
                    <GroupTaskDelete taskId={task.id} groupId={group.id} labels={controlLabels} />
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ActionDock>
        <ActionDockActions>
          <Link className="app-btn app-btn--primary" href={`/app/todo/new?group=${group.id}`}>
            {tr("New task")}
          </Link>
        </ActionDockActions>
      </ActionDock>
    </div>
  );
}
