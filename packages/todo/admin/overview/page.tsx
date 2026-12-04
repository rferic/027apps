import { t } from "@027apps/i18n/t.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import {
  PANEL_TASKS_PER_PAGE,
  panelOverview,
  panelTasks,
  type PanelTask,
} from "@027apps/todo/domain/panel.js";

/** The actions the panel wrapper injects; the page only renders the forms. */
export interface TaskActions {
  remove: (formData: FormData) => Promise<void>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Translate = (text: string, params?: Record<string, string | number>) => string;

/**
 * The panel's link and button shape: same control as the rest of the panel,
 * and the accent only marks the way forward, never a column of links.
 */
const CONTROL =
  "inline-flex min-h-9 items-center justify-center rounded-control border border-border bg-surface px-2.5 text-xs font-semibold text-foreground hover:bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";
const LINK =
  "font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

function pageOf(value: string | string[] | undefined): number {
  const parsed = Number(Array.isArray(value) ? value[0] : value);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
}

/** `?group=` is hand-editable; only something shaped like an id reaches the query. */
function groupOf(value: string | string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw && UUID.test(raw) ? raw : null;
}

/** A date and its optional local time, as the panel writes them. */
function withTime(day: string, time: string | null): string {
  return time ? `${day} · ${time}` : day;
}

function plannedOf(task: PanelTask, tr: Translate): string {
  if (!task.plannedOn) return "—";
  return tr("Planned {date}", { date: withTime(task.plannedOn, task.plannedTime) });
}

function dueOf(task: PanelTask, tr: Translate): string {
  // A periodic task's deadline is the period it lives in, and its end date
  // (1.9.0) goes next to it: "2026-11-01 – 2026-11-30 · until 2026-12-31".
  if (task.periodStart && task.periodEnd) {
    const period = `${task.periodStart} – ${task.periodEnd}`;
    return task.repeatUntil
      ? `${period} · ${tr("Until {date}", { date: task.repeatUntil })}`
      : period;
  }
  if (task.dueOn) return tr("Due {date}", { date: withTime(task.dueOn, task.dueTime) });
  return "—";
}

function errorOf(code: string, tr: Translate): string {
  switch (code) {
    case "task_done":
      return tr("A completed task cannot be deleted.");
    case "not_found":
      return tr("That task is no longer there.");
    default:
      return tr("That did not work.");
  }
}

/**
 * The list links stay plain anchors: module pages are package code and cannot
 * import the admin shell's pagination component without dragging Next into it.
 * A single page still shows both arrows disabled, like the shared control.
 */
function TaskPagination({
  page,
  pages,
  hrefFor,
  tr,
}: {
  page: number;
  pages: number;
  hrefFor: (target: number) => string;
  tr: Translate;
}) {
  return (
    <nav
      aria-label={tr("Pagination")}
      className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs"
    >
      {page > 1 ? (
        <a href={hrefFor(page - 1)} rel="prev" className={LINK}>
          {tr("Previous")}
        </a>
      ) : (
        <span aria-disabled="true" className="text-muted-foreground">
          {tr("Previous")}
        </span>
      )}
      <span aria-current="page" className="text-muted-foreground">
        {tr("Page {page} of {pages}", { page, pages })}
      </span>
      {page < pages ? (
        <a href={hrefFor(page + 1)} rel="next" className={LINK}>
          {tr("Next")}
        </a>
      ) : (
        <span aria-disabled="true" className="text-muted-foreground">
          {tr("Next")}
        </span>
      )}
    </nav>
  );
}

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-card border border-border bg-surface p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-xl font-bold tabular-nums">{value}</dd>
    </div>
  );
}

/**
 * NotNow in the panel: every group on the instance and its tasks.
 *
 * Reading is open; the one write is deleting a pending task, which the spec
 * grants the instance administrator (`§4`, `§9`). The domain owns the rule and
 * the API keeps its own: the panel does not grow a second permission model.
 */
export default async function TodoOverview({
  context,
  actions,
}: {
  context: ModulePageContext;
  actions: TaskActions;
}) {
  const tr: Translate = (text, params) => t(text, context.messages, params);
  const data = await panelOverview({ db: context.db });
  const groups = data.groups.filter((group) => group.kind === "group");
  const personal = data.groups.filter((group) => group.kind === "personal");
  const groupId = groupOf(context.searchParams.group);
  const page = pageOf(context.searchParams.page);
  const tasks = await panelTasks({ db: context.db }, { ...(groupId ? { groupId } : {}), page });
  const selected = groupId ? groups.find((group) => group.id === groupId) ?? null : null;
  const pages = Math.max(1, Math.ceil(tasks.total / PANEL_TASKS_PER_PAGE));
  const error = typeof context.searchParams.error === "string" ? context.searchParams.error : null;
  const ok = typeof context.searchParams.ok === "string" ? context.searchParams.ok : null;

  const hrefFor = (target: number) => {
    const params = new URLSearchParams();
    if (groupId) params.set("group", groupId);
    if (target > 1) params.set("page", String(target));
    const query = params.toString();
    return query ? `/panel/todo?${query}` : "/panel/todo";
  };

  return (
    <section aria-labelledby="todo-overview" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 id="todo-overview" className="text-base font-bold">
          {tr("NotNow")}
        </h1>
        <p className="text-xs text-muted-foreground">
          {tr("Every group on the instance. Pending tasks can be deleted here; everything else is edited where it lives.")}
        </p>
      </header>

      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={tr("Groups")} value={groups.length} />
        <StatCard label={tr("Pending")} value={data.pending} />
        <StatCard label={tr("Done")} value={data.done} />
        <StatCard label={tr("With power")} value={data.withPower} />
      </dl>

      <section
        aria-labelledby="todo-groups"
        className="flex flex-col gap-2 rounded-card border border-border bg-surface p-4"
      >
        <h2 id="todo-groups" className="text-base font-bold">
          {tr("Groups")}
        </h2>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-3 font-semibold">{tr("Group")}</th>
                <th className="py-2 pr-3 font-semibold">{tr("Owner")}</th>
                <th className="py-2 pr-3 font-semibold">{tr("Members")}</th>
                <th className="py-2 pr-3 font-semibold">{tr("Pending")}</th>
                <th className="py-2 pr-3 font-semibold">{tr("Done")}</th>
                <th className="py-2 pr-3 font-semibold">{tr("Power")}</th>
                <th className="py-2 font-semibold">{tr("Tasks")}</th>
              </tr>
            </thead>
            <tbody>
              {groups.length === 0 && (
                <tr>
                  <td colSpan={7} className="py-6 text-center text-muted-foreground">
                    {tr("No groups yet.")}
                  </td>
                </tr>
              )}
              {groups.map((group) => (
                <tr key={group.id} className="border-b border-border last:border-b-0">
                  <td className="py-2 pr-3 font-semibold">{group.name}</td>
                  <td className="py-2 pr-3">{group.ownerName}</td>
                  <td className="py-2 pr-3 tabular-nums">{group.memberCount}</td>
                  <td className="py-2 pr-3 tabular-nums">{group.pending}</td>
                  <td className="py-2 pr-3 tabular-nums">{group.done}</td>
                  <td className="py-2 pr-3">
                    {group.powerEnabled
                      ? `${tr(group.powerPeriod)} · ${"#" + group.seasonNumber}`
                      : tr("Off")}
                  </td>
                  <td className="py-2">
                    <a href={`/panel/todo?group=${group.id}`} className={CONTROL}>
                      {tr("Tasks")}
                    </a>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-muted-foreground">
          {tr("Personal groups")}: {personal.length} ·{" "}
          {tr("their content stays private and is not opened here.")}
        </p>
      </section>

      <section className="flex flex-col gap-4 rounded-card border border-border bg-surface p-4">
        <header className="flex flex-wrap items-end justify-between gap-2">
          <div className="flex flex-col gap-1">
            <h2 className="text-base font-bold">{tr("Tasks")}</h2>
            <p className="text-xs text-muted-foreground">
              {selected
                ? tr("Only the tasks of the selected group.")
                : tr("Every task of every group, newest first. Personal groups are not opened here.")}
            </p>
          </div>
          {selected && (
            <a href="/panel/todo" className={CONTROL}>
              {tr("All groups")}
            </a>
          )}
        </header>

        {error && (
          <p
            role="alert"
            className="rounded-control border border-destructive/40 bg-surface p-3 text-xs text-destructive"
          >
            {errorOf(error, tr)}
          </p>
        )}
        {ok && (
          <p
            role="status"
            className="rounded-control border border-border bg-surface p-3 text-xs text-muted-foreground"
          >
            {tr("Deleted.")}
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                {!selected && <th className="py-2 pr-3 font-semibold">{tr("Group")}</th>}
                <th className="py-2 pr-3 font-semibold">{tr("Task")}</th>
                <th className="py-2 pr-3 font-semibold">{tr("State")}</th>
                <th className="py-2 pr-3 font-semibold">{tr("Holder")}</th>
                <th className="py-2 pr-3 font-semibold">{tr("Planned")}</th>
                <th className="py-2 pr-3 font-semibold">{tr("Due")}</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {tasks.tasks.length === 0 && (
                <tr>
                  <td colSpan={selected ? 6 : 7} className="py-6 text-center text-muted-foreground">
                    {tr("No tasks yet.")}
                  </td>
                </tr>
              )}
              {tasks.tasks.map((task) => (
                <tr key={task.id} className="border-b border-border last:border-b-0">
                  {!selected && <td className="py-2 pr-3">{task.groupName}</td>}
                  <td className="py-2 pr-3 font-semibold">{task.title}</td>
                  <td className="py-2 pr-3">{tr(task.state === "pending" ? "Pending" : "Done")}</td>
                  <td className="py-2 pr-3">{task.assigneeName || tr("Free")}</td>
                  <td className="py-2 pr-3">{plannedOf(task, tr)}</td>
                  <td className="py-2 pr-3">{dueOf(task, tr)}</td>
                  <td className="py-2">
                    {task.state === "pending" && (
                      <form action={actions.remove}>
                        <input type="hidden" name="task" value={task.id} />
                        {groupId && <input type="hidden" name="group" value={groupId} />}
                        <input type="hidden" name="page" value={String(page)} />
                        <button type="submit" className={CONTROL}>
                          {tr("Delete")}
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <TaskPagination page={page} pages={pages} hrefFor={hrefFor} tr={tr} />
      </section>
    </section>
  );
}
