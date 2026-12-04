import { describe, expect, it } from "vitest";
import { query } from "../pg.js";
import { deps, inRollback, installTodo, session, todoDeps } from "./todo-fixture.js";
import { createGroup, addMember } from "@027apps/todo/domain/groups.js";
import { createTask } from "@027apps/todo/domain/tasks.js";
import { runDueModuleJobs } from "@027apps/core/modules/jobs.js";

/**
 * The hourly pass the Core dispatcher calls as the module, without a session.
 * It has to be safe to run twice: the second run finds nothing left to close.
 */
describe("todo hourly job", () => {
  it("expires requests, advances periods and closes the finished season", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const { rows: user } = await query(
        c,
        `insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at,
                                 raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
         values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', $1, crypt('x', gen_salt('bf')),
                 now(), '{}'::jsonb, '{}'::jsonb, now(), now()) returning id`,
        [`job-${Date.now()}@test.local`],
      );
      const userId = String(user[0]!.id);
      await query(
        c,
        `insert into public.profiles (id, display_name, role) values ($1, 'Ana', 'user')`,
        [userId],
      );

      // A monthly group whose season opened two months ago, with points already won.
      const { rows: group } = await query(
        c,
        `insert into module_todo.todo_groups
           (name, kind, owner_id, timezone, power_enabled, power_period, season_number, season_started_on)
         values ('Casa', 'group', $1, 'Europe/Madrid', true, 'monthly', 1,
                 (current_date - interval '2 months')::date)
         returning id`,
        [userId],
      );
      const groupId = String(group[0]!.id);
      await query(
        c,
        `insert into module_todo.todo_group_members (group_id, user_id, role) values ($1, $2, 'owner')`,
        [groupId, userId],
      );
      await query(
        c,
        `insert into module_todo.todo_seasons (group_id, number, period, started_on)
         values ($1, 1, 'monthly', (current_date - interval '2 months')::date)`,
        [groupId],
      );
      await query(
        c,
        `insert into module_todo.todo_power_totals (group_id, user_id, season_number, points, tasks_done)
         values ($1, $2, 1, 7, 3)`,
        [groupId, userId],
      );

      // A weekly task stuck in a past period, and an expired request.
      const { rows: task } = await query(
        c,
        `insert into module_todo.todo_tasks
           (group_id, title, assignee_id, recurrence, keep_assignee, period_start, period_end, created_by)
         values ($1, 'Sacar la basura', $2, 'weekly', false,
                 (current_date - interval '10 days')::date, (current_date - interval '4 days')::date, $2)
         returning id`,
        [groupId, userId],
      );
      const taskId = String(task[0]!.id);
      await query(
        c,
        `insert into module_todo.todo_requests (group_id, task_id, requester_id, expires_at)
         values ($1, $2, $3, now() - interval '2 hours')`,
        [groupId, taskId, userId],
      );

      // The Core dispatcher runs the job with the module schema on the path.
      await c.query("set local search_path = module_todo, public");
      const { rows: first } = await query(c, "select job_hourly() as result");
      const result = first[0]?.result as { expired: number; advanced: number; closed: number };
      expect(result.expired).toBe(1);
      expect(result.advanced).toBeGreaterThanOrEqual(1);
      expect(result.closed).toBeGreaterThanOrEqual(1);

      // The request is closed, the task sits in the current period and the season is archived.
      const { rows: requests } = await query(
        c,
        "select state from module_todo.todo_requests where group_id = $1",
        [groupId],
      );
      expect(requests[0]?.state).toBe("expired");

      const { rows: taskRow } = await query(
        c,
        `select state, assignee_id, period_end >= current_date as current
           from module_todo.todo_tasks where id = $1`,
        [taskId],
      );
      expect(taskRow[0]?.state).toBe("pending");
      expect(taskRow[0]?.assignee_id).toBeNull();
      expect(taskRow[0]?.current).toBe(true);

      const { rows: season } = await query(
        c,
        `select closed_on is not null as closed from module_todo.todo_seasons
          where group_id = $1 and number = 1`,
        [groupId],
      );
      expect(season[0]?.closed).toBe(true);
      const { rows: results } = await query(
        c,
        `select points, tasks_done, position from module_todo.todo_season_results r
           join module_todo.todo_seasons s on s.id = r.season_id
          where s.group_id = $1 and s.number = 1`,
        [groupId],
      );
      expect(results).toEqual([{ points: 7, tasks_done: 3, position: 1 }]);

      const { rows: groupRow } = await query(
        c,
        "select season_number from module_todo.todo_groups where id = $1",
        [groupId],
      );
      expect(Number(groupRow[0]?.season_number)).toBeGreaterThanOrEqual(2);

      // Idempotent: a second run has nothing to close or advance.
      const { rows: second } = await query(c, "select job_hourly() as result");
      const again = second[0]?.result as { expired: number; advanced: number; closed: number };
      expect(again).toEqual({ expired: 0, advanced: 0, closed: 0 });
    });
  });

  it("walks a daily period and finishes it on its end date", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const { rows: user } = await query(
        c,
        `insert into auth.users (id, instance_id, email, encrypted_password, email_confirmed_at,
                                 raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
         values (gen_random_uuid(), '00000000-0000-0000-0000-000000000000', $1, crypt('x', gen_salt('bf')),
                 now(), '{}'::jsonb, '{}'::jsonb, now(), now()) returning id`,
        [`daily-${Date.now()}@test.local`],
      );
      const userId = String(user[0]!.id);
      await query(
        c,
        `insert into public.profiles (id, display_name, role) values ($1, 'Ana', 'user')`,
        [userId],
      );

      // UTC so `current_date` in the fixture is the job's own `today`.
      const { rows: group } = await query(
        c,
        `insert into module_todo.todo_groups (name, kind, owner_id, timezone)
         values ('Casa', 'group', $1, 'UTC') returning id`,
        [userId],
      );
      const groupId = String(group[0]!.id);
      await query(
        c,
        `insert into module_todo.todo_group_members (group_id, user_id, role) values ($1, $2, 'owner')`,
        [groupId, userId],
      );

      // One daily task that must stop at its end date, and one with no end.
      const { rows: ending } = await query(
        c,
        `insert into module_todo.todo_tasks
           (group_id, title, recurrence, period_start, period_end, repeat_until, created_by)
         values ($1, 'Regar', 'daily', current_date - 2, current_date - 1,
                 current_date - 1, $2)
         returning id`,
        [groupId, userId],
      );
      const endingId = String(ending[0]!.id);
      const { rows: running } = await query(
        c,
        `insert into module_todo.todo_tasks
           (group_id, title, recurrence, period_start, period_end, created_by)
         values ($1, 'Sacar la basura', 'daily', current_date - 3, current_date - 2, $2)
         returning id`,
        [groupId, userId],
      );
      const runningId = String(running[0]!.id);

      await c.query("set local search_path = module_todo, public");
      const { rows: first } = await query(c, "select job_hourly() as result");
      const result = first[0]?.result as { advanced: number };
      // Two daily steps for the running one and the closing one for the other.
      expect(result.advanced).toBeGreaterThanOrEqual(3);

      // The ended one is a done one-off: no period left, no completion by anyone.
      const { rows: ended } = await query(
        c,
        `select state, recurrence, period_start, period_end, repeat_until,
                completed_at is not null as completed, completed_by, awarded_season
           from module_todo.todo_tasks where id = $1`,
        [endingId],
      );
      expect(ended[0]).toMatchObject({
        state: "done",
        recurrence: "none",
        period_start: null,
        period_end: null,
        repeat_until: null,
        completed: true,
        completed_by: null,
        awarded_season: null,
      });
      const { rows: endingMisses } = await query(
        c,
        `select to_char(period_start, 'YYYY-MM-DD') as period_start, outcome
           from module_todo.todo_task_occurrences where task_id = $1`,
        [endingId],
      );
      expect(endingMisses).toHaveLength(1);
      expect(endingMisses[0]?.outcome).toBe("missed");

      // The daily one without an end date is now the current day, not the next week.
      const { rows: current } = await query(
        c,
        `select state, period_start = current_date as today,
                period_end = current_date as same_day
           from module_todo.todo_tasks where id = $1`,
        [runningId],
      );
      expect(current[0]).toMatchObject({ state: "pending", today: true, same_day: true });
      const { rows: runningMisses } = await query(
        c,
        `select count(*)::int as misses from module_todo.todo_task_occurrences where task_id = $1`,
        [runningId],
      );
      expect(runningMisses[0]?.misses).toBe(2);

      // A second pass has nothing left to do.
      const { rows: second } = await query(c, "select job_hourly() as result");
      expect((second[0]?.result as { advanced: number }).advanced).toBe(0);
    });
  });
});

/** Yesterday at 09:00 local, always in the past of the machine's clock. */
function yesterday(): string {
  return new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
}

type DueResult = {
  due: number;
  planned: number;
  notices: Array<{ type: string; target: string; subject_id: string | null; resource: unknown }>;
};

describe("todo due job", () => {
  it("stamps what it announced and answers the notices to enqueue", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps2 = todoDeps(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps2, me, { name: "Casa", timezone: "Europe/Madrid" });
      await addMember(deps2, me, group.id, luis.userId!);
      await createTask(deps2, me, group.id, {
        title: "Pagar la luz",
        plannedOn: yesterday(),
        plannedTime: "09:00",
        dueOn: yesterday(),
        dueTime: "18:00",
      });
      await createTask(deps2, me, group.id, {
        title: "Llamar al seguro",
        plannedOn: yesterday(),
        plannedTime: "10:00",
        assigneeId: luis.userId,
      });
      // Neither of these has reached its instant (or is a plan at all).
      await createTask(deps2, me, group.id, { title: "Más tarde", plannedOn: "2999-01-01" });
      await createTask(deps2, me, group.id, { title: "Sin fechas" });

      await c.query("set local search_path = module_todo, public");
      const { rows } = await query(c, "select job_due() as result");
      const result = rows[0]?.result as DueResult;
      expect(result.due).toBe(1);
      expect(result.planned).toBe(2);
      expect(result.notices.map((notice) => notice.type).sort()).toEqual([
        "todo.task_overdue",
        "todo.task_planned",
        "todo.task_planned_assigned",
      ]);
      expect(
        result.notices.find((notice) => notice.type === "todo.task_planned_assigned"),
      ).toMatchObject({ target: "user", subject_id: luis.userId });

      // Idempotent: the stamps are what stops a second announcement.
      const { rows: again } = await query(c, "select job_due() as result");
      expect(again[0]?.result).toMatchObject({ due: 0, planned: 0, notices: [] });

      const { rows: stamps } = await query(
        c,
        `select title, planned_notified_at is not null as planned, due_notified_at is not null as due
           from module_todo.todo_tasks order by title`,
      );
      expect(stamps).toEqual([
        { title: "Llamar al seguro", planned: true, due: false },
        { title: "Más tarde", planned: false, due: false },
        { title: "Pagar la luz", planned: true, due: true },
        { title: "Sin fechas", planned: false, due: false },
      ]);
    });
  });

  it("sends one notice when plan and deadline share the instant", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps2 = todoDeps(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps2, me, { name: "Casa", timezone: "Europe/Madrid" });

      await createTask(deps2, me, group.id, {
        title: "Entregar la llave",
        plannedOn: yesterday(),
        plannedTime: "09:00",
        dueOn: yesterday(),
        dueTime: "09:00",
      });

      await c.query("set local search_path = module_todo, public");
      const { rows } = await query(c, "select job_due() as result");
      const result = rows[0]?.result as DueResult;
      expect(result).toMatchObject({ due: 1, planned: 0 });
      expect(result.notices.map((notice) => notice.type)).toEqual(["todo.task_overdue"]);
    });
  });

  it("hands the notices to the dispatcher, which enqueues them for the outbox", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps2 = todoDeps(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps2, me, { name: "Casa", timezone: "Europe/Madrid" });
      await createTask(deps2, me, group.id, {
        title: "Pagar la luz",
        dueOn: yesterday(),
        dueTime: "18:00",
      });

      // The tick that owns the minute the job is due (the 5-minute window the
      // workflow uses is the endpoint's, not the dispatcher's).
      const result = await runDueModuleJobs(deps(c), new Date("2026-12-03T10:05:10Z"), {
        lookback_minutes: 1,
      });
      expect(result.runs.filter((run) => run.module_key === "todo" && run.job_key === "due")).toEqual([
        {
          module_key: "todo",
          job_key: "due",
          status: "ok",
          duration_ms: expect.any(Number),
        },
      ]);

      const { rows: events } = await query(
        c,
        `select type, target, resource, notify from public.event_outbox
          where module_key = 'todo'
            and (type like 'todo.task_planned%' or type like 'todo.task_overdue%')
          order by created_at`,
      );
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ type: "todo.task_overdue", notify: ["push"] });
      expect(events[0]?.resource).toMatchObject({
        group_id: group.id,
        group_name: "Casa",
        description: "Pagar la luz",
      });
    });
  });
});
