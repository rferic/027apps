import type { Caller } from "./groups";
import { TodoDomainError } from "./errors";
import { emitTaskDeleted } from "./events";
import type { TodoDeps, TodoTask, TodoTaskState } from "./types";

/**
 * What the panel shows about NotNow: groups, their members and their state, and
 * every task on the instance. Reading is open to the panel's admin gate; the
 * only write is the one the spec grants (`§4`, `§9`): deleting a pending task,
 * which leaves an outbox event because the Core has no audit service yet.
 */
export interface PanelGroup {
  id: string;
  name: string;
  kind: "group" | "personal";
  ownerName: string;
  memberCount: number;
  pending: number;
  done: number;
  powerEnabled: boolean;
  powerPeriod: "infinite" | "weekly" | "monthly" | "yearly";
  seasonNumber: number;
}

export interface PanelOverview {
  groups: PanelGroup[];
  pending: number;
  done: number;
  withPower: number;
}

export async function panelOverview(deps: TodoDeps): Promise<PanelOverview> {
  const { rows } = await deps.db.query(
    `select g.id, g.name, g.kind, g.power_enabled, g.power_period, g.season_number,
            coalesce(p.display_name, '') as owner_name,
            (select count(*) from module_todo.todo_group_members m
              where m.group_id = g.id) as member_count,
            (select count(*) from module_todo.todo_tasks t
              where t.group_id = g.id and t.state = 'pending') as pending,
            (select count(*) from module_todo.todo_tasks t
              where t.group_id = g.id and t.state = 'done') as done
       from module_todo.todo_groups g
       left join public.profiles p on p.id = g.owner_id
      order by (g.kind = 'personal'), g.created_at`,
  );
  const groups = rows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    kind: row.kind as "group" | "personal",
    ownerName: String(row.owner_name),
    memberCount: Number(row.member_count),
    pending: Number(row.pending),
    done: Number(row.done),
    powerEnabled: row.power_enabled === true,
    powerPeriod: row.power_period as PanelGroup["powerPeriod"],
    seasonNumber: Number(row.season_number),
  }));
  return {
    groups,
    pending: groups.reduce((total, group) => total + group.pending, 0),
    done: groups.reduce((total, group) => total + group.done, 0),
    withPower: groups.filter((group) => group.powerEnabled).length,
  };
}

/** One row of the panel's task list. */
export interface PanelTask {
  id: string;
  groupId: string;
  groupName: string;
  title: string;
  state: TodoTaskState;
  assigneeName: string;
  recurrence: TodoTask["recurrence"];
  plannedOn: string | null;
  plannedTime: string | null;
  dueOn: string | null;
  dueTime: string | null;
  periodStart: string | null;
  periodEnd: string | null;
  repeatUntil: string | null;
}

export interface PanelTaskPage {
  tasks: PanelTask[];
  total: number;
  page: number;
  perPage: number;
}

/** The panel paginates in the server; personal groups are never listed. */
export const PANEL_TASKS_PER_PAGE = 20;

/**
 * Every task of every non-personal group, newest first, or one group's when the
 * page asks for it. Personal groups are left out on purpose: their content stays
 * private, as the overview has always said (spec §9).
 */
export async function panelTasks(
  deps: TodoDeps,
  options: { groupId?: string; page?: number } = {},
): Promise<PanelTaskPage> {
  const page = Math.max(1, Math.floor(options.page ?? 1));
  const params: unknown[] = [];
  const where = ["g.kind = 'group'"];
  if (options.groupId) {
    params.push(options.groupId);
    where.push(`t.group_id = $${params.length}`);
  }
  params.push(PANEL_TASKS_PER_PAGE, (page - 1) * PANEL_TASKS_PER_PAGE);
  const { rows } = await deps.db.query(
    `select t.id, t.group_id, g.name as group_name, t.title, t.state, t.recurrence,
            coalesce(a.display_name, '') as assignee_name,
            to_char(t.planned_on, 'YYYY-MM-DD') as planned_on,
            to_char(t.planned_time, 'HH24:MI') as planned_time,
            to_char(t.due_on, 'YYYY-MM-DD') as due_on,
            to_char(t.due_time, 'HH24:MI') as due_time,
            to_char(t.period_start, 'YYYY-MM-DD') as period_start,
            to_char(t.period_end, 'YYYY-MM-DD') as period_end,
            to_char(t.repeat_until, 'YYYY-MM-DD') as repeat_until,
            count(*) over() as total
       from module_todo.todo_tasks t
       join module_todo.todo_groups g on g.id = t.group_id
       left join public.profiles a on a.id = t.assignee_id
      where ${where.join(" and ")}
      order by t.created_at desc, t.id desc
      limit $${params.length - 1} offset $${params.length}`,
    params,
  );
  return {
    tasks: rows.map((row) => ({
      id: String(row.id),
      groupId: String(row.group_id),
      groupName: String(row.group_name),
      title: String(row.title),
      state: row.state as TodoTaskState,
      assigneeName: String(row.assignee_name),
      recurrence: row.recurrence as TodoTask["recurrence"],
      plannedOn: row.planned_on === null ? null : String(row.planned_on),
      plannedTime: row.planned_time === null ? null : String(row.planned_time),
      dueOn: row.due_on === null ? null : String(row.due_on),
      dueTime: row.due_time === null ? null : String(row.due_time),
      periodStart: row.period_start === null ? null : String(row.period_start),
      periodEnd: row.period_end === null ? null : String(row.period_end),
      repeatUntil: row.repeat_until === null ? null : String(row.repeat_until),
    })),
    total: rows[0] ? Number(rows[0].total) : 0,
    page,
    perPage: PANEL_TASKS_PER_PAGE,
  };
}

/** The signed-in administrator, or a refusal. The panel gate is the first line, not the only one. */
function requireAdmin(caller: Caller): string {
  if (caller.role !== "admin" && caller.role !== "super_admin") {
    throw new TodoDomainError("forbidden", "an admin session is required");
  }
  return caller.userId;
}

/**
 * The admin's delete (spec §4 and §9): a pending task and nothing else. It
 * mirrors the API's state rule exactly — a done task answers `task_done`, which
 * keeps the counter and the season untouched (D14/D15) — and differs only in
 * who may ask: the panel acts as the instance administrator, not as a group
 * member, so the API's free-or-holder decision does not apply here.
 *
 * Audit: the Core has no audit service yet (debt in docs/tasks/sprint-19-todo/state.md),
 * so the delete leaves a `todo.task_deleted` outbox event with the actor. It
 * does not push: an administrator tidying up is not news for the group.
 */
export async function panelDeleteTask(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
): Promise<void> {
  const adminId = requireAdmin(caller);
  const { rows } = await deps.db.query(
    `select t.id, t.group_id, t.title, t.state, g.kind
       from module_todo.todo_tasks t
       join module_todo.todo_groups g on g.id = t.group_id
      where t.id = $1`,
    [taskId],
  );
  const task = rows[0];
  // The panel never shows a personal group's content, so deleting one of its
  // tasks would break the promise, and an id that exists there answers the same
  // `not_found` as an unknown one: the panel learns nothing about it either.
  if (!task || task.kind === "personal") throw new TodoDomainError("not_found", "task not found");
  if (task.state === "done") {
    throw new TodoDomainError("task_done", "a completed task cannot be deleted");
  }
  // The condition repeats the check in the write, so a completion that lands in
  // between is a conflict instead of a deleted done task.
  const { rows: deleted } = await deps.db.query(
    `delete from module_todo.todo_tasks where id = $1 and state = 'pending' returning id`,
    [taskId],
  );
  if (!deleted[0]) {
    throw new TodoDomainError("task_done", "a completed task cannot be deleted");
  }
  await emitTaskDeleted(deps, {
    groupId: String(task.group_id),
    actorId: adminId,
    taskId: String(task.id),
    title: String(task.title),
  });
}
