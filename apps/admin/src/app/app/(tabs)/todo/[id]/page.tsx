import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BackIcon } from "@/components/app/todo/icons";
import { EditTaskButton } from "@/components/app/todo/edit-task-button";
import { TaskDetailActions } from "@/components/app/todo/task-detail-actions";
import { formatCalendarDate } from "@/lib/app/format";
import { assigneeLabel, periodLabel, powerLabel, repeatLabel } from "@/lib/app/todo-display";
import { loadTodoTaskDetail } from "@/lib/app/todo";
import { taskEmojiLabels, taskFormLabels } from "@/lib/app/todo-form-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { Translator } from "@/lib/app/types";
import type { OccurrenceView, TaskView } from "@027apps/todo/domain/tasks.js";

/** Reads the session, the locale and one task per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface TaskPageProps {
  params: Promise<{ id: string }>;
}

function dateWithTime(day: string, time: string | null, locale: Locale): string {
  const date = formatCalendarDate(day, locale);
  return time === null ? date : `${date} · ${time}`;
}

/** What the caller may do with the task, decided once and out of the JSX. */
function permissions(task: TaskView, userId: string) {
  const done = task.state === "done";
  const mine = task.assigneeId === userId;
  return {
    done,
    canClaim: !done && task.assigneeId === null,
    canComplete: !done && mine,
    canRelease: !done && mine,
    canReopen: done && mine,
    canEdit: !done && (task.assigneeId === null || mine),
    canDelete: done ? mine : task.assigneeId === null || mine,
  };
}

function Fact({ term, value }: { term: string; value: string }) {
  return (
    <div className="app-todo-kv">
      <dt>{term}</dt>
      <dd>{value}</dd>
    </div>
  );
}

/** `Daily · Until 31 dic 2026 · 7 dic 2026 → 7 dic 2026` for a periodic task. */
function repeatsLabel(task: TaskView, locale: Locale, tr: Translator): string | null {
  const repeat = repeatLabel(task, locale, tr);
  if (repeat === null || task.periodStart === null || task.periodEnd === null) return repeat;
  const period = periodLabel({ start: task.periodStart, end: task.periodEnd }, locale, tr);
  return `${repeat} · ${period}`;
}

function TaskFacts({
  task,
  groupName,
  locale,
  tr,
}: {
  task: TaskView;
  groupName: string;
  locale: Locale;
  tr: Translator;
}) {
  const power = powerLabel(task);
  const repeats = repeatsLabel(task, locale, tr);
  const oneOff = task.recurrence === "none";
  return (
    <dl className="app-todo-facts">
      <Fact term={tr("List")} value={groupName} />
      {power !== null ? <Fact term={tr("Power")} value={power} /> : null}
      {repeats !== null ? <Fact term={tr("Repeats")} value={repeats} /> : null}
      {oneOff && task.plannedOn !== null ? (
        <Fact term={tr("Planned")} value={dateWithTime(task.plannedOn, task.plannedTime, locale)} />
      ) : null}
      {oneOff && task.dueOn !== null ? (
        <Fact term={tr("Due")} value={dateWithTime(task.dueOn, task.dueTime, locale)} />
      ) : null}
    </dl>
  );
}

function TaskHistory({
  occurrences,
  locale,
  tr,
}: {
  occurrences: readonly OccurrenceView[];
  locale: Locale;
  tr: Translator;
}) {
  if (occurrences.length === 0) return null;
  return (
    <section className="app-todo-section">
      <h3 className="app-todo-section-title">{tr("History")}</h3>
      <ul role="list" className="app-todo-history">
        {occurrences.map((occurrence) => (
          <li key={occurrence.id} className="app-todo-history-row">
            <span className="app-todo-history-period">
              {periodLabel(
                { start: occurrence.periodStart, end: occurrence.periodEnd },
                locale,
                tr,
              )}
            </span>
            <span
              className={
                occurrence.outcome === "done"
                  ? "app-todo-tag app-todo-tag--accent"
                  : "app-todo-tag app-todo-tag--bad"
              }
            >
              {occurrence.outcome === "done" ? doneBy(occurrence, tr) : tr("Not done")}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function doneBy(occurrence: OccurrenceView, tr: Translator): string {
  return occurrence.completedByName.length > 0
    ? tr("Done by {name}", { name: occurrence.completedByName })
    : tr("Done");
}

function taskInitial(task: TaskView) {
  return {
    title: task.title,
    notes: task.notes ?? "",
    power: task.power,
    assigneeId: task.assigneeId,
    keepAssignee: task.keepAssignee,
    recurrence: task.recurrence,
    repeatUntil: task.repeatUntil ?? "",
    plannedOn: task.plannedOn ?? "",
    plannedTime: task.plannedTime ?? "",
    dueOn: task.dueOn ?? "",
    dueTime: task.dueTime ?? "",
  };
}

/**
 * One task: its state, holder, power, repetition and days, its notes, the
 * actions the caller may take (claim, complete, undo) and its history. Editing
 * opens the sheet; every mutation is a server action that refreshes the route.
 */
export default async function TaskPage({ params }: TaskPageProps) {
  const user = await requireAppSession();
  const [{ id }, locale, icon] = await Promise.all([
    params,
    requestLocale(),
    loadModuleIcon("todo"),
  ]);
  if (!UUID.test(id)) notFound();

  const detail = await loadTodoTaskDetail(user, id);
  if (!detail) notFound();

  const tr = pwaTranslator(locale);
  const { task, group, occurrences } = detail;
  const access = permissions(task, user.id);
  const initial = taskInitial(task);
  const backHref = `/app/todo/groups/${group.id}`;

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
          <h1 className="app-page-title">{tr("Task")}</h1>
        </div>
      </header>

      <section className="app-todo-detail">
        <div className="app-todo-detail-head">
          <h2 className="app-todo-detail-title">{task.title}</h2>
          {access.canEdit ? (
            <EditTaskButton
              taskId={task.id}
              editLabel={tr("Edit")}
              initial={initial}
              labels={taskFormLabels(tr)}
              emoji={taskEmojiLabels(tr)}
              powerEnabled={group.powerEnabled}
              userId={user.id}
            />
          ) : null}
        </div>

        <p className="app-todo-detail-meta">
          <span className={`app-todo-chip${access.done ? " app-todo-chip--done" : ""}`}>
            {access.done ? tr("Done") : tr("Pending")}
          </span>
          <span aria-hidden="true">·</span>
          <span className="app-todo-detail-dim">{assigneeLabel(task, user.id, tr)}</span>
        </p>

        <TaskFacts task={task} groupName={group.name} locale={locale} tr={tr} />

        {task.notes !== null ? (
          <section className="app-todo-section">
            <h3 className="app-todo-section-title">{tr("Notes")}</h3>
            <p className="app-todo-notes">{task.notes}</p>
          </section>
        ) : null}

        <TaskDetailActions
          taskId={task.id}
          groupId={group.id}
          backHref={backHref}
          canClaim={access.canClaim}
          canComplete={access.canComplete}
          canReopen={access.canReopen}
          canRelease={access.canRelease}
          canDelete={access.canDelete}
          labels={{
            claim: tr("Claim"),
            complete: tr("Complete"),
            undo: tr("Undo"),
            release: tr("Release"),
            delete: tr("Delete"),
            deleteConfirm: tr("Delete this task?"),
            cancel: tr("Cancel"),
            close: tr("Close"),
            failed: tr("Could not update the task. Try again."),
            conflict: tr("Somebody changed the task first. Open it again."),
            seasonClosed: tr("That season is closed: the completion cannot be undone."),
          }}
        />

        <TaskHistory occurrences={occurrences} locale={locale} tr={tr} />
      </section>
    </div>
  );
}
