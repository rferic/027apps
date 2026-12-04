import { z } from "zod";

import { requireMember } from "./groups";
import type { Caller } from "./groups";
import { TodoDomainError } from "./errors";
import {
  canCompleteTask,
  canDeleteTask,
  canEditTask,
  canReleaseTask,
  taskTitle,
} from "./permissions";
import {
  canStartPeriod,
  localDate,
  nextPeriod,
  periodEnded,
  periodFor,
  type Recurrence,
} from "./recurrence";
import { emitTaskCompleted, emitTaskCreated, emitTaskReleased } from "./events";
import { award } from "./power";
import type { TodoDeps, TodoTask, TodoTaskState } from "./types";
import { notifyOverdue } from "./overdue";

/**
 * Tasks (spec §5.2–§5.4): create, edit, take, release, complete and delete.
 *
 * The permission functions decide; the SQL only narrows the row it touches, so a
 * lost race (somebody else took the task a millisecond earlier) fails as a
 * conflict instead of overwriting.
 */

// `date` columns come back as text so the view never depends on how the driver
// parses them; timestamps are normalized to ISO in `toTask`. The local times are
// `HH:MM` for the same reason: the client renders them as written.
const TASK_COLUMNS = `t.id, t.group_id, t.title, t.notes, t.power, t.assignee_id,
  t.state, t.recurrence, t.keep_assignee,
  to_char(t.planned_on, 'YYYY-MM-DD') as planned_on,
  to_char(t.planned_time, 'HH24:MI') as planned_time,
  to_char(t.due_on, 'YYYY-MM-DD') as due_on,
  to_char(t.due_time, 'HH24:MI') as due_time,
  to_char(t.period_start, 'YYYY-MM-DD') as period_start,
  to_char(t.period_end, 'YYYY-MM-DD') as period_end,
  to_char(t.repeat_until, 'YYYY-MM-DD') as repeat_until,
  to_char(t.completed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as completed_at,
  t.completed_by,
  to_char(t.created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at`;

/**
 * The four dates of a one-off task after a patch. A time never outlives its
 * day: clearing the day clears the time too (which is what emptying the date in
 * the app sends), and a time for a day that is not there is refused.
 *
 * `planningChanged` / `dueChanged` are what re-arms the notices: only a real
 * change of the pair makes the task announce itself again (spec §2.3).
 */
export interface Planning {
  plannedOn: string | null;
  plannedTime: string | null;
  dueOn: string | null;
  dueTime: string | null;
}

export function nextPlanning(
  current: Planning,
  patch: {
    plannedOn?: string | null;
    plannedTime?: string | null;
    dueOn?: string | null;
    dueTime?: string | null;
  },
): { planning: Planning; planningChanged: boolean; dueChanged: boolean } {
  const pick = (next: string | null | undefined, was: string | null) =>
    next === undefined ? was : next;

  const plannedOn = pick(patch.plannedOn, current.plannedOn);
  let plannedTime = pick(patch.plannedTime, current.plannedTime);
  if (plannedOn === null) {
    if (patch.plannedTime != null) {
      throw new TodoDomainError("validation_failed", "a planned time needs its date");
    }
    plannedTime = null;
  }

  const dueOn = pick(patch.dueOn, current.dueOn);
  let dueTime = pick(patch.dueTime, current.dueTime);
  if (dueOn === null) {
    if (patch.dueTime != null) {
      throw new TodoDomainError("validation_failed", "a due time needs its date");
    }
    dueTime = null;
  }

  requirePair(plannedOn, plannedTime, "planned");
  requirePair(dueOn, dueTime, "due");

  return {
    planning: { plannedOn, plannedTime, dueOn, dueTime },
    planningChanged:
      plannedOn !== current.plannedOn || plannedTime !== current.plannedTime,
    dueChanged: dueOn !== current.dueOn || dueTime !== current.dueTime,
  };
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A date that exists: "2026-02-31" looks right and is a 500 if it reaches SQL. */
function isCalendarDay(day: string): boolean {
  if (!DAY.test(day)) return false;
  const [year, month, date] = day.split("-").map(Number);
  const at = new Date(Date.UTC(year!, month! - 1, date!));
  return (
    at.getUTCFullYear() === year && at.getUTCMonth() === month! - 1 && at.getUTCDate() === date
  );
}

/** Validation the database also applies, made readable at the edge. */
function requirePair(day: string | null, time: string | null, label: string): void {
  if (time !== null && !TIME.test(time)) {
    throw new TodoDomainError("validation_failed", `${label} time must be HH:MM`);
  }
  if (day !== null && !isCalendarDay(day)) {
    throw new TodoDomainError("validation_failed", `${label} date must be a real day (YYYY-MM-DD)`);
  }
  if (time !== null && day === null) {
    throw new TodoDomainError("validation_failed", `a ${label} time needs its date`);
  }
}

/** A lone day (the end date) gets the same calendar check as a pair. */
function requireDay(day: string, label: string): void {
  if (!isCalendarDay(day)) {
    throw new TodoDomainError("validation_failed", `${label} must be a real day (YYYY-MM-DD)`);
  }
}

export interface TaskView extends TodoTask {
  createdAt: string;
  /** The holder's name, so the app shows "Pablo" and not a uuid. */
  assigneeName: string;
}

export interface TaskFilters {
  state?: TodoTaskState | "all";
  mine?: boolean;
  overdue?: boolean;
  planned?: boolean;
  limit?: number;
  cursor?: string;
}

export interface TaskPage {
  tasks: TaskView[];
  nextCursor: string | null;
}

interface TaskRow extends TaskView {
  timezone: string;
  powerEnabled: boolean;
}

function toTask(row: Record<string, unknown>): TaskView {
  const date = (value: unknown) => (value === null || value === undefined ? null : String(value));

  return {
    id: String(row.id),
    groupId: String(row.group_id),
    title: String(row.title),
    notes: row.notes === null || row.notes === undefined ? null : String(row.notes),
    power: row.power === null || row.power === undefined ? null : Number(row.power),
    assigneeId: date(row.assignee_id),
    state: row.state as TodoTaskState,
    recurrence: row.recurrence as TodoTask["recurrence"],
    keepAssignee: row.keep_assignee === true,
    plannedOn: date(row.planned_on),
    plannedTime: date(row.planned_time),
    dueOn: date(row.due_on),
    dueTime: date(row.due_time),
    periodStart: date(row.period_start),
    periodEnd: date(row.period_end),
    repeatUntil: date(row.repeat_until),
    completedAt: date(row.completed_at),
    // The microseconds matter: the cursor compares (created_at, id) exactly.
    createdAt: String(row.created_at),
    assigneeName: row.assignee_name === null || row.assignee_name === undefined ? "" : String(row.assignee_name),
  };
}

async function load(
  deps: TodoDeps,
  userId: string,
  taskId: string,
): Promise<{ task: TaskView; timezone: string; powerEnabled: boolean; seasonNumber: number }> {
  const { rows } = await deps.db.query(
    `select ${TASK_COLUMNS}, g.timezone, g.power_enabled, g.season_number,
            coalesce(a.display_name, '') as assignee_name
       from module_todo.todo_tasks t
       join module_todo.todo_groups g on g.id = t.group_id
       left join public.profiles a on a.id = t.assignee_id
       join module_todo.todo_group_members m
         on m.group_id = t.group_id and m.user_id = $2
      where t.id = $1`,
    [taskId, userId],
  );
  if (!rows[0]) throw new TodoDomainError("not_found", "task not found");
  return {
    task: toTask(rows[0]),
    timezone: String(rows[0].timezone),
    powerEnabled: rows[0].power_enabled === true,
    seasonNumber: Number(rows[0].season_number),
  };
}

function encodeCursor(row: Record<string, unknown>): string {
  const text = (value: unknown) => (value === null || value === undefined ? null : String(value));
  const key = {
    p: text(row.planned_on),
    pt: text(row.planned_time),
    d: text(row.due_on),
    dt: text(row.due_time),
    t: text(row.sort_title) ?? "",
    id: String(row.id),
  };
  return Buffer.from(JSON.stringify(key)).toString("base64url");
}

/**
 * The cursor is the sort key of the last row: planning, deadline, title and id.
 * Encoded as JSON so a title may hold any character; anything that does not
 * validate never reaches SQL.
 */
const CURSOR = z.object({
  p: z.iso.date().nullable(),
  pt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  d: z.iso.date().nullable(),
  dt: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable(),
  t: z.string().min(1).max(240),
  id: z.uuid(),
});

function decodeCursor(cursor: string): z.infer<typeof CURSOR> {
  let raw: unknown;
  try {
    raw = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new TodoDomainError("validation_failed", "invalid cursor");
  }
  const parsed = CURSOR.safeParse(raw);
  if (!parsed.success) throw new TodoDomainError("validation_failed", "invalid cursor");
  return parsed.data;
}

export async function createTask(
  deps: TodoDeps,
  caller: Caller,
  groupId: string,
  input: {
    title: string;
    notes?: string;
    power?: number | null;
    assigneeId?: string | null;
    plannedOn?: string | null;
    plannedTime?: string | null;
    dueOn?: string | null;
    dueTime?: string | null;
    recurrence?: Recurrence | "none";
    repeatUntil?: string | null;
    keepAssignee?: boolean;
  },
): Promise<TaskView> {
  const group = await requireMember(deps, caller.userId, groupId);
  const title = taskTitle(input.title);
  const notes = input.notes?.trim() ?? null;
  if (notes !== null && [...notes].length > 2000) {
    throw new TodoDomainError("validation_failed", "notes are too long");
  }

  const recurrence = input.recurrence ?? "none";
  // A periodic task keeps its period: the four dates belong to one-off tasks.
  const oneOff = recurrence === "none";
  if (!oneOff && (input.plannedOn || input.plannedTime || input.dueOn || input.dueTime)) {
    throw new TodoDomainError("validation_failed", "a periodic task has no dates");
  }
  const plannedOn = oneOff ? (input.plannedOn ?? null) : null;
  const plannedTime = oneOff ? (input.plannedTime ?? null) : null;
  const dueOn = oneOff ? (input.dueOn ?? null) : null;
  const dueTime = oneOff ? (input.dueTime ?? null) : null;
  requirePair(plannedOn, plannedTime, "planned");
  requirePair(dueOn, dueTime, "due");
  const period =
    recurrence === "none"
      ? { start: null, end: null }
      : periodFor(recurrence, localDate(deps.now?.() ?? new Date(), group.timezone));

  // The recurrence's end date only says how long it goes on, so it belongs to
  // a periodic task and can never cut the period it is created in (1.9.0).
  const repeatUntil = input.repeatUntil ?? null;
  if (repeatUntil !== null) {
    if (recurrence === "none") {
      throw new TodoDomainError("validation_failed", "repeat_until needs a periodic task");
    }
    requireDay(repeatUntil, "repeat_until");
    if (period.start !== null && repeatUntil < period.start) {
      throw new TodoDomainError(
        "validation_failed",
        "repeat_until cannot be before the period that is open",
      );
    }
  }

  if (input.assigneeId) {
    const { rows } = await deps.db.query(
      `select 1 from module_todo.todo_group_members where group_id = $1 and user_id = $2`,
      [groupId, input.assigneeId],
    );
    if (!rows[0]) throw new TodoDomainError("validation_failed", "the assignee is not a member");
  }

  // The power belongs to the group: without the game the value is not stored,
  // and a task that does not name one starts at the instance default.
  const power = group.powerEnabled ? (input.power ?? deps.defaultPower ?? null) : null;
  if (power !== null && (power < 1 || power > 5)) {
    throw new TodoDomainError("validation_failed", "power must be 1..5");
  }

  const { rows } = await deps.db.query(
    `insert into module_todo.todo_tasks
       (group_id, title, notes, power, assignee_id, recurrence, keep_assignee,
        planned_on, planned_time, due_on, due_time, period_start, period_end,
        repeat_until, created_by)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
     returning id`,
    [
      groupId,
      title,
      notes,
      power,
      input.assigneeId ?? null,
      recurrence,
      input.keepAssignee ?? false,
      plannedOn,
      plannedTime,
      dueOn,
      dueTime,
      period.start,
      period.end,
      repeatUntil,
      caller.userId,
    ],
  );
  const task = (await load(deps, caller.userId, String(rows[0]!.id))).task;
  await emitTaskCreated(deps, {
    groupId,
    actorId: caller.userId,
    taskId: task.id,
    title: task.title,
    assigneeId: task.assigneeId,
    power: task.power,
  });
  return task;
}

export async function getTask(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
): Promise<TaskView> {
  return (await load(deps, caller.userId, taskId)).task;
}

export interface OccurrenceView {
  id: string;
  periodStart: string;
  periodEnd: string;
  outcome: "done" | "missed";
  completedAt: string | null;
  completedByName: string;
}

/** The task's history (spec §5.3): one row per period, newest first. */
export async function listOccurrences(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
): Promise<OccurrenceView[]> {
  // Membership first: an unknown id and another group's id answer the same.
  await load(deps, caller.userId, taskId);
  const { rows } = await deps.db.query(
    `select o.id, o.outcome,
            to_char(o.period_start, 'YYYY-MM-DD') as period_start,
            to_char(o.period_end, 'YYYY-MM-DD') as period_end,
            to_char(o.completed_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as completed_at,
            coalesce(p.display_name, '') as completed_by_name
       from module_todo.todo_task_occurrences o
       left join public.profiles p on p.id = o.completed_by
      where o.task_id = $1
      order by o.period_start desc
      limit 52`,
    [taskId],
  );
  return rows.map((row) => ({
    id: String(row.id),
    periodStart: String(row.period_start),
    periodEnd: String(row.period_end),
    outcome: row.outcome as OccurrenceView["outcome"],
    completedAt: row.completed_at === null ? null : String(row.completed_at),
    completedByName: String(row.completed_by_name ?? ""),
  }));
}

export async function listTasks(
  deps: TodoDeps,
  caller: Caller,
  groupId: string,
  filters: TaskFilters = {},
): Promise<TaskPage> {
  // Membership first: an unknown or foreign group answers the same as a task.
  await requireMember(deps, caller.userId, groupId);
  // A group opened from a push lands here without listing the groups first.
  await notifyOverdue(deps, caller);
  const limit = Math.min(Math.max(filters.limit ?? 50, 1), 100);
  const params: unknown[] = [groupId];
  const where: string[] = ["t.group_id = $1"];

  if (filters.state && filters.state !== "all") {
    params.push(filters.state);
    where.push(`t.state = $${params.length}`);
  }
  if (filters.mine) {
    params.push(caller.userId);
    where.push(`t.assignee_id = $${params.length}`);
  }
  if (filters.overdue) {
    params.push((deps.now?.() ?? new Date()).toISOString());
    // A due date without a time ends when its day ends in the group's zone.
    where.push(
      `t.state = 'pending' and t.due_on is not null
       and (t.due_on + coalesce(t.due_time, time '24:00')) at time zone g.timezone <= $${params.length}::timestamptz`,
    );
  }
  if (filters.planned) {
    where.push(`t.planned_on is not null`);
  }
  if (filters.cursor) {
    const cursor = decodeCursor(filters.cursor);
    params.push(
      cursor.p,
      cursor.pt,
      cursor.d,
      cursor.dt,
      cursor.t,
      cursor.id,
    );
    // The same tuple the ORDER BY sorts on: nulls last for both dates through
    // a sentinel that no real date or time can reach.
    where.push(
      `(coalesce(t.planned_on, date '9999-12-31'),
        coalesce(t.planned_time, time '24:00'),
        coalesce(t.due_on, date '9999-12-31'),
        coalesce(t.due_time, time '24:00'),
        lower(t.title), t.id)
       > (coalesce($${params.length - 5}::date, date '9999-12-31'),
          coalesce($${params.length - 4}::time, time '24:00'),
          coalesce($${params.length - 3}::date, date '9999-12-31'),
          coalesce($${params.length - 2}::time, time '24:00'),
          $${params.length - 1}::text, $${params.length}::uuid)`,
    );
  }

  params.push(limit + 1);
  const { rows } = await deps.db.query(
    `select ${TASK_COLUMNS}, coalesce(a.display_name, '') as assignee_name,
            lower(t.title) as sort_title
       from module_todo.todo_tasks t
       join module_todo.todo_groups g on g.id = t.group_id
       left join public.profiles a on a.id = t.assignee_id
      where ${where.join(" and ")}
      order by coalesce(t.planned_on, date '9999-12-31'),
               coalesce(t.planned_time, time '24:00'),
               coalesce(t.due_on, date '9999-12-31'),
               coalesce(t.due_time, time '24:00'),
               lower(t.title), t.id
      limit $${params.length}`,
    params,
  );
  const tasks = rows.slice(0, limit).map(toTask);
  return {
    tasks,
    // The cursor is the sort key exactly as SQL computed it: lower-casing in
    // JavaScript could disagree with the database's collation on non-ASCII.
    nextCursor: rows.length > limit ? encodeCursor(rows[limit - 1]!) : null,
  };
}

/** A task of the caller with the group it belongs to, for «My tasks». */
export interface MyTaskView extends TaskView {
  groupName: string;
}

/**
 * The caller's tasks across every group they belong to, pending and done (the
 * app hides the done ones until asked). The order is the group list's: planning,
 * deadline and title, computed in SQL so the collation is the database's.
 */
export async function listMyTasks(
  deps: TodoDeps,
  caller: Caller,
): Promise<MyTaskView[]> {
  // Same safety net as opening a group: a task's notices arrive on read too.
  await notifyOverdue(deps, caller);
  const { rows } = await deps.db.query(
    `select ${TASK_COLUMNS}, coalesce(a.display_name, '') as assignee_name,
            g.name as group_name
       from module_todo.todo_tasks t
       join module_todo.todo_groups g on g.id = t.group_id
       join module_todo.todo_group_members m
         on m.group_id = t.group_id and m.user_id = $1
       left join public.profiles a on a.id = t.assignee_id
      where t.assignee_id = $1
      order by coalesce(t.planned_on, date '9999-12-31'),
               coalesce(t.planned_time, time '24:00'),
               coalesce(t.due_on, date '9999-12-31'),
               coalesce(t.due_time, time '24:00'),
               lower(t.title), t.id`,
    [caller.userId],
  );
  return rows.map((row) => ({ ...toTask(row), groupName: String(row.group_name) }));
}

export async function updateTask(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
  patch: {
    title?: string;
    notes?: string | null;
    power?: number | null;
    plannedOn?: string | null;
    plannedTime?: string | null;
    dueOn?: string | null;
    dueTime?: string | null;
    repeatUntil?: string | null;
  },
): Promise<TaskView> {
  const { task, powerEnabled } = await load(deps, caller.userId, taskId);
  if (!canEditTask(caller.userId, task)) {
    throw new TodoDomainError("forbidden", "only the holder edits a task in progress");
  }
  const title = patch.title === undefined ? task.title : taskTitle(patch.title);
  const notes = patch.notes === undefined ? task.notes : patch.notes?.trim() ?? null;
  // Same edges as a create: the database check is the last line, not the first.
  if (notes !== null && [...notes].length > 2000) {
    throw new TodoDomainError("validation_failed", "notes are too long");
  }
  const power =
    patch.power === undefined || !powerEnabled ? task.power : patch.power === null ? null : patch.power;
  if (power !== null && (power < 1 || power > 5)) {
    throw new TodoDomainError("validation_failed", "power must be 1..5");
  }
  const dates = task.recurrence === "none";
  const touchesDates =
    patch.plannedOn !== undefined ||
    patch.plannedTime !== undefined ||
    patch.dueOn !== undefined ||
    patch.dueTime !== undefined;
  // An explicit null is how a client clears a date; four nulls on a periodic
  // task are therefore "nothing to change", not an attempt to give it dates.
  const clearsAllDates = [patch.plannedOn, patch.plannedTime, patch.dueOn, patch.dueTime].every(
    (value) => value === undefined || value === null,
  );
  if (!dates && touchesDates && !clearsAllDates) {
    throw new TodoDomainError("validation_failed", "a periodic task has no dates");
  }
  const { planning, planningChanged, dueChanged } = dates
    ? nextPlanning(
        {
          plannedOn: task.plannedOn,
          plannedTime: task.plannedTime,
          dueOn: task.dueOn,
          dueTime: task.dueTime,
        },
        patch,
      )
    : {
        planning: { plannedOn: null, plannedTime: null, dueOn: null, dueTime: null },
        planningChanged: false,
        dueChanged: false,
      };

  // The end date follows the same rule as a create: periodic only, a real day,
  // and never before the period that is open right now (1.9.0).
  const repeatUntil = patch.repeatUntil === undefined ? task.repeatUntil : patch.repeatUntil;
  if (repeatUntil !== null) {
    if (task.recurrence === "none") {
      throw new TodoDomainError("validation_failed", "repeat_until needs a periodic task");
    }
    requireDay(repeatUntil, "repeat_until");
    if (task.periodStart !== null && repeatUntil < task.periodStart) {
      throw new TodoDomainError(
        "validation_failed",
        "repeat_until cannot be before the period that is open",
      );
    }
  }

  // A changed pair re-arms its notice; an unchanged one keeps the stamp, so
  // editing the title of an announced task never announces it twice.
  const { rows } = await deps.db.query(
    `update module_todo.todo_tasks
        set title = $2, notes = $3, power = $4,
            planned_on = $5, planned_time = $6, due_on = $7, due_time = $8,
            repeat_until = $11,
            planned_notified_at = case when $9 then null else planned_notified_at end,
            due_notified_at = case when $10 then null else due_notified_at end,
            overdue_notified_on = case when $10 then null else overdue_notified_on end,
            updated_at = now()
      where id = $1
      returning id`,
    [
      taskId,
      title,
      notes,
      power,
      planning.plannedOn,
      planning.plannedTime,
      planning.dueOn,
      planning.dueTime,
      planningChanged,
      dueChanged,
      repeatUntil,
    ],
  );
  return (await load(deps, caller.userId, String(rows[0]!.id))).task;
}

export async function deleteTask(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
): Promise<void> {
  const { task } = await load(deps, caller.userId, taskId);
  // A done task is history worth keeping, but its holder may still remove it
  // (a mistake, a test). The power it earned stays where it was awarded.
  if (task.state === "done") {
    if (task.assigneeId !== caller.userId) {
      throw new TodoDomainError("forbidden", "only the holder deletes a completed task");
    }
  } else if (!canDeleteTask(caller.userId, task)) {
    throw new TodoDomainError("forbidden", "only the holder deletes a task in progress");
  }
  await deps.db.query("delete from module_todo.todo_tasks where id = $1", [taskId]);
}

/** Taking a free task: the update itself is the race guard. */
export async function claimTask(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
): Promise<TaskView> {
  await load(deps, caller.userId, taskId);
  const { rows } = await deps.db.query(
    `update module_todo.todo_tasks
        set assignee_id = $2, updated_at = now()
      where id = $1 and state = 'pending' and assignee_id is null
      returning id`,
    [taskId, caller.userId],
  );
  if (!rows[0]) throw new TodoDomainError("already_assigned", "somebody took it first");
  return (await load(deps, caller.userId, taskId)).task;
}

export async function releaseTask(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
): Promise<TaskView> {
  const { task } = await load(deps, caller.userId, taskId);
  if (!canReleaseTask(caller.userId, task)) {
    throw new TodoDomainError("not_assignee", "only the holder releases a task");
  }
  const { rows } = await deps.db.query(
    `update module_todo.todo_tasks
        set assignee_id = null, updated_at = now()
      where id = $1 and state = 'pending' and assignee_id = $2
      returning ${TASK_COLUMNS.replaceAll("t.", "")}`,
    [taskId, caller.userId],
  );
  if (!rows[0]) throw new TodoDomainError("task_done", "the task is already done");
  const released = toTask(rows[0]);
  await emitTaskReleased(deps, {
    groupId: released.groupId,
    actorId: caller.userId,
    taskId: released.id,
    title: released.title,
  });
  return (await load(deps, caller.userId, taskId)).task;
}

/**
 * Completing writes the occurrence of the period, which is what the history and
 * the results page count. A one-off task gets a single occurrence on the day it
 * was created, so re-completing it after an undo never adds a second row.
 */
export async function completeTask(
  deps: TodoDeps,
  caller: Caller,
  taskId: string,
): Promise<TaskView> {
  const { task, timezone, powerEnabled, seasonNumber } = await load(deps, caller.userId, taskId);
  if (!canCompleteTask(caller.userId, task)) {
    throw new TodoDomainError(
      task.state === "done" ? "task_done" : "forbidden",
      "only the holder completes a pending task",
    );
  }
  const now = deps.now?.() ?? new Date();
  const period =
    task.recurrence === "none"
      ? { start: localDate(new Date(task.createdAt), timezone), end: localDate(new Date(task.createdAt), timezone) }
      : { start: task.periodStart!, end: task.periodEnd! };

  // The award marker and the completion are the same write: undo reads it to
  // know which season to refund (null when the group was not playing).
  const awardedSeason = powerEnabled ? seasonNumber : null;
  const { rows } = await deps.db.query(
    `update module_todo.todo_tasks
        set state = 'done', completed_at = $2, completed_by = $3,
            awarded_season = $5, updated_at = now()
      where id = $1 and state = 'pending' and assignee_id = $4
      returning ${TASK_COLUMNS.replaceAll("t.", "")}`,
    [taskId, now.toISOString(), caller.userId, caller.userId, awardedSeason],
  );
  if (!rows[0]) throw new TodoDomainError("task_done", "the task is already done");

  await deps.db.query(
    `insert into module_todo.todo_task_occurrences
       (group_id, task_id, period_start, period_end, outcome, completed_at, completed_by)
     values ($1, $2, $3, $4, 'done', $5, $6)
     on conflict (task_id, period_start) do update
       set outcome = 'done', completed_at = excluded.completed_at,
           completed_by = excluded.completed_by`,
    [task.groupId, taskId, period.start, period.end, now.toISOString(), caller.userId],
  );
  if (powerEnabled) {
    await award(deps, task.groupId, caller.userId, seasonNumber, task.power);
  }
  const completed = toTask(rows[0]);
  await emitTaskCompleted(deps, {
    groupId: completed.groupId,
    actorId: caller.userId,
    taskId: completed.id,
    title: completed.title,
    power: completed.power,
  });
  return (await load(deps, caller.userId, taskId)).task;
}

/**
 * Closes the period of a periodic task: the untouched one is recorded as missed,
 * the task returns to pending and, unless it keeps its holder, back to the group.
 * Idempotent: a task whose period has not ended is left alone.
 */
export async function advancePeriod(
  deps: TodoDeps,
  taskId: string,
): Promise<{ advanced: boolean; task: TaskView | null }> {
  const { rows } = await deps.db.query(
    `select ${TASK_COLUMNS}, g.timezone
       from module_todo.todo_tasks t
       join module_todo.todo_groups g on g.id = t.group_id
      where t.id = $1`,
    [taskId],
  );
  if (!rows[0]) throw new TodoDomainError("not_found", "task not found");
  const task = toTask(rows[0]);
  const timezone = String(rows[0].timezone);
  if (task.recurrence === "none" || !task.periodStart || !task.periodEnd) {
    return { advanced: false, task };
  }
  const now = deps.now?.() ?? new Date();
  if (!periodEnded({ start: task.periodStart, end: task.periodEnd }, now, timezone)) {
    return { advanced: false, task };
  }
  if (task.state === "pending") {
    await deps.db.query(
      `insert into module_todo.todo_task_occurrences
         (group_id, task_id, period_start, period_end, outcome)
       values ($1, $2, $3, $4, 'missed')
       on conflict (task_id, period_start) do update set outcome = 'missed'`,
      [task.groupId, taskId, task.periodStart, task.periodEnd],
    );
  }
  const next = nextPeriod(task.recurrence, task.periodEnd);
  // 1.9.0: the end date closes the recurrence instead of opening a period.
  // The period that just finished stays in the history (a missed one was
  // recorded above); the task becomes a done one-off so it stops repeating.
  if (!canStartPeriod(next.start, task.repeatUntil)) {
    const pending = task.state === "pending";
    const { rows: finished } = await deps.db.query(
      pending
        ? `update module_todo.todo_tasks
              set state = 'done', completed_at = $2, completed_by = null,
                  awarded_season = null, recurrence = 'none', repeat_until = null,
                  period_start = null, period_end = null, updated_at = now()
            where id = $1
            returning ${TASK_COLUMNS.replaceAll("t.", "")}`
        : `update module_todo.todo_tasks
              set recurrence = 'none', repeat_until = null,
                  period_start = null, period_end = null, updated_at = now()
            where id = $1
            returning ${TASK_COLUMNS.replaceAll("t.", "")}`,
      pending ? [taskId, now.toISOString()] : [taskId],
    );
    return { advanced: true, task: toTask(finished[0]!) };
  }
  const { rows: updated } = await deps.db.query(
    `update module_todo.todo_tasks
        set state = 'pending', completed_at = null, completed_by = null, awarded_season = null,
            period_start = $2, period_end = $3,
            assignee_id = case when keep_assignee then assignee_id else null end,
            updated_at = now()
      where id = $1
      returning ${TASK_COLUMNS.replaceAll("t.", "")}`,
    [taskId, next.start, next.end],
  );
  return { advanced: true, task: toTask(updated[0]!) };
}
