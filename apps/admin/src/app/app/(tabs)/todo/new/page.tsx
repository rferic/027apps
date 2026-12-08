import { ModuleGlyph, moduleFallback, moduleToneStyle } from "@/components/app/module-glyph";
import Link from "next/link";
import { BackIcon } from "@/components/app/todo/icons";
import { TaskForm, type TaskFormLabels } from "@/components/app/todo/task-form";
import { EmptyState } from "@/components/app/states";
import { loadTodoLists } from "@/lib/app/todo";
import { loadModuleIcon } from "@/lib/app/icons";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";

/** Reads the session, the locale and the caller's lists per request. */
export const instant = false;

interface NewTaskPageProps {
  searchParams: Promise<{ group?: string | string[] }>;
}

function taskFormLabels(tr: (text: string) => string): TaskFormLabels {
  return {
    title: tr("Title"),
    notes: tr("Notes"),
    list: tr("List"),
    recurrence: tr("Recurrence"),
    oneOff: tr("One-off"),
    daily: tr("Daily"),
    weekly: tr("Weekly"),
    monthly: tr("Monthly"),
    yearly: tr("Yearly"),
    repeatUntil: tr("Repeat until"),
    planned: tr("Planned"),
    due: tr("Due"),
    time: tr("Time"),
    save: tr("Save"),
    cancel: tr("Cancel"),
    failed: tr("Could not save the task. Try again."),
    conflict: tr("Somebody changed the task first. Open it again."),
    seasonClosed: tr("That season is closed: the completion cannot be undone."),
  };
}

/**
 * The new-task form. A task is created inside a list, so the screen first asks
 * where; a periodic task carries its end date and a one-off one its planned and
 * due days. The deadline stored here is the one the Android app shows.
 */
export default async function NewTaskPage({ searchParams }: NewTaskPageProps) {
  const user = await requireAppSession();
  const [query, locale, lists, icon] = await Promise.all([
    searchParams,
    requestLocale(),
    loadTodoLists(user),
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
          groups={lists.map((list) => ({ id: list.id, name: list.name }))}
          groupId={selected.id}
          initial={{
            title: "",
            notes: "",
            recurrence: "none",
            repeatUntil: "",
            plannedOn: "",
            plannedTime: "",
            dueOn: "",
            dueTime: "",
          }}
          labels={taskFormLabels(tr)}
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
