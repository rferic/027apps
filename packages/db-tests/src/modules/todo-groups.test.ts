import { describe, expect, it } from "vitest";
import { query } from "../pg.js";
import { inRollback, installTodo, session, todoDeps } from "./todo-fixture.js";
import { claimTask, completeTask, createTask } from "@027apps/todo/domain/tasks.js";
import { requestTask } from "@027apps/todo/domain/requests.js";
import {
  addMember,
  createGroup,
  deleteGroup,
  ensurePersonalGroup,
  getGroup,
  leaveGroup,
  listGroups,
  listMembers,
  memberCandidates,
  removeMember,
  reorderGroups,
  updateGroup,
} from "@027apps/todo/domain/groups.js";

/** The stable error code of a rejected use case. */
async function codeOf(fn: () => Promise<unknown>): Promise<string> {
  try {
    await fn();
    return "none";
  } catch (error) {
    return (error as { code?: string }).code ?? "unknown";
  }
}

const TZ = "Europe/Madrid";

describe("todo groups", () => {
  it("gives every user one personal folder, with no members and no power", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };

      const first = await ensurePersonalGroup(deps, me, { name: "🗂️ Mi carpeta", timezone: TZ });
      const again = await ensurePersonalGroup(deps, me, { name: "🗂️ Mi carpeta", timezone: TZ });
      expect(again.id).toBe(first.id);
      expect(first.kind).toBe("personal");
      expect(first.powerEnabled).toBe(false);

      const members = await listMembers(deps, me, first.id);
      expect(members).toHaveLength(1);
      expect(members[0]?.role).toBe("owner");

      const luis = await session(c, "user");
      const other = { userId: luis.userId!, role: luis.role };
      expect(await codeOf(() => addMember(deps, me, first.id, luis.userId!))).toBe("personal_group");
      expect(await codeOf(() => removeMember(deps, me, first.id, luis.userId!))).toBe("personal_group");
      expect(await codeOf(() => deleteGroup(deps, me, first.id))).toBe("personal_group");
      expect(await codeOf(() => updateGroup(deps, me, first.id, { powerEnabled: true }))).toBe(
        "personal_group",
      );
      // A stranger cannot even see it.
      expect(await codeOf(() => getGroup(deps, other, first.id))).toBe("not_found");
    });
  });

  it("answers each group's totals, so the app can draw its ring", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      const first = await createTask(deps, me, group.id, { title: "Uno" });
      await createTask(deps, me, group.id, { title: "Dos" });
      await claimTask(deps, me, first.id);
      await completeTask(deps, me, first.id);

      const listed = (await listGroups(deps, me)).find((candidate) => candidate.id === group.id)!;
      expect(listed.taskCount).toBe(2);
      expect(listed.doneCount).toBe(1);
      expect(listed.pendingCount).toBe(1);
    });
  });

  it("reorders the caller's own list, and nobody else's", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const personal = await ensurePersonalGroup(deps, me, { name: "🗂️", timezone: TZ });
      const a = await createGroup(deps, me, { name: "Ana A", timezone: TZ });
      const b = await createGroup(deps, me, { name: "Ana B", timezone: TZ });

      const ordered = await reorderGroups(deps, me, [b.id, personal.id, a.id]);
      expect(ordered.map((group) => group.id)).toEqual([b.id, personal.id, a.id]);
      expect((await listGroups(deps, me)).map((group) => group.id)).toEqual([b.id, personal.id, a.id]);

      // The memberships of somebody else are untouched.
      const luis = await session(c, "user");
      const other = { userId: luis.userId!, role: luis.role };
      const his = await ensurePersonalGroup(deps, other, { name: "🗂️ Luis", timezone: TZ });
      expect((await listGroups(deps, other)).map((group) => group.id)).toEqual([his.id]);

      // The list is the whole list: no missing, no extra, no repeats.
      expect(await codeOf(() => reorderGroups(deps, me, [a.id]))).toBe("validation_failed");
      expect(await codeOf(() => reorderGroups(deps, me, [a.id, a.id, b.id, personal.id]))).toBe(
        "validation_failed",
      );
      const stranger = await createGroup(deps, other, { name: "Luis Z", timezone: TZ });
      expect(
        await codeOf(() => reorderGroups(deps, me, [a.id, b.id, personal.id, stranger.id])),
      ).toBe("validation_failed");
    });
  });

  it("creates a group with its owner, opens a season and lists it", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };

      const group = await createGroup(deps, me, {
        name: "🏠 Casa",
        timezone: TZ,
        powerEnabled: true,
        powerPeriod: "monthly",
      });
      expect(group.kind).toBe("group");
      expect(group.name).toBe("🏠 Casa");
      expect(group.powerEnabled).toBe(true);

      const { rows: seasons } = await query(
        c,
        "select number, period, started_on from module_todo.todo_seasons where group_id = $1",
        [group.id],
      );
      expect(seasons).toEqual([
        { number: 1, period: "monthly", started_on: expect.any(Date) },
      ]);

      const listed = await listGroups(deps, me);
      expect(listed.map((row) => row.id)).toContain(group.id);
      expect(listed.find((row) => row.id === group.id)?.memberCount).toBe(1);
    });
  });

  it("lets the owner add and remove members, and frees their tasks on the way out", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };

      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      const members = await addMember(deps, me, group.id, luis.userId!);
      expect(members.map((member) => member.userId).sort()).toEqual(
        [ana.userId!, luis.userId!].sort(),
      );

      // A plain member reads the group and nothing else.
      expect((await getGroup(deps, asLuis, group.id)).id).toBe(group.id);
      expect(await codeOf(() => updateGroup(deps, asLuis, group.id, { name: "Otra" }))).toBe(
        "forbidden",
      );
      expect(await codeOf(() => addMember(deps, asLuis, group.id, ana.userId!))).toBe("forbidden");

      // Luis holds a task and has asked for another one.
      const { rows: tasks } = await query(
        c,
        `insert into module_todo.todo_tasks (group_id, title, assignee_id, created_by)
         values ($1, '🧴 Comprar detergente', $2, $2) returning id`,
        [group.id, luis.userId],
      );
      const { rows: others } = await query(
        c,
        `insert into module_todo.todo_tasks (group_id, title, assignee_id, created_by)
         values ($1, '🗑️ Sacar la basura', $2, $2) returning id`,
        [group.id, ana.userId],
      );
      await query(
        c,
        `insert into module_todo.todo_requests (group_id, task_id, requester_id, expires_at)
         values ($1, $2, $3, now() + interval '24 hours')`,
        [group.id, others[0]!.id, luis.userId],
      );

      const after = await removeMember(deps, me, group.id, luis.userId!);
      expect(after.map((member) => member.userId)).toEqual([ana.userId!]);

      const { rows: freed } = await query(
        c,
        "select assignee_id from module_todo.todo_tasks where id = $1",
        [tasks[0]!.id],
      );
      expect(freed[0]?.assignee_id).toBeNull();

      const { rows: requests } = await query(
        c,
        "select state from module_todo.todo_requests where group_id = $1",
        [group.id],
      );
      expect(requests[0]?.state).toBe("expired");

      // The owner cannot leave.
      expect(await codeOf(() => removeMember(deps, me, group.id, ana.userId!))).toBe("last_owner");
    });
  });

  it("lets only the owner find registered people by name, never the ones already in", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user", "Ana Torres");
      const luis = await session(c, "user", "Luis Pérez");
      const carla = await session(c, "user", "Carla Pérez");
      const gone = await session(c, "user", "Pérez Apagado");
      const marta = await session(c, "user", "Marta Ruiz");
      await query(c, "update public.profiles set deactivated_at = now() where id = $1", [gone.userId]);
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const stranger = { userId: marta.userId!, role: marta.role };

      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);

      // Case-insensitive, registered, and not in the group yet: Luis is already
      // a member and the deactivated profile never comes back.
      const found = await memberCandidates(deps, me, group.id, "PÉREZ");
      expect(found).toEqual([{ id: carla.userId!, displayName: "Carla Pérez" }]);

      // The minimal shape: no email, no role, nothing else about the person.
      expect(Object.keys(found[0]!).sort()).toEqual(["displayName", "id"]);

      // Two characters after trimming is the floor; a lone space is not a search.
      expect(await codeOf(() => memberCandidates(deps, me, group.id, " c "))).toBe(
        "validation_failed",
      );
      expect(await codeOf(() => memberCandidates(deps, me, group.id, "   "))).toBe(
        "validation_failed",
      );
      expect(await codeOf(() => memberCandidates(deps, me, group.id, "a".repeat(81)))).toBe(
        "validation_failed",
      );

      // A plain member is refused here exactly as when adding, and a stranger
      // cannot even tell the group exists: the search is no way around either.
      expect(await codeOf(() => memberCandidates(deps, asLuis, group.id, "Carla"))).toBe(
        "forbidden",
      );
      expect(await codeOf(() => memberCandidates(deps, stranger, group.id, "Carla"))).toBe(
        "not_found",
      );

      const personal = await ensurePersonalGroup(deps, me, { name: "Mía", timezone: TZ });
      expect(await codeOf(() => memberCandidates(deps, me, personal.id, "Carla"))).toBe(
        "personal_group",
      );
    });
  });

  it("hides a group from anyone who is not a member", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const group = await createGroup(deps, { userId: ana.userId!, role: ana.role }, {
        name: "Privado",
        timezone: TZ,
      });

      expect(
        await codeOf(() => getGroup(deps, { userId: luis.userId!, role: luis.role }, group.id)),
      ).toBe("not_found");
      expect(await codeOf(() => deleteGroup(deps, { userId: luis.userId!, role: luis.role }, group.id))).toBe(
        "not_found",
      );
    });
  });
});

describe("todo removing a member", () => {
  it("frees their tasks, kills the requests aimed at them and tells the group", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const pepe = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);
      await addMember(deps, me, group.id, pepe.userId!);
      const task = await createTask(deps, me, group.id, {
        title: "Sacar la basura",
        assigneeId: luis.userId,
      });
      // Pepe asks Luis for it; the request must not survive Luis leaving.
      await requestTask(deps, { userId: pepe.userId!, role: pepe.role }, task.id);

      await removeMember(deps, me, group.id, luis.userId!);

      const { rows: taskRow } = await query(
        c,
        "select assignee_id from module_todo.todo_tasks where id = $1",
        [task.id],
      );
      expect(taskRow[0]!.assignee_id).toBeNull();
      const { rows: requests } = await query(
        c,
        "select state from module_todo.todo_requests where task_id = $1",
        [task.id],
      );
      expect(requests.map((row) => row.state)).toEqual(["expired"]);
      const { rows: events } = await query(
        c,
        "select type, resource from public.event_outbox where type = 'todo.task_released'",
      );
      expect(events).toHaveLength(1);
      expect((events[0]!.resource as { description?: string }).description).toBe("Sacar la basura");
    });
  });
});

describe("todo leaving a group", () => {
  it("frees their tasks, expires their requests and takes them out", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const asLuis = { userId: luis.userId!, role: luis.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);
      const his = await createTask(deps, me, group.id, {
        title: "Sacar la basura",
        assigneeId: luis.userId,
      });
      // He also asked Ana for one of hers: a request from the person leaving
      // cannot outlive him.
      const hers = await createTask(deps, me, group.id, {
        title: "Comprar pan",
        assigneeId: ana.userId,
      });
      await requestTask(deps, asLuis, hers.id);

      await leaveGroup(deps, asLuis, group.id);

      const { rows: freed } = await query(
        c,
        "select assignee_id from module_todo.todo_tasks where id = $1",
        [his.id],
      );
      expect(freed[0]!.assignee_id).toBeNull();
      const { rows: requests } = await query(
        c,
        "select state from module_todo.todo_requests where group_id = $1",
        [group.id],
      );
      expect(requests.map((row) => row.state)).toEqual(["expired"]);

      // He is out: the group no longer lists him nor answers him.
      expect((await listMembers(deps, me, group.id)).map((member) => member.userId)).toEqual([
        ana.userId!,
      ]);
      expect(await codeOf(() => getGroup(deps, asLuis, group.id))).toBe("not_found");
      // Leaving twice reads as an unknown group, not as a second success.
      expect(await codeOf(() => leaveGroup(deps, asLuis, group.id))).toBe("not_found");

      const { rows: events } = await query(
        c,
        "select type from public.event_outbox where type = 'todo.task_released'",
      );
      expect(events).toHaveLength(1);
    });
  });

  it("refuses the owner, the personal group and anyone outside", async () => {
    await inRollback(async (c) => {
      await installTodo(c);
      const deps = todoDeps(c);
      const ana = await session(c, "user");
      const luis = await session(c, "user");
      const marta = await session(c, "user");
      const me = { userId: ana.userId!, role: ana.role };
      const stranger = { userId: marta.userId!, role: marta.role };
      const group = await createGroup(deps, me, { name: "Casa", timezone: TZ });
      await addMember(deps, me, group.id, luis.userId!);

      // A group needs an owner: the owner hands it over first (not implemented).
      expect(await codeOf(() => leaveGroup(deps, me, group.id))).toBe("last_owner");
      // The personal folder is not a group anybody can walk out of.
      const personal = await ensurePersonalGroup(deps, me, { name: "Mía", timezone: TZ });
      expect(await codeOf(() => leaveGroup(deps, me, personal.id))).toBe("personal_group");
      // A non-member learns nothing about the group.
      expect(await codeOf(() => leaveGroup(deps, stranger, group.id))).toBe("not_found");

      // Nothing above changed the membership.
      expect((await listMembers(deps, me, group.id)).map((member) => member.userId).sort()).toEqual(
        [ana.userId!, luis.userId!].sort(),
      );
    });
  });
});
