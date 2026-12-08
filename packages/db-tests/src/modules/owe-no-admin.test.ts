import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, query, withClient } from "../pg.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import {
  adminAddMember,
  adminCreateGroup,
  adminCreateMovement,
  adminDeleteGroup,
  adminDeleteMovement,
  adminGroupDetail,
  adminLinkMember,
  adminRemoveMember,
  adminSetArchived,
  adminSettlementPlan,
  adminUpdateMovement,
} from "@027apps/owe-no/domain/admin.js";
import {
  OweDomainError,
  groupBalances,
  type OweDeps,
} from "@027apps/owe-no/domain/service.js";
import type { Caller } from "@027apps/core/api/types.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../owe-no");
const email = (name: string) => `oweadm-${name}-${Date.now()}-${Math.random()}@test.local`;

async function inRollback(fn: (c: ClientBase) => Promise<void>): Promise<void> {
  await withClient(async (c) => {
    await c.query("BEGIN");
    try {
      await fn(c);
    } finally {
      await c.query("ROLLBACK");
    }
  });
}

function modulesDeps(c: ClientBase): ModulesDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint owe_admin");
      try {
        const result = await fn(db);
        await c.query("release savepoint owe_admin");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint owe_admin");
        throw error;
      }
    },
    moduleRoot: () => ROOT,
    readFile: (path) => readFile(path, "utf8"),
  };
}

function oweDeps(c: ClientBase): OweDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => fn(db),
  };
}

async function install(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'owe-no'",
  );
  if (installed[0]) {
    const { id } = await createTestUser(c, { email: email("root"), role: "super_admin" });
    await uninstallModule(
      modulesDeps(c),
      { kind: "session", userId: id, role: "super_admin" },
      "owe-no",
      manifest,
      true,
    );
  }
  const { id } = await createTestUser(c, { email: email("admin"), role: "admin" });
  const admin: Caller = { kind: "session", userId: id, role: "admin" };
  await installModule(modulesDeps(c), admin, manifest);
  await activateModule(modulesDeps(c), admin, "owe-no");
  return { admin, adminId: id };
}

async function user(c: ClientBase, name: string) {
  const { id } = await createTestUser(c, { email: email(name), role: "user", displayName: name });
  return { id, caller: { kind: "session", userId: id, role: "user" } as Caller };
}

describe("owe-no administration", () => {
  it("refuses a member session and accepts an admin one", async () => {
    await inRollback(async (c) => {
      const { admin } = await install(c);
      const ana = await user(c, "Ana");
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });

      await expect(adminGroupDetail(oweDeps(c), ana.caller, group.id)).rejects.toMatchObject({
        code: "forbidden",
      });
      const detail = await adminGroupDetail(oweDeps(c), admin, group.id);
      expect(detail.group.name).toBe("Casa");
      expect(detail.members).toHaveLength(1);
      expect(detail.members[0].state).toBe("active");
    });
  });

  it("summarizes only the current month, like the app", async () => {
    await inRollback(async (c) => {
      const { admin } = await install(c);
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const { members } = await adminGroupDetail(oweDeps(c), admin, group.id);
      const member = members[0]!;
      const { rows: categoryRows } = await query(
        c,
        "insert into module_owe_no.owe_no_categories (group_id, name) values ($1, 'Comida') returning id",
        [group.id],
      );
      const categoryId = String(categoryRows[0]!.id);
      const { rows: dates } = await query(
        c,
        `select to_char(current_date, 'YYYY-MM-DD') as today,
                to_char(date_trunc('month', current_date) - interval '1 day', 'YYYY-MM-DD') as previous`,
      );
      const today = String(dates[0]!.today);
      const previous = String(dates[0]!.previous);
      const movement = (description: string, amount: number, occurredOn: string) =>
        adminCreateMovement(oweDeps(c), admin, group.id, {
          kind: "expense",
          description,
          amount_minor: amount,
          occurred_on: occurredOn,
          paid_by: member.id,
          category_id: categoryId,
          participants: [{ memberId: member.id }],
        });

      await movement("Este mes", 1000, today);
      await movement("Mes anterior", 2000, previous);

      const detail = await adminGroupDetail(oweDeps(c), admin, group.id);
      // The header keeps the lifetime total; the summary is this month only.
      expect(detail.expenses_total).toBe(3000);
      expect(detail.month_total).toBe(1000);
      expect(detail.previous_month_total).toBe(2000);
      expect(detail.category_totals).toEqual([{ name: "Comida", total: 1000 }]);
      expect(detail.category_history).toEqual([{ name: "Comida", total: 3000 }]);
      expect(detail.months).toHaveLength(6);
      expect(detail.months.at(-2)?.categories).toEqual([{ name: "Comida", total: 2000 }]);
      expect(detail.months.at(-1)).toEqual({
        month: today.slice(0, 7),
        total: 1000,
        categories: [{ name: "Comida", total: 1000 }],
      });
      expect(detail.first_movement_on).toBe(previous);
      expect(detail.people_totals).toEqual([{ name: member.display_name, paid: 1000, consumed: 1000 }]);
    });
  });

  it("sums every movement of the month and drops a category with no expenses", async () => {
    await inRollback(async (c) => {
      const { admin } = await install(c);
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const { members } = await adminGroupDetail(oweDeps(c), admin, group.id);
      const member = members[0]!;
      const { rows: categoryRows } = await query(
        c,
        `insert into module_owe_no.owe_no_categories (group_id, name)
         values ($1, 'Comida'), ($1, 'Ocio')
         returning id, name`,
        [group.id],
      );
      const foodId = String(categoryRows.find((row) => row.name === "Comida")!.id);
      const { rows: dates } = await query(
        c,
        "select to_char(current_date, 'YYYY-MM-DD') as today",
      );
      const today = String(dates[0]!.today);
      const movement = (description: string, amount: number) =>
        adminCreateMovement(oweDeps(c), admin, group.id, {
          kind: "expense",
          description,
          amount_minor: amount,
          occurred_on: today,
          paid_by: member.id,
          category_id: foodId,
          participants: [{ memberId: member.id }],
        });

      await movement("Mercado", 1000);
      await movement("Cena", 500);

      const detail = await adminGroupDetail(oweDeps(c), admin, group.id);
      // The month total is the sum of every current-month movement, not the
      // first page of the history.
      expect(detail.month_total).toBe(1500);
      expect(detail.category_totals).toEqual([{ name: "Comida", total: 1500 }]);
      // A category with no expenses has no row in the month split.
      expect(detail.category_totals.some((entry) => entry.name === "Ocio")).toBe(false);
      expect(detail.people_totals).toEqual([
        { name: member.display_name, paid: 1500, consumed: 1500 },
      ]);
    });
  });

  it("adds fictitious members and links them to an account", async () => {    await inRollback(async (c) => {
      const { admin } = await install(c);
      const luis = await user(c, "Luis");
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });

      const fictitious = await adminAddMember(oweDeps(c), admin, group.id, {
        displayName: "Marta",
      });
      expect(fictitious.user_id).toBeNull();

      await adminLinkMember(oweDeps(c), admin, group.id, fictitious.id, luis.id);
      const detail = await adminGroupDetail(oweDeps(c), admin, group.id);
      expect(detail.members.find((member) => member.id === fictitious.id)?.user_id).toBe(luis.id);

      const { rows: events } = await query(
        c,
        "select type from public.event_outbox where type = 'owe_no.member_linked' and module_key = 'owe-no'",
      );
      expect(events).toHaveLength(1);
    });
  });

  it("creates, edits and soft-deletes a movement with audit and fresh shares", async () => {
    await inRollback(async (c) => {
      const { admin, adminId } = await install(c);
      const luis = await user(c, "Luis");
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const luisMember = await adminAddMember(oweDeps(c), admin, group.id, {
        displayName: "Luis",
        userId: luis.id,
      });
      const { members } = await adminGroupDetail(oweDeps(c), admin, group.id);
      const adminMember = members.find((member) => member.user_id === adminId)!;

      const created = await adminCreateMovement(oweDeps(c), admin, group.id, {
        kind: "expense",
        description: "Cena",
        amount_minor: 1000,
        occurred_on: "2026-11-14",
        paid_by: adminMember.id,
        participants: [{ memberId: adminMember.id }, { memberId: luisMember.id }],
      });
      const shareOf = (shares: Array<{ memberId: string; amount_minor: number }>) =>
        new Map(shares.map((share) => [share.memberId, share.amount_minor]));
      expect(created.occurred_on).toBe("2026-11-14");
      expect(shareOf(created.shares)).toEqual(
        new Map([
          [adminMember.id, 500],
          [luisMember.id, 500],
        ]),
      );

      const edited = await adminUpdateMovement(oweDeps(c), admin, group.id, created.id, {
        kind: "expense",
        description: "Cena",
        amount_minor: 1200,
        occurred_on: "2026-11-14",
        paid_by: adminMember.id,
        participants: [{ memberId: adminMember.id }, { memberId: luisMember.id }],
      });
      expect(shareOf(edited.shares)).toEqual(
        new Map([
          [adminMember.id, 600],
          [luisMember.id, 600],
        ]),
      );

      const { rows: audit } = await query(
        c,
        "select created_by, updated_by from module_owe_no.owe_no_movements where id = $1",
        [created.id],
      );
      expect(audit[0]).toMatchObject({ created_by: adminId, updated_by: adminId });

      await adminDeleteMovement(oweDeps(c), admin, group.id, created.id);
      const { rows: deleted } = await query(
        c,
        "select deleted_at, deleted_by from module_owe_no.owe_no_movements where id = $1",
        [created.id],
      );
      expect(deleted[0].deleted_at).not.toBeNull();
      expect(deleted[0].deleted_by).toBe(adminId);
      expect((await groupBalances(oweDeps(c), group.id)).get(luisMember.id)).toBe(0);
    });
  });

  it("records a settlement from the plan and leaves the group at zero", async () => {
    await inRollback(async (c) => {
      const { admin, adminId } = await install(c);
      const luis = await user(c, "Luis");
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const luisMember = await adminAddMember(oweDeps(c), admin, group.id, {
        displayName: "Luis",
        userId: luis.id,
      });
      const { members } = await adminGroupDetail(oweDeps(c), admin, group.id);
      const adminMember = members.find((member) => member.user_id === adminId)!;

      await adminCreateMovement(oweDeps(c), admin, group.id, {
        kind: "expense",
        description: "Compra",
        amount_minor: 2000,
        occurred_on: "2026-11-14",
        paid_by: adminMember.id,
        participants: [{ memberId: adminMember.id }, { memberId: luisMember.id }],
      });

      const plan = await adminSettlementPlan(oweDeps(c), admin, group.id);
      expect(plan.exact).toBe(true);
      expect(plan.transfers).toEqual([
        { from: luisMember.id, to: adminMember.id, amount_minor: 1000 },
      ]);

      await adminCreateMovement(oweDeps(c), admin, group.id, {
        kind: "settlement",
        description: "Pago",
        amount_minor: 1000,
        occurred_on: "2026-11-14",
        paid_by: luisMember.id,
        participants: [{ memberId: adminMember.id, amount_minor: 1000 }],
      });

      const balances = await groupBalances(oweDeps(c), group.id);
      expect(balances.get(luisMember.id)).toBe(0);
      expect(balances.get(adminMember.id)).toBe(0);
    });
  });

  it("keeps an archived group read-only and blocks removing a member with balance", async () => {
    await inRollback(async (c) => {
      const { admin, adminId } = await install(c);
      const luis = await user(c, "Luis");
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const luisMember = await adminAddMember(oweDeps(c), admin, group.id, {
        displayName: "Luis",
        userId: luis.id,
      });
      const { members } = await adminGroupDetail(oweDeps(c), admin, group.id);
      const adminMember = members.find((member) => member.user_id === adminId)!;

      await adminCreateMovement(oweDeps(c), admin, group.id, {
        kind: "expense",
        description: "Compra",
        amount_minor: 1200,
        occurred_on: "2026-11-14",
        paid_by: adminMember.id,
        participants: [{ memberId: adminMember.id }, { memberId: luisMember.id }],
      });

      await adminSetArchived(oweDeps(c), admin, group.id, true);
      await expect(
        adminCreateMovement(oweDeps(c), admin, group.id, {
          kind: "expense",
          description: "Tarde",
          amount_minor: 100,
          occurred_on: "2026-11-15",
          paid_by: adminMember.id,
          participants: [{ memberId: adminMember.id }],
        }),
      ).rejects.toMatchObject({ code: "conflict" });

      await adminSetArchived(oweDeps(c), admin, group.id, false);
      await expect(
        adminRemoveMember(oweDeps(c), admin, group.id, luisMember.id),
      ).rejects.toMatchObject({ code: "conflict" });

      await adminCreateMovement(oweDeps(c), admin, group.id, {
        kind: "settlement",
        description: "Pago",
        amount_minor: 500,
        occurred_on: "2026-11-15",
        paid_by: luisMember.id,
        participants: [{ memberId: adminMember.id, amount_minor: 500 }],
      });
      await expect(
        adminRemoveMember(oweDeps(c), admin, group.id, luisMember.id),
      ).rejects.toMatchObject({ code: "conflict" });

      await adminCreateMovement(oweDeps(c), admin, group.id, {
        kind: "settlement",
        description: "Pago",
        amount_minor: 100,
        occurred_on: "2026-11-15",
        paid_by: luisMember.id,
        participants: [{ memberId: adminMember.id, amount_minor: 100 }],
      });
      await adminRemoveMember(oweDeps(c), admin, group.id, luisMember.id);
      const detail = await adminGroupDetail(oweDeps(c), admin, group.id);
      expect(detail.members.find((member) => member.id === luisMember.id)?.state).toBe("removed");
    });
  });

  it("reads the widget numbers and the balance view from the same data", async () => {
    await inRollback(async (c) => {
      const { admin, adminId } = await install(c);
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const { members } = await adminGroupDetail(oweDeps(c), admin, group.id);
      const adminMember = members.find((member) => member.user_id === adminId)!;
      await adminCreateMovement(oweDeps(c), admin, group.id, {
        kind: "expense",
        description: "Compra",
        amount_minor: 900,
        occurred_on: "2026-11-14",
        paid_by: adminMember.id,
        participants: [{ memberId: adminMember.id }],
      });

      // Module SQL resolves its own tables through the caller's search_path,
      // exactly as the Core's widget resolver sets it.
      await c.query("set local search_path to module_owe_no, public");
      const { rows } = await query(
        c,
        `select widget_metric(null) as groups,
                widget_pending(null) as pending`,
      );
      const groups = rows[0].groups as { value: number; params: Record<string, number> };
      const pending = rows[0].pending as { value: number };
      expect(groups.value).toBe(1);
      expect(groups.params.members).toBe(1);
      expect(groups.params.movements).toBe(1);
      // A single member paying for themselves nets zero: nothing is pending.
      expect(pending.value).toBe(0);

      const { rows: view } = await query(
        c,
        "select member_id, amount_minor from module_owe_no.owe_no_balances where group_id = $1",
        [group.id],
      );
      const fromView = new Map(view.map((row) => [String(row.member_id), Number(row.amount_minor)]));
      expect(fromView).toEqual(await groupBalances(oweDeps(c), group.id));
    });
  });

  it("brings a removed account back instead of refusing it", async () => {
    await inRollback(async (c) => {
      const { admin } = await install(c);
      const luis = await user(c, "Luis");
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const first = await adminAddMember(oweDeps(c), admin, group.id, {
        displayName: "Luis",
        userId: luis.id,
      });
      await adminRemoveMember(oweDeps(c), admin, group.id, first.id);

      const again = await adminAddMember(oweDeps(c), admin, group.id, {
        displayName: "Luis",
        userId: luis.id,
      });
      expect(again.id).toBe(first.id);
      expect(again.state).toBe("active");
    });
  });

  it("never removes the last active member", async () => {
    await inRollback(async (c) => {
      const { admin } = await install(c);
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const { members } = await adminGroupDetail(oweDeps(c), admin, group.id);
      await expect(
        adminRemoveMember(oweDeps(c), admin, group.id, members[0].id),
      ).rejects.toMatchObject({ code: "conflict" });
    });
  });
});


describe("owe-no admin movement paging and filters", () => {
  it("pages the list and filters by kind, member, category and text", async () => {
    await inRollback(async (c) => {
      const { admin } = await install(c);
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const member = (await adminGroupDetail(oweDeps(c), admin, group.id)).members[0]!;
      const { rows: categoryRows } = await query(
        c,
        "insert into module_owe_no.owe_no_categories (group_id, name) values ($1, $2) returning id",
        [group.id, "Comida"],
      );
      const category = String(categoryRows[0]!.id);
      for (let index = 0; index < 7; index += 1) {
        await adminCreateMovement(oweDeps(c), admin, group.id, {
          kind: "expense",
          description: `Cena ${index}`,
          amount_minor: 1000,
          occurred_on: "2026-11-0" + String((index % 9) + 1),
          paid_by: member.id,
          category_id: index % 2 === 0 ? category : null,
          participants: [{ memberId: member.id, amount_minor: 1000 }],
        });
      }
      const luis = await adminAddMember(oweDeps(c), admin, group.id, { displayName: "Luis" });
      await adminCreateMovement(oweDeps(c), admin, group.id, {
        kind: "settlement",
        description: "Pago",
        amount_minor: 500,
        occurred_on: "2026-11-10",
        paid_by: member.id,
        participants: [{ memberId: luis.id, amount_minor: 500 }],
      });

      const firstPage = await adminGroupDetail(oweDeps(c), admin, group.id, { perPage: 5 });
      expect(firstPage.movements).toHaveLength(5);
      expect(firstPage.movements_total).toBe(8);

      const secondPage = await adminGroupDetail(oweDeps(c), admin, group.id, {
        perPage: 5,
        page: 2,
      });
      expect(secondPage.movements).toHaveLength(3);
      expect(secondPage.movements[0]!.id).not.toBe(firstPage.movements[0]!.id);

      const expenses = await adminGroupDetail(oweDeps(c), admin, group.id, {
        kind: "expense",
        perPage: 100,
      });
      expect(expenses.movements_total).toBe(7);

      const withCategory = await adminGroupDetail(oweDeps(c), admin, group.id, {
        categoryId: category,
        perPage: 100,
      });
      expect(withCategory.movements_total).toBe(4);

      const searched = await adminGroupDetail(oweDeps(c), admin, group.id, {
        q: "Cena 3",
        perPage: 100,
      });
      expect(searched.movements_total).toBe(1);
    });
  });
});

describe("owe-no group deletion with an import", () => {
  // Regression: `owe_no_import_rows` references movements, and deleting the
  // movements first failed the foreign key, so the panel could not delete a
  // group that had been imported.
  it("deletes a group that has imports and movements", async () => {
    await inRollback(async (c) => {
      const { admin } = await install(c);
      const group = await adminCreateGroup(oweDeps(c), admin, { name: "Casa", currency: "EUR" });
      const member = (await adminGroupDetail(oweDeps(c), admin, group.id)).members[0]!;
      await adminAddMember(oweDeps(c), admin, group.id, { displayName: "Bolli" });
      const members = (await adminGroupDetail(oweDeps(c), admin, group.id)).members;
      const bolli = members.find((row) => row.display_name === "Bolli")!;

      const csv = [
        "Fecha,Descripción,Categoría,Coste,Moneda,Ana,Bolli",
        "2026-05-10,Cena,Comida,20.00,EUR,20.00,-20.00",
      ].join("\n");
      const { commitImport } = await import("@027apps/owe-no/domain/importer.js");
      await commitImport(oweDeps(c), admin.userId, group.id, csv, {
        mapping: { Ana: member.id, Bolli: bolli.id },
      });

      await adminDeleteGroup(oweDeps(c), admin, group.id, "Casa");
      const { rows } = await query(
        c,
        "select count(*)::int as n from module_owe_no.owe_no_groups where id = $1",
        [group.id],
      );
      expect(rows[0]!.n).toBe(0);
    });
  });
});
