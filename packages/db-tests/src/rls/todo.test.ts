import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, impersonate, query } from "../pg.js";
import { installTodo, inRollback, rejected } from "../modules/todo-fixture.js";

/**
 * The module's RLS is the second line: the API talks to `module_todo` with
 * `service_role`, so these policies only matter when someone reaches the
 * database as `authenticated`. They must agree with the domain, or they
 * silently allow what it forbids and forbid what it allows.
 *
 * Two groups with identical data, one per user: every row a member may read is
 * their own, and no direct write is ever granted (the API is the only writer).
 */
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;

async function user(c: ClientBase, name: string): Promise<string> {
  const { id } = await createTestUser(c, {
    email: `rls-todo-${name}-${uniq()}@test.local`,
    displayName: `Todo ${name}`,
    role: "user",
  });
  return id;
}

interface Seed {
  groupId: string;
  memberId: string;
  taskId: string;
  occurrenceId: string;
  requestId: string;
  powerTotalId: string;
  seasonId: string;
  seasonResultId: string;
  idempotencyId: string;
}

/** One row per module table, identical in both groups on purpose. */
async function seed(c: ClientBase, ownerId: string, categoryId: string): Promise<Seed> {
  const one = async (sql: string, params: unknown[]): Promise<string> => {
    const { rows } = await query(c, sql, params);
    return String(rows[0]!.id);
  };
  const groupId = await one(
    `insert into module_todo.todo_groups (name, kind, owner_id, power_enabled, power_period)
     values ('Casa', 'group', $1, true, 'monthly') returning id`,
    [ownerId],
  );
  const memberId = await one(
    `insert into module_todo.todo_group_members (group_id, user_id, role)
     values ($1, $2, 'owner') returning id`,
    [groupId, ownerId],
  );
  const taskId = await one(
    `insert into module_todo.todo_tasks
       (group_id, title, category_id, power, assignee_id, due_on, created_by)
     values ($1, 'Comprar pan', $2, 3, $3, '2026-11-27', $3) returning id`,
    [groupId, categoryId, ownerId],
  );
  const occurrenceId = await one(
    `insert into module_todo.todo_task_occurrences
       (group_id, task_id, period_start, period_end, outcome)
     values ($1, $2, '2026-10-01', '2026-10-31', 'missed') returning id`,
    [groupId, taskId],
  );
  const requestId = await one(
    `insert into module_todo.todo_requests
       (group_id, task_id, requester_id, state, expires_at)
     values ($1, $2, $3, 'pending', now() + interval '1 hour') returning id`,
    [groupId, taskId, ownerId],
  );
  const powerTotalId = await one(
    `insert into module_todo.todo_power_totals (group_id, user_id, season_number, points, tasks_done)
     values ($1, $2, 1, 3, 1) returning id`,
    [groupId, ownerId],
  );
  const seasonId = await one(
    `insert into module_todo.todo_seasons (group_id, number, period, started_on)
     values ($1, 1, 'monthly', '2026-11-01') returning id`,
    [groupId],
  );
  const seasonResultId = await one(
    `insert into module_todo.todo_season_results (season_id, user_id, points, tasks_done, position)
     values ($1, $2, 3, 1, 1) returning id`,
    [seasonId, ownerId],
  );
  const idempotencyId = await one(
    `insert into module_todo.todo_idempotency (key, user_id, endpoint, response)
     values ('same-key-0001', $1, 'POST /x', '{}'::jsonb) returning id`,
    [ownerId],
  );
  return {
    groupId,
    memberId,
    taskId,
    occurrenceId,
    requestId,
    powerTotalId,
    seasonId,
    seasonResultId,
    idempotencyId,
  };
}

async function visible(c: ClientBase, table: string): Promise<string[]> {
  const { rows } = await query(c, `select id from module_todo.${table} order by id`);
  return rows.map((row) => String(row.id));
}

describe("RLS: todo module", () => {
  it("shows each member exactly their own rows on every module table", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const ana = await user(c, "ana");
      const luis = await user(c, "luis");
      // The catalog is instance-wide, so it is shared on purpose.
      const { rows: category } = await query(
        c,
        `insert into module_todo.todo_categories (name) values ('Hogar') returning id`,
      );
      const categoryId = String(category[0]!.id);

      const a = await seed(c, ana, categoryId);
      const b = await seed(c, luis, categoryId);

      await impersonate(c, ana);
      expect(await visible(c, "todo_groups")).toEqual([a.groupId]);
      expect(await visible(c, "todo_group_members")).toEqual([a.memberId]);
      expect(await visible(c, "todo_tasks")).toEqual([a.taskId]);
      expect(await visible(c, "todo_task_occurrences")).toEqual([a.occurrenceId]);
      expect(await visible(c, "todo_requests")).toEqual([a.requestId]);
      expect(await visible(c, "todo_power_totals")).toEqual([a.powerTotalId]);
      expect(await visible(c, "todo_seasons")).toEqual([a.seasonId]);
      // Nested policy: the result is reachable only through a season of mine.
      expect(await visible(c, "todo_season_results")).toEqual([a.seasonResultId]);
      expect(await visible(c, "todo_categories")).toEqual([categoryId]);
      // No SELECT policy at all: the API's idempotency cache is never readable.
      expect(await visible(c, "todo_idempotency")).toEqual([]);

      // The membership view is the helper the policies read, so it must agree.
      const { rows: mine } = await query(
        c,
        "select group_id, user_id, role from module_todo.todo_my_membership",
      );
      expect(mine).toEqual([{ group_id: a.groupId, user_id: ana, role: "owner" }]);
      const { rows: memberOf } = await query(
        c,
        "select module_todo.is_todo_member($1) as member, module_todo.is_todo_owner($1) as owner",
        [a.groupId],
      );
      expect(memberOf[0]).toMatchObject({ member: true, owner: true });
      const { rows: foreign } = await query(
        c,
        "select module_todo.is_todo_member($1) as member, module_todo.is_todo_owner($1) as owner",
        [b.groupId],
      );
      expect(foreign[0]).toMatchObject({ member: false, owner: false });

      // The module channel is subscribable by its members and refused to others
      // (L3: `members_fn` lives in `module_todo`, not `public`).
      await expect(
        query(c, "select public.core_can_subscribe($1) as ok", [`todo-group-${a.groupId}`]),
      ).resolves.toMatchObject({ rows: [{ ok: true }] });
      await expect(
        query(c, "select public.core_can_subscribe($1) as ok", [`todo-group-${b.groupId}`]),
      ).resolves.toMatchObject({ rows: [{ ok: false }] });

      await impersonate(c, luis);
      expect(await visible(c, "todo_groups")).toEqual([b.groupId]);
      expect(await visible(c, "todo_group_members")).toEqual([b.memberId]);
      expect(await visible(c, "todo_tasks")).toEqual([b.taskId]);
      expect(await visible(c, "todo_task_occurrences")).toEqual([b.occurrenceId]);
      expect(await visible(c, "todo_requests")).toEqual([b.requestId]);
      expect(await visible(c, "todo_power_totals")).toEqual([b.powerTotalId]);
      expect(await visible(c, "todo_seasons")).toEqual([b.seasonId]);
      expect(await visible(c, "todo_season_results")).toEqual([b.seasonResultId]);
      expect(await visible(c, "todo_categories")).toEqual([categoryId]);
      expect(await visible(c, "todo_idempotency")).toEqual([]);

      const { rows: theirs } = await query(
        c,
        "select group_id, user_id, role from module_todo.todo_my_membership",
      );
      expect(theirs).toEqual([{ group_id: b.groupId, user_id: luis, role: "owner" }]);
      await expect(
        query(c, "select public.core_can_subscribe($1) as ok", [`todo-group-${b.groupId}`]),
      ).resolves.toMatchObject({ rows: [{ ok: true }] });
      await expect(
        query(c, "select public.core_can_subscribe($1) as ok", [`todo-group-${a.groupId}`]),
      ).resolves.toMatchObject({ rows: [{ ok: false }] });
    });
  });

  it("refuses every direct write on every module table", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const ana = await user(c, "ana-w");
      const luis = await user(c, "luis-w");
      const { rows: category } = await query(
        c,
        `insert into module_todo.todo_categories (name) values ('Hogar w') returning id`,
      );
      const categoryId = String(category[0]!.id);
      const seeded = await seed(c, ana, categoryId);
      // A second task with no pending request, so the write probe is about RLS
      // and never about a unique index.
      const { rows: second } = await query(
        c,
        `insert into module_todo.todo_tasks (group_id, title, created_by)
         values ($1, 'Regar', $2) returning id`,
        [seeded.groupId, ana],
      );
      const secondTask = String(second[0]!.id);

      await impersonate(c, ana);

      // The module is SELECT-only for `authenticated`: an insert has no policy
      // to pass, so PostgreSQL refuses the row instead of writing it.
      const writes: [string, unknown[]][] = [
        [
          "insert into module_todo.todo_groups (name, owner_id) values ('Otra', $1)",
          [ana],
        ],
        [
          "insert into module_todo.todo_group_members (group_id, user_id) values ($1, $2)",
          [seeded.groupId, luis],
        ],
        [
          "insert into module_todo.todo_categories (name) values ('Otra')",
          [],
        ],
        [
          "insert into module_todo.todo_tasks (group_id, title, created_by) values ($1, 'Otra', $2)",
          [seeded.groupId, ana],
        ],
        [
          `insert into module_todo.todo_task_occurrences
             (group_id, task_id, period_start, period_end, outcome)
           values ($1, $2, '2026-12-01', '2026-12-31', 'missed')`,
          [seeded.groupId, seeded.taskId],
        ],
        [
          `insert into module_todo.todo_requests
             (group_id, task_id, requester_id, state, expires_at, resolved_at)
           values ($1, $2, $3, 'denied', now(), now())`,
          [seeded.groupId, secondTask, ana],
        ],
        [
          `insert into module_todo.todo_power_totals (group_id, user_id, season_number)
           values ($1, $2, 1)`,
          [seeded.groupId, luis],
        ],
        [
          `insert into module_todo.todo_seasons (group_id, number, period, started_on)
           values ($1, 2, 'monthly', '2026-12-01')`,
          [seeded.groupId],
        ],
        [
          `insert into module_todo.todo_season_results
             (season_id, user_id, points, tasks_done, position)
           values ($1, $2, 0, 0, 2)`,
          [seeded.seasonId, luis],
        ],
        [
          `insert into module_todo.todo_idempotency (key, user_id, endpoint, response)
           values ('other-key-0001', $1, 'POST /y', '{}'::jsonb)`,
          [ana],
        ],
      ];
      for (const [sql, params] of writes) {
        expect(await rejected(c, sql, params)).toMatch(/row-level security/i);
      }

      // Updates and deletes are filtered out instead of raising: nothing changes.
      const updated = await c.query(
        "update module_todo.todo_tasks set title = 'Robada' where id = $1",
        [seeded.taskId],
      );
      expect(updated.rowCount).toBe(0);
      const deleted = await c.query("delete from module_todo.todo_tasks where id = $1", [
        seeded.taskId,
      ]);
      expect(deleted.rowCount).toBe(0);
      const membership = await c.query(
        "update module_todo.todo_group_members set role = 'member' where id = $1",
        [seeded.memberId],
      );
      expect(membership.rowCount).toBe(0);
      const results = await c.query(
        "delete from module_todo.todo_season_results where id = $1",
        [seeded.seasonResultId],
      );
      expect(results.rowCount).toBe(0);
    });
  });
});
