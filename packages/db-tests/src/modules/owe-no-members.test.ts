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
  addMember,
  blockMember,
  createGroup,
  groupBalances,
  leaveGroup,
  listGroups,
  listMembers,
  removeMember,
  unblockMember,
  linkMemberAsCreator,
  listMovements,
  createMovementForGroup,
  updateMovement,
  deleteMovement,
  createCategory,
  renameCategory,
  archiveCategory,
  listCategories,
  declineInvitation,
  acceptInvitation,
} from "@027apps/owe-no/domain/service.js";
import type { Caller } from "@027apps/core/api/types.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../owe-no");
const email = (name: string) => `owemem-${name}-${Date.now()}-${Math.random()}@test.local`;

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
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => fn(db),
    moduleRoot: () => ROOT,
    readFile: (path) => readFile(path, "utf8"),
  };
}

function deps(c: ClientBase) {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return { db, withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => fn(db) };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const first = await createTestUser(c, { email: email("root"), role: "super_admin" });
  const admin: Caller = { kind: "session", userId: first.id, role: "super_admin" };
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'owe-no'",
  );
  if (installed[0]) {
    await uninstallModule(modulesDeps(c), admin, "owe-no", manifest, true);
  }
  await installModule(modulesDeps(c), admin, manifest);
  await activateModule(modulesDeps(c), admin, "owe-no");
  const owner = await createTestUser(c, { email: email("owner"), role: "user", displayName: "Owner" });
  const group = await createGroup(deps(c), owner.id, { name: "Casa", currency: "EUR" });
  return { group, owner };
}

async function other(c: ClientBase, name: string) {
  const { id } = await createTestUser(c, { email: email(name), role: "user", displayName: name });
  return id;
}

describe("owe-no fictitious participant (D30)", () => {
  it("adds a name without an account as an active participant, not a pending invitation", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const member = await addMember(deps(c), owner.id, group.id, { displayName: "Marta" });
      expect(member.state).toBe("active");
      expect(member.kind).toBe("fictitious");
      expect(member.user_id).toBeNull();
      expect(member.email).toBeNull();
    });
  });
});

describe("owe-no member visibility (D31)", () => {
  it("lists the account email so two members with the same name can be told apart", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const address = email("homonym");
      const { id } = await createTestUser(c, {
        email: address,
        role: "user",
        displayName: "Ana",
      });
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Ana",
        inviteeId: id,
      });
      await acceptInvitation(deps(c), id, group.id);
      const listed = (await listMembers(deps(c), owner.id, group.id)).find(
        (row) => row.id === member.id,
      );
      expect(listed?.email).toBe(address);
    });
  });

  it("keeps an active member active when the creator invites them again", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      await addMember(deps(c), owner.id, group.id, { displayName: "Luis", inviteeId: luis });
      await acceptInvitation(deps(c), luis, group.id);
      const again = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      expect(again.state).toBe("active");
    });
  });

  it("lists a blocked member so the creator can lift the block", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      // The account accepts the invitation: that is what makes it active.
      await acceptInvitation(deps(c), luis, group.id);
      await blockMember(deps(c), owner.id, group.id, member.id);
      const listed = await listMembers(deps(c), owner.id, group.id);
      expect(listed.find((row) => row.id === member.id)).toMatchObject({
        state: "removed",
        blocked: true,
      });
      await unblockMember(deps(c), owner.id, group.id, member.id);
      const after = await listMembers(deps(c), owner.id, group.id);
      expect(after.find((row) => row.id === member.id)).toBeUndefined();
    });
  });

  it("leaves no block behind when the account becomes fictitious", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      // The account accepts the invitation: that is what makes it active.
      await acceptInvitation(deps(c), luis, group.id);
      await c.query(
        `insert into module_owe_no.owe_no_movements
           (group_id, kind, description, amount_minor, currency, paid_by_member_id, occurred_on, created_by)
         values ($1, 'expense', 'Cena', 1000, 'EUR', $2, current_date, $3)`,
        [group.id, member.id, owner.id],
      );
      await blockMember(deps(c), owner.id, group.id, member.id, "ghost");
      const { rows } = await query(
        c,
        "select count(*)::int as total from module_owe_no.owe_no_blocks where group_id = $1",
        [group.id],
      );
      expect(rows[0].total).toBe(0);
      const listed = await listMembers(deps(c), owner.id, group.id);
      expect(listed.find((row) => row.id === member.id)).toMatchObject({
        kind: "fictitious",
        blocked: false,
      });
    });
  });
});

describe("owe-no removal of a member without an account (D31)", () => {
  it("refuses to keep a balance that has no account to detach", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const member = await addMember(deps(c), owner.id, group.id, { displayName: "Marta" });
      await c.query(
        `insert into module_owe_no.owe_no_movements
           (group_id, kind, description, amount_minor, currency, paid_by_member_id, occurred_on, created_by)
         values ($1, 'expense', 'Cena', 1000, 'EUR', $2, current_date, $3)`,
        [group.id, member.id, owner.id],
      );
      await expect(
        removeMember(deps(c), owner.id, group.id, member.id, "ghost"),
      ).rejects.toMatchObject({ code: "conflict", details: { code: "member_has_balance" } });
      const listed = await listMembers(deps(c), owner.id, group.id);
      expect(listed.find((row) => row.id === member.id)?.state).toBe("active");
    });
  });
});

describe("owe-no linking a name to an account (D31)", () => {
  it("lets the creator link a fictitious name to a real account, refusing others", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const marta = await other(c, "Marta");
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, { displayName: "Marta" });
      await expect(
        linkMemberAsCreator(deps(c), luis, group.id, member.id, marta),
      ).rejects.toMatchObject({ code: "not_found" });
      await linkMemberAsCreator(deps(c), owner.id, group.id, member.id, marta);
      const listed = await listMembers(deps(c), owner.id, group.id);
      expect(listed.find((row) => row.id === member.id)).toMatchObject({
        user_id: marta,
        kind: "user",
        state: "active",
      });
    });
  });
});

describe("owe-no editing and deleting a movement", () => {
  async function movementByOwner(c: ClientBase, ownerId: string, groupId: string) {
    const ownerMember = (await listMembers(deps(c), ownerId, groupId)).find(
      (row) => row.user_id === ownerId,
    )!;
    const movement = await createMovementForGroup(deps(c), ownerId, groupId, {
      kind: "expense",
      amount_minor: 1000,
      paid_by: ownerMember.id,
      participants: [{ memberId: ownerMember.id }],
      description: "Cena",
      occurred_on: "2026-11-15",
    });
    return { ownerMember, movement };
  }

  it("lets any active member edit and soft-delete another member's movement", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      // The account accepts the invitation: that is what makes it active.
      await acceptInvitation(deps(c), luis, group.id);
      const { ownerMember, movement } = await movementByOwner(c, owner.id, group.id);
      expect(ownerMember.user_id).toBe(owner.id);

      // Luis is neither the movement's author nor the group creator.
      await updateMovement(deps(c), luis, group.id, movement.id, {
        kind: "expense",
        amount_minor: 2000,
        paid_by: ownerMember.id,
        participants: [{ memberId: ownerMember.id }],
        description: "Cena familiar",
        occurred_on: "2026-11-15",
      });
      const { rows } = await query(
        c,
        "select description, amount_minor, updated_by from module_owe_no.owe_no_movements where id = $1",
        [movement.id],
      );
      expect(rows[0]).toMatchObject({
        description: "Cena familiar",
        amount_minor: "2000",
        updated_by: luis,
      });

      // The kind of an existing movement never changes, whoever edits it.
      await updateMovement(deps(c), luis, group.id, movement.id, {
        kind: "settlement",
        amount_minor: 2000,
        paid_by: ownerMember.id,
        participants: [{ memberId: ownerMember.id }],
        description: "Cena familiar",
        occurred_on: "2026-11-15",
      });
      const { rows: kindRows } = await query(
        c,
        "select kind from module_owe_no.owe_no_movements where id = $1",
        [movement.id],
      );
      expect(kindRows[0]).toMatchObject({ kind: "expense" });

      await deleteMovement(deps(c), luis, group.id, movement.id);
      const { rows: deleted } = await query(
        c,
        "select deleted_by from module_owe_no.owe_no_movements where id = $1",
        [movement.id],
      );
      expect(deleted[0]).toMatchObject({ deleted_by: luis });
      const listed = await listMovements(deps(c), owner.id, group.id);
      expect(listed.find((row) => row.id === movement.id)).toBeUndefined();
    });
  });

  it("refuses invited, blocked and non-member accounts editing or deleting a movement", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const invited = await other(c, "Invited");
      await addMember(deps(c), owner.id, group.id, {
        displayName: "Invited",
        inviteeId: invited,
      });
      const blocked = await other(c, "Blocked");
      const blockedMember = await addMember(deps(c), owner.id, group.id, {
        displayName: "Blocked",
        inviteeId: blocked,
      });
      await acceptInvitation(deps(c), blocked, group.id);
      const stranger = await other(c, "Stranger");
      const { ownerMember, movement } = await movementByOwner(c, owner.id, group.id);
      await blockMember(deps(c), owner.id, group.id, blockedMember.id);

      const input = {
        kind: "expense" as const,
        amount_minor: 1500,
        paid_by: ownerMember.id,
        participants: [{ memberId: ownerMember.id }],
        description: "Otra cena",
        occurred_on: "2026-11-15",
      };
      for (const caller of [invited, blocked]) {
        await expect(
          updateMovement(deps(c), caller, group.id, movement.id, input),
        ).rejects.toMatchObject({ code: "forbidden" });
        await expect(deleteMovement(deps(c), caller, group.id, movement.id)).rejects.toMatchObject({
          code: "forbidden",
        });
      }
      // A non-member gets the uniform not_found that never leaks the group.
      await expect(
        updateMovement(deps(c), stranger, group.id, movement.id, input),
      ).rejects.toMatchObject({ code: "not_found" });
      await expect(deleteMovement(deps(c), stranger, group.id, movement.id)).rejects.toMatchObject({
        code: "not_found",
      });

      const { rows } = await query(
        c,
        "select description, deleted_at from module_owe_no.owe_no_movements where id = $1",
        [movement.id],
      );
      expect(rows[0]).toMatchObject({ description: "Cena", deleted_at: null });
    });
  });

  it("keeps an archived group read-only for movement edits", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      await acceptInvitation(deps(c), luis, group.id);
      const { ownerMember, movement } = await movementByOwner(c, owner.id, group.id);
      await query(c, "update module_owe_no.owe_no_groups set archived_at = now() where id = $1", [
        group.id,
      ]);

      await expect(
        updateMovement(deps(c), luis, group.id, movement.id, {
          kind: "expense",
          amount_minor: 1500,
          paid_by: ownerMember.id,
          participants: [{ memberId: ownerMember.id }],
          description: "Cena",
          occurred_on: "2026-11-15",
        }),
      ).rejects.toMatchObject({ code: "conflict", details: { code: "group_archived" } });
      await expect(deleteMovement(deps(c), luis, group.id, movement.id)).rejects.toMatchObject({
        code: "conflict",
        details: { code: "group_archived" },
      });
    });
  });
});

describe("owe-no categories (1.6.0)", () => {
  it("seeds the defaults in the group's language and manages them", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const seeded = await listCategories(deps(c), owner.id, group.id);
      expect(seeded.length).toBe(6);

      const spanish = await createGroup(deps(c), owner.id, {
        name: "Casa ES",
        currency: "EUR",
        locale: "es",
      });
      const names = (await listCategories(deps(c), owner.id, spanish.id)).map((row) => row.name);
      expect(names).toContain("Comida");

      const created = await createCategory(deps(c), owner.id, group.id, "  Comida  ");
      expect(created.name).toBe("Comida");
      await expect(
        createCategory(deps(c), owner.id, group.id, "comida"),
      ).rejects.toMatchObject({ code: "conflict", details: { code: "category_exists" } });

      const renamed = await renameCategory(deps(c), owner.id, group.id, created.id, "Restaurantes");
      expect(renamed.name).toBe("Restaurantes");

      const archived = await archiveCategory(deps(c), owner.id, group.id, created.id, true);
      expect(archived.archived).toBe(true);
      const listed = await listCategories(deps(c), owner.id, group.id);
      expect(listed.find((row) => row.id === created.id)?.archived).toBe(true);
    });
  });
});

describe("owe-no payer outside the split (D17)", () => {
  it("credits the payer the whole amount and charges only the participants", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const guest = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      // The account accepts the invitation: that is what makes it active.
      await acceptInvitation(deps(c), luis, group.id);
      const me = await addMember(deps(c), owner.id, group.id, { displayName: "Ana" });
      // Ana pays, only Luis takes part: it is a loan, not her own expense.
      const movement = await createMovementForGroup(deps(c), owner.id, group.id, {
        kind: "expense",
        amount_minor: 900,
        paid_by: String(me.id),
        participants: [{ memberId: String(guest.id), amount_minor: 900 }],
        description: "Regalo",
        occurred_on: "2026-11-15",
      });
      expect(movement.id).toBeTruthy();
      const balances = await groupBalances(deps(c), group.id);
      expect(balances.get(String(me.id))).toBe(900);
      expect(balances.get(String(guest.id))).toBe(-900);
    });
  });
});

describe("owe-no isolation (security)", () => {
  it("refuses a movement that names a member of another group", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const mine = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      // The account accepts the invitation: that is what makes it active.
      await acceptInvitation(deps(c), luis, group.id);
      const otherGroup = await createGroup(deps(c), owner.id, { name: "Viaje", currency: "EUR" });
      await expect(
        createMovementForGroup(deps(c), owner.id, otherGroup.id, {
          kind: "expense",
          amount_minor: 1000,
          paid_by: mine.id,
          participants: [{ memberId: mine.id, amount_minor: 1000 }],
          description: "Cena",
          occurred_on: "2026-11-15",
        }),
      ).rejects.toMatchObject({ code: "validation_failed" });
    });
  });

  it("hides the census from a member who left", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      await addMember(deps(c), owner.id, group.id, { displayName: "Luis", inviteeId: luis });
      await acceptInvitation(deps(c), luis, group.id);
      await leaveGroup(deps(c), luis, group.id);
      await expect(listMembers(deps(c), luis, group.id)).rejects.toMatchObject({
        code: "not_found",
      });
    });
  });

  it("refuses to link a name to a blocked account", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      // The account accepts the invitation: that is what makes it active.
      await acceptInvitation(deps(c), luis, group.id);
      await blockMember(deps(c), owner.id, group.id, member.id);
      const fake = await addMember(deps(c), owner.id, group.id, { displayName: "Luis" });
      await expect(
        linkMemberAsCreator(deps(c), owner.id, group.id, fake.id, luis),
      ).rejects.toMatchObject({ code: "conflict", details: { code: "member_blocked" } });
    });
  });
});

describe("owe-no member lifecycle", () => {
  it("lets a member leave with a zero balance", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      await c.query("update module_owe_no.owe_no_members set state = 'active' where id = $1", [
        member.id,
      ]);
      await leaveGroup(deps(c), luis, group.id);
      const members = await listMembers(deps(c), owner.id, group.id);
      expect(members.find((row) => row.id === member.id)?.state).toBe("left");
    });
  });

  it("refuses to leave with a pending balance", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      await c.query(
        `insert into module_owe_no.owe_no_movements
           (group_id, kind, description, amount_minor, currency, paid_by_member_id, occurred_on, created_by)
         select $1, 'expense', 'Cena', 1000, 'EUR', m.id, current_date, $2
           from module_owe_no.owe_no_members m where m.group_id = $1 and m.user_id = $2`,
        [group.id, owner.id],
      );
      await expect(leaveGroup(deps(c), owner.id, group.id)).rejects.toMatchObject({
        code: "conflict",
        details: { code: "member_has_balance" },
      });
    });
  });

  it("hands the group to another account when the creator leaves", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      await c.query("update module_owe_no.owe_no_members set state = 'active' where id = $1", [
        member.id,
      ]);
      await leaveGroup(deps(c), owner.id, group.id);
      const { rows } = await query(c, "select created_by from module_owe_no.owe_no_groups where id = $1", [
        group.id,
      ]);
      expect(rows[0].created_by).toBe(luis);
    });
  });

  it("cancels an invitation (invited member, zero balance)", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      expect(member.state).toBe("invited");
      await removeMember(deps(c), owner.id, group.id, member.id);
      const listed = await listMembers(deps(c), owner.id, group.id);
      expect(listed.find((row) => row.id === member.id)).toBeUndefined();
    });
  });

  it("removes a member with zero balance and never the last one", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const fictitious = await addMember(deps(c), owner.id, group.id, { displayName: "Marta" });
      await c.query("update module_owe_no.owe_no_members set state = 'active' where id = $1", [
        fictitious.id,
      ]);
      await removeMember(deps(c), owner.id, group.id, fictitious.id);
      await expect(removeMember(deps(c), owner.id, group.id, fictitious.id)).rejects.toMatchObject({
        code: "not_found",
      });
      const { rows } = await query(
        c,
        "select id from module_owe_no.owe_no_members where group_id = $1 and state = 'active'",
        [group.id],
      );
      await expect(removeMember(deps(c), owner.id, group.id, String(rows[0].id))).rejects.toMatchObject({
        code: "conflict",
        details: { code: "cannot_remove_self" },
      });
    });
  });

  it("blocks and unblocks an account, refusing it while blocked", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      await c.query("update module_owe_no.owe_no_members set state = 'active' where id = $1", [
        member.id,
      ]);
      await blockMember(deps(c), owner.id, group.id, member.id);
      expect(await groupBalances(deps(c), group.id)).toBeTruthy();
      await expect(
        addMember(deps(c), owner.id, group.id, { displayName: "Luis", inviteeId: luis }),
      ).rejects.toMatchObject({ code: "conflict", details: { code: "member_blocked" } });
      await unblockMember(deps(c), owner.id, group.id, member.id);
      await expect(
        addMember(deps(c), owner.id, group.id, { displayName: "Luis", inviteeId: luis }),
      ).resolves.toMatchObject({ state: "invited" });
    });
  });
});

describe("owe-no invited account (owner's ruling)", () => {
  it("adds a real account as invited, chargeable, and active once it accepts", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      expect(member.state).toBe("invited");
      const ownerMember = (await listMembers(deps(c), owner.id, group.id)).find(
        (row) => row.user_id === owner.id,
      )!;
      // It behaves like a fictitious member: the creator can charge it.
      await createMovementForGroup(deps(c), owner.id, group.id, {
        kind: "expense",
        description: "Cena",
        amount_minor: 1000,
        occurred_on: "2026-05-10",
        paid_by: ownerMember.id,
        participants: [
          { memberId: ownerMember.id, amount_minor: 500 },
          { memberId: member.id, amount_minor: 500 },
        ],
      });
      await acceptInvitation(deps(c), luis, group.id);
      const listed = await listMembers(deps(c), owner.id, group.id);
      expect(listed.find((row) => row.id === member.id)?.state).toBe("active");
      // The balance travelled with the account instead of starting over.
      const balances = await groupBalances(deps(c), group.id);
      expect(balances.get(member.id)).toBe(-500);
    });
  });
});

describe("owe-no removal with a pending balance (D29)", () => {
  it("turns the account into a fictitious member when mode=ghost", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      // The account accepts the invitation: that is what makes it active.
      await acceptInvitation(deps(c), luis, group.id);
      const { rows: ownerMember } = await query(
        c,
        "select id from module_owe_no.owe_no_members where group_id = $1 and user_id = $2",
        [group.id, owner.id],
      );
      await c.query(
        `insert into module_owe_no.owe_no_movements
           (group_id, kind, description, amount_minor, currency, paid_by_member_id, occurred_on, created_by)
         values ($1, 'expense', 'Cena', 500, 'EUR', $2, current_date, $3)`,
        [group.id, ownerMember[0].id, owner.id],
      );
      await c.query(
        `insert into module_owe_no.owe_no_movement_shares (movement_id, member_id, amount_minor)
         select id, $2, 500 from module_owe_no.owe_no_movements where group_id = $1`,
        [group.id, member.id],
      );
      await removeMember(deps(c), owner.id, group.id, member.id, "ghost");
      const { rows } = await query(
        c,
        "select user_id, state from module_owe_no.owe_no_members where id = $1",
        [member.id],
      );
      expect(rows[0]).toMatchObject({ user_id: null, state: "active" });
      // Revoking access never deletes the history: the account stops seeing
      // the group, while the movement it took part in stays in the group.
      const visible = await listGroups(deps(c), luis);
      expect(visible.find((row) => row.id === group.id)).toBeUndefined();
      const history = await listMovements(deps(c), owner.id, group.id);
      expect(history).toHaveLength(1);
    });
  });
});

describe("owe-no invitation decline", () => {
  it("marks the invitation as left and cannot be declined twice", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const luis = await other(c, "Luis");
      const member = await addMember(deps(c), owner.id, group.id, {
        displayName: "Luis",
        inviteeId: luis,
      });
      await declineInvitation(deps(c), luis, group.id);
      const { rows } = await query(
        c,
        "select state from module_owe_no.owe_no_members where id = $1",
        [member.id],
      );
      expect(rows[0].state).toBe("left");
      await expect(declineInvitation(deps(c), luis, group.id)).rejects.toMatchObject({
        code: "conflict",
      });
    });
  });
});

describe("owe-no idempotency", () => {
  it("answers the same movement when the client retries with its key", async () => {
    await inRollback(async (c) => {
      const { group, owner } = await setup(c);
      const me = (await listMembers(deps(c), owner.id, group.id)).find(
        (row) => row.user_id === owner.id,
      )!;
      const input = {
        kind: "expense" as const,
        description: "Cena",
        amount_minor: 1500,
        occurred_on: "2026-05-10",
        paid_by: me.id,
        participants: [{ memberId: me.id, amount_minor: 1500 }],
      };

      const first = await createMovementForGroup(deps(c), owner.id, group.id, input, "retry-1");
      const again = await createMovementForGroup(deps(c), owner.id, group.id, input, "retry-1");
      expect(again.id).toBe(first.id);
      const { rows } = await query(
        c,
        "select count(*)::int as n from module_owe_no.owe_no_movements where group_id = $1",
        [group.id],
      );
      expect(rows[0].n).toBe(1);

      // A different body under a used key is a client bug, not a silent replay.
      await expect(
        createMovementForGroup(
          deps(c),
          owner.id,
          group.id,
          { ...input, amount_minor: 9900, participants: [{ memberId: me.id, amount_minor: 9900 }] },
          "retry-1",
        ),
      ).rejects.toMatchObject({ details: { code: "idempotency_key_reused" } });
    });
  });
});
