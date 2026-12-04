import type { Caller } from "./groups";
import { emitTaskMissedPeriod, emitTaskOverdue, emitTaskPlanned } from "./events";
import type { TodoDeps } from "./types";

/**
 * The one warning a task gets (spec 2026-11-27 §5.6, 2026-11-29 §3): the
 * deadline passed with the task still pending, the planned day arrived, or a
 * period closed without it being done.
 *
 * `job_due` (module SQL, every 5 minutes) does the same sweep without a user and
 * hands its notices to the dispatcher; this is the safety net, so a failed cron
 * never loses a notice: it goes out on the next open. Both write the same stamps
 * before the event, and the `update … returning` locks the row, so two people
 * opening the app at once, or a tick landing mid-request, announce it once.
 *
 * The instants come from the group's timezone, which is what makes a deadline at
 * 18:00 mean 18:00 where the group lives, daylight saving included.
 */
async function run<T>(deps: TodoDeps, fn: (db: TodoDeps["db"]) => Promise<T>): Promise<T> {
  return deps.withTransaction ? deps.withTransaction(fn) : fn(deps.db);
}

export async function notifyOverdue(deps: TodoDeps, caller: Caller): Promise<number> {
  // The stamps are the dedupe key: if the process died between a stamp and its
  // event, that notice would be lost forever. Both land in one transaction.
  return run(deps, async (db) => {
    const scoped: TodoDeps = { ...deps, db };
    const now = (deps.now?.() ?? new Date()).toISOString();

  // A deadline without a time ends when its day ends (next local midnight).
  const { rows: overdue } = await db.query(
    `update module_todo.todo_tasks t
        set due_notified_at = now(),
            overdue_notified_on = (now() at time zone g.timezone)::date
       from module_todo.todo_groups g
      where g.id = t.group_id
        and t.recurrence = 'none'
        and t.state = 'pending'
        and t.due_on is not null
        and t.due_notified_at is null
        and t.overdue_notified_on is null
        and (t.due_on + coalesce(t.due_time, time '24:00')) at time zone g.timezone <= $1::timestamptz
        and exists (
          select 1 from module_todo.todo_group_members m
           where m.group_id = g.id and m.user_id = $2
        )
      returning t.id, t.group_id, t.assignee_id, t.title`,
    [now, caller.userId],
  );

  for (const row of overdue) {
    await emitTaskOverdue(scoped, {
      groupId: String(row.group_id),
      taskId: String(row.id),
      title: String(row.title),
      holderId: row.assignee_id === null ? null : String(row.assignee_id),
    });
  }

  // A plan without a time counts from its first minute: the notice says "today
  // is the day". Plan and deadline on the same instant: one notice only, the
  // deadline's, so the plan is stamped without an event (spec §2.3).
  const { rows: planned } = await db.query(
    `update module_todo.todo_tasks t
        set planned_notified_at = now()
       from module_todo.todo_groups g
      where g.id = t.group_id
        and t.recurrence = 'none'
        and t.state = 'pending'
        and t.planned_on is not null
        and t.planned_notified_at is null
        and (t.planned_on + coalesce(t.planned_time, time '00:00')) at time zone g.timezone <= $1::timestamptz
        and exists (
          select 1 from module_todo.todo_group_members m
           where m.group_id = g.id and m.user_id = $2
        )
      returning t.id, t.group_id, t.assignee_id, t.title,
                (t.due_on is not null
                 and (t.due_on + coalesce(t.due_time, time '24:00')) at time zone g.timezone
                   = (t.planned_on + coalesce(t.planned_time, time '00:00')) at time zone g.timezone)
                as same_instant`,
    [now, caller.userId],
  );

  let announced = 0;
  for (const row of planned) {
    if (row.same_instant === true) continue;
    announced += 1;
    await emitTaskPlanned(scoped, {
      groupId: String(row.group_id),
      taskId: String(row.id),
      title: String(row.title),
      holderId: row.assignee_id === null ? null : String(row.assignee_id),
    });
  }

  const { rows: missed } = await db.query(
    `update module_todo.todo_task_occurrences o
        set notified_at = now()
       from module_todo.todo_tasks t
       join module_todo.todo_groups g on g.id = t.group_id
      where t.id = o.task_id
        and o.outcome = 'missed'
        and o.notified_at is null
        and exists (
          select 1 from module_todo.todo_group_members m
           where m.group_id = g.id and m.user_id = $1
        )
      returning o.id, o.group_id, o.task_id, t.title, t.assignee_id,
                to_char(o.period_start, 'YYYY-MM-DD') as period_start,
                to_char(o.period_end, 'YYYY-MM-DD') as period_end`,
    [caller.userId],
  );

  for (const row of missed) {
    await emitTaskMissedPeriod(scoped, {
      groupId: String(row.group_id),
      taskId: String(row.task_id),
      title: String(row.title),
      holderId: row.assignee_id === null ? null : String(row.assignee_id),
      periodStart: String(row.period_start),
      periodEnd: String(row.period_end),
    });
  }

    return overdue.length + announced + missed.length;
  });
}
