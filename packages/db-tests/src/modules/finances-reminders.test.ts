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
import { runModuleJobNow } from "@027apps/core/modules/jobs.js";
import { updateModuleSetting } from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../finances");
const email = (name: string) =>
  `finances-reminders-${name}-${Date.now()}-${Math.random()}@test.local`;

type Notice = {
  type: string;
  target: string;
  subject_id: string;
  resource: Record<string, unknown>;
  notify: string[];
};

type ReminderResult = { month?: string; sent: number; notices: Notice[]; disabled?: boolean };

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

function moduleDeps(c: ClientBase): ModulesDeps {
  const db = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  return {
    db,
    withTransaction: async <T,>(fn: (tx: typeof db) => Promise<T>): Promise<T> => {
      await c.query("savepoint module_op");
      try {
        const result = await fn(db);
        await c.query("release savepoint module_op");
        return result;
      } catch (error) {
        await c.query("rollback to savepoint module_op");
        throw error;
      }
    },
    moduleRoot: () => ROOT,
    readFile: (path) => readFile(path, "utf8"),
  };
}

async function session(
  c: ClientBase,
  role: "super_admin" | "admin" | "user",
  name: string,
): Promise<Caller & { kind: "session" }> {
  const { id } = await createTestUser(c, { email: email(name), role });
  return { kind: "session", userId: id, role };
}

/** Installs the real Finances package inside the rollback transaction. */
async function installFinances(c: ClientBase): Promise<Caller> {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin", "root");
  const superAdmin = await session(c, "super_admin", "super");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'finances'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), { ...superAdmin }, "finances", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "finances");
  return admin;
}

interface Fixture {
  accountId: string;
  bankId: string;
  ownerId: string;
  memberId: string;
  viewerId: string;
}

async function groupWithBank(
  c: ClientBase,
  options: {
    name: string;
    bankName: string;
    bankArchived?: boolean;
    accountArchived?: boolean;
    reminderEnabled?: boolean;
    owners?: string[];
    members?: string[];
    viewers?: string[];
    imports?: { start: string; end: string }[];
  },
): Promise<Fixture> {
  const owner = options.owners?.[0] ?? (await createTestUser(c, { email: email("owner") })).id;
  const member = options.members?.[0] ?? (await createTestUser(c, { email: email("member") })).id;
  const viewer = options.viewers?.[0] ?? (await createTestUser(c, { email: email("viewer") })).id;
  const { rows: accounts } = await query(
    c,
    `insert into module_finances.accounts (name, base_currency, created_by, archived_at)
     values ($1, 'EUR', $2, $3::timestamptz)
     returning id`,
    [options.name, owner, options.accountArchived ? "2026-12-01T00:00:00Z" : null],
  );
  const accountId = String(accounts[0]!.id);
  const members = options.owners ?? [owner];
  for (const userId of members) {
    await query(
      c,
      `insert into module_finances.members (account_id, user_id, role, state, joined_at)
       values ($1, $2, 'owner', 'active', now())`,
      [accountId, userId],
    );
  }
  for (const userId of options.members ?? [member]) {
    await query(
      c,
      `insert into module_finances.members (account_id, user_id, role, state, joined_at)
       values ($1, $2, 'member', 'active', now())`,
      [accountId, userId],
    );
  }
  for (const userId of options.viewers ?? [viewer]) {
    await query(
      c,
      `insert into module_finances.members (account_id, user_id, role, state, joined_at)
       values ($1, $2, 'viewer', 'active', now())`,
      [accountId, userId],
    );
  }
  const { rows: banks } = await query(
    c,
    `insert into module_finances.bank_accounts
       (account_id, name, kind, currency, archived_at, statement_reminder_enabled)
     values ($1, $2, 'checking', 'EUR', $3::timestamptz, $4)
     returning id`,
    [
      accountId,
      options.bankName,
      options.bankArchived ? "2026-12-01T00:00:00Z" : null,
      options.reminderEnabled ?? true,
    ],
  );
  const bankId = String(banks[0]!.id);
  for (const period of options.imports ?? []) {
    await query(
      c,
      `insert into module_finances.imports
         (account_id, bank_account_id, period_start, period_end, currency,
          movements_created, movements_skipped, checksum_ok, created_by)
       values ($1, $2, $3::date, $4::date, 'EUR', 1, 0, true, $5)`,
      [accountId, bankId, period.start, period.end, owner],
    );
  }
  return { accountId, bankId, ownerId: owner, memberId: member, viewerId: viewer };
}

async function remindersAt(
  c: ClientBase,
  at: string,
  days: number,
  timeZone = "UTC",
): Promise<ReminderResult> {
  // The Core dispatcher puts the module schema on the search path before
  // calling a module function; the function body relies on it like the rest.
  await c.query("set local search_path = module_finances");
  const { rows } = await query(
    c,
    "select statement_reminders_at($1::timestamptz, $2::int, $3::text) as result",
    [at, days, timeZone],
  );
  return rows[0]!.result as ReminderResult;
}

const OLD_IMPORT = [{ start: "2026-09-01", end: "2026-09-30" }];

describe("finances statement reminders", () => {
  it("fires on day N when the previous month is missing and never duplicates", async () => {
    await inRollback(async (c) => {
      await installFinances(c);
      const { accountId, bankId, ownerId, memberId, viewerId } = await groupWithBank(c, {
        name: "Familia",
        bankName: "Nómina",
        imports: OLD_IMPORT,
      });

      // Previous month is November 2026; Nov 30 + 14 = Dec 14.
      const before = await remindersAt(c, "2026-12-13T12:00:00Z", 14);
      expect(before).toMatchObject({ month: "2026-11", sent: 0, notices: [] });

      const result = await remindersAt(c, "2026-12-14T12:00:00Z", 14);
      expect(result.month).toBe("2026-11");
      expect(result.sent).toBe(1);
      expect(result.notices).toHaveLength(1);
      expect(result.notices[0]).toEqual({
        type: "finances.statement_missing",
        target: "user",
        subject_id: ownerId,
        notify: ["push"],
        resource: {
          bank_account_id: bankId,
          bank_account_name: "Nómina",
          description: "Nómina",
          group_id: accountId,
          group_name: "Familia",
          month: "2026-11",
          actor_id: null,
          actor_name: "",
        },
      });
      expect(result.notices[0]!.subject_id).not.toBe(memberId);
      expect(result.notices[0]!.subject_id).not.toBe(viewerId);

      // Same month later: the log row claims it once.
      expect(await remindersAt(c, "2026-12-15T00:00:00Z", 14)).toMatchObject({
        sent: 0,
        notices: [],
      });
      expect(await remindersAt(c, "2026-12-31T23:59:00Z", 14)).toMatchObject({
        sent: 0,
        notices: [],
      });
      const { rows: log } = await query(
        c,
        "select bank_account_id, to_char(month, 'YYYY-MM-DD') as month from module_finances.statement_reminder_log",
      );
      expect(log).toEqual([{ bank_account_id: bankId, month: "2026-11-01" }]);
    });
  });

  it("notifies every active owner and never members or viewers", async () => {
    await inRollback(async (c) => {
      await installFinances(c);
      const ownerA = (await createTestUser(c, { email: email("owner-a") })).id;
      const ownerB = (await createTestUser(c, { email: email("owner-b") })).id;
      const fixture = await groupWithBank(c, {
        name: "Compartida",
        bankName: "Cuenta",
        owners: [ownerA, ownerB],
        imports: OLD_IMPORT,
      });
      const result = await remindersAt(c, "2026-12-14T12:00:00Z", 14);
      expect(result.sent).toBe(1);
      expect(result.notices.map((notice) => notice.subject_id).sort()).toEqual(
        [ownerA, ownerB].sort(),
      );
      expect(result.notices.some((notice) => notice.subject_id === fixture.memberId)).toBe(false);
      expect(result.notices.some((notice) => notice.subject_id === fixture.viewerId)).toBe(false);
    });
  });

  it("does not fire when an import covers the previous month, including spanning periods", async () => {
    await inRollback(async (c) => {
      await installFinances(c);
      const covered = await groupWithBank(c, {
        name: "Cubierto",
        bankName: "Exacto",
        imports: [{ start: "2026-11-01", end: "2026-11-30" }],
      });
      const spanning = await groupWithBank(c, {
        name: "Cubierto también",
        bankName: "Cruce",
        imports: [{ start: "2026-10-15", end: "2026-12-15" }],
      });
      const partial = await groupWithBank(c, {
        name: "Parcial",
        bankName: "Medio",
        imports: [{ start: "2026-11-05", end: "2026-12-10" }],
      });
      const previous = await groupWithBank(c, {
        name: "Solo anterior",
        bankName: "Viejo",
        imports: [{ start: "2026-10-01", end: "2026-10-31" }],
      });
      const result = await remindersAt(c, "2026-12-20T12:00:00Z", 14);
      const notified = result.notices.map((notice) => notice.resource.bank_account_id);
      expect(notified).toContain(partial.bankId);
      expect(notified).toContain(previous.bankId);
      expect(notified).not.toContain(covered.bankId);
      expect(notified).not.toContain(spanning.bankId);
      expect(result.notices.every((notice) => notice.resource.month === "2026-11")).toBe(true);
    });
  });

  it("skips no history, disabled, archived and ownerless groups", async () => {
    await inRollback(async (c) => {
      await installFinances(c);
      await groupWithBank(c, { name: "Sin historial", bankName: "Nueva", imports: [] });
      await groupWithBank(c, {
        name: "Desactivada",
        bankName: "Apagada",
        reminderEnabled: false,
        imports: OLD_IMPORT,
      });
      await groupWithBank(c, {
        name: "Banco archivado",
        bankName: "Archivado",
        bankArchived: true,
        imports: OLD_IMPORT,
      });
      await groupWithBank(c, {
        name: "Grupo archivado",
        bankName: "Viejo",
        accountArchived: true,
        imports: OLD_IMPORT,
      });
      // No active owner: only a member, which cannot receive the notice.
      const owner = (await createTestUser(c, { email: email("member-only-owner") })).id;
      const { rows: accounts } = await query(
        c,
        `insert into module_finances.accounts (name, base_currency, created_by)
         values ('Huérfano', 'EUR', $1) returning id`,
        [owner],
      );
      const orphan = String(accounts[0]!.id);
      const member = (await createTestUser(c, { email: email("member-only") })).id;
      await query(
        c,
        `insert into module_finances.members (account_id, user_id, role, state, joined_at)
         values ($1, $2, 'member', 'active', now())`,
        [orphan, member],
      );
      await query(
        c,
        `insert into module_finances.bank_accounts (account_id, name, kind, currency)
         values ($1, 'Sin dueño', 'checking', 'EUR')`,
        [orphan],
      );
      const { rows: orphanBank } = await query(
        c,
        "select id from module_finances.bank_accounts where account_id = $1",
        [orphan],
      );
      await query(
        c,
        `insert into module_finances.imports
           (account_id, bank_account_id, period_start, period_end, currency,
            movements_created, movements_skipped, checksum_ok)
         values ($1, $2, '2026-09-01', '2026-09-30', 'EUR', 1, 0, true)`,
        [orphan, String(orphanBank[0]!.id)],
      );
      const active = await groupWithBank(c, {
        name: "Activo",
        bankName: "Vigente",
        imports: OLD_IMPORT,
      });
      const result = await remindersAt(c, "2026-12-14T12:00:00Z", 14);
      expect(result.sent).toBe(1);
      expect(result.notices).toHaveLength(1);
      expect(result.notices[0]!.resource.bank_account_id).toBe(active.bankId);
      const { rows: log } = await query(
        c,
        "select bank_account_id from module_finances.statement_reminder_log",
      );
      expect(log.map((row) => row.bank_account_id)).toEqual([active.bankId]);
    });
  });

  it("honours N changes and falls back to 14 for out-of-range values", async () => {
    await inRollback(async (c) => {
      const admin = await installFinances(c);
      const { bankId } = await groupWithBank(c, {
        name: "Familia",
        bankName: "Nómina",
        imports: OLD_IMPORT,
      });
      // The module settings API rejects N outside 1..31 and stores valid ones.
      await expect(
        updateModuleSetting(
          moduleDeps(c),
          admin,
          "finances",
          { key: "statement_reminder_days", value: 0 },
          { type: "int", min: 1, max: 31 },
        ),
      ).rejects.toMatchObject({ code: "validation_failed" });
      await expect(
        updateModuleSetting(
          moduleDeps(c),
          admin,
          "finances",
          { key: "statement_reminder_days", value: 32 },
          { type: "int", min: 1, max: 31 },
        ),
      ).rejects.toMatchObject({ code: "validation_failed" });
      const saved = await updateModuleSetting(
        moduleDeps(c),
        admin,
        "finances",
        { key: "statement_reminder_days", value: 10 },
        { type: "int", min: 1, max: 31 },
      );
      expect(saved.value).toBe(10);
      // Nov 30 + 10 = Dec 10. With N=14 nothing fires yet; with N=10 it fires.
      expect(await remindersAt(c, "2026-12-10T12:00:00Z", 14)).toMatchObject({ sent: 0 });
      expect(await remindersAt(c, "2026-12-10T12:00:00Z", 10)).toMatchObject({
        sent: 1,
        month: "2026-11",
      });
      await query(c, "delete from module_finances.statement_reminder_log where bank_account_id = $1", [
        bankId,
      ]);

      // 0 and 32 are invalid and behave as the default 14: not on day 13, yes on day 14.
      expect(await remindersAt(c, "2026-12-13T12:00:00Z", 0)).toMatchObject({ sent: 0 });
      expect(await remindersAt(c, "2026-12-13T12:00:00Z", 32)).toMatchObject({ sent: 0 });
      expect(await remindersAt(c, "2026-12-14T12:00:00Z", 0)).toMatchObject({ sent: 1 });
      await query(c, "delete from module_finances.statement_reminder_log where bank_account_id = $1", [
        bankId,
      ]);
      expect(await remindersAt(c, "2026-12-14T12:00:00Z", 32)).toMatchObject({ sent: 1 });
    });
  });

  it("resolves day N and the previous month in the instance time zone", async () => {
    await inRollback(async (c) => {
      await installFinances(c);
      const { bankId } = await groupWithBank(c, {
        name: "Familia",
        bankName: "Nómina",
        imports: OLD_IMPORT,
      });
      // 2026-12-14T23:30Z is Dec 14 23:30 UTC, but Dec 15 00:30 in Europe/Madrid.
      expect(await remindersAt(c, "2026-12-14T23:30:00Z", 15, "UTC")).toMatchObject({ sent: 0 });
      expect(await remindersAt(c, "2026-12-14T23:30:00Z", 15, "Europe/Madrid")).toMatchObject({
        sent: 1,
        month: "2026-11",
      });
      await query(c, "delete from module_finances.statement_reminder_log where bank_account_id = $1", [
        bankId,
      ]);

      // Year boundary: 2026-12-31T23:30Z is still December in UTC, already January in Madrid.
      expect(await remindersAt(c, "2026-12-31T23:30:00Z", 1, "UTC")).toMatchObject({
        month: "2026-11",
        sent: 1,
      });
      await query(c, "delete from module_finances.statement_reminder_log where bank_account_id = $1", [
        bankId,
      ]);
      expect(await remindersAt(c, "2026-12-31T23:30:00Z", 1, "Europe/Madrid")).toMatchObject({
        month: "2026-12",
        sent: 1,
      });
    });
  });

  it("dispatcher passes module settings and timezone and enqueues the push notice once", async () => {
    await inRollback(async (c) => {
      await installFinances(c);
      const { accountId, bankId, ownerId } = await groupWithBank(c, {
        name: "Familia",
        bankName: "Nómina",
        imports: [{ start: "2020-01-01", end: "2020-01-31" }],
      });
      // N=1 is always due on any day of the month; the timezone is read too.
      await query(
        c,
        "update public.settings set value = '1'::jsonb where key = 'finances.statement_reminder_days'",
      );
      await query(
        c,
        "update public.settings set value = '\"UTC\"'::jsonb where key = 'localization.timezone'",
      );

      const first = await runModuleJobNow(
        moduleDeps(c),
        "finances",
        "statement_reminders",
        new Date(),
      );
      expect(first.status).toBe("ok");
      const { rows: outbox } = await query(
        c,
        `select module_key, type, target, subject_id, resource, notify
           from public.event_outbox
          where type = 'finances.statement_missing'
          order by created_at asc`,
      );
      expect(outbox).toHaveLength(1);
      expect(outbox[0]).toMatchObject({
        module_key: "finances",
        type: "finances.statement_missing",
        target: "user",
        subject_id: ownerId,
        notify: ["push"],
        resource: {
          bank_account_id: bankId,
          group_id: accountId,
          bank_account_name: "Nómina",
          group_name: "Familia",
          description: "Nómina",
        },
      });

      // A second run in the same month sends nothing new.
      const second = await runModuleJobNow(
        moduleDeps(c),
        "finances",
        "statement_reminders",
        new Date(Date.now() + 1000),
      );
      expect(second.status).toBe("ok");
      const { rows: afterSecond } = await query(
        c,
        "select count(*)::int as n from public.event_outbox where type = 'finances.statement_missing'",
      );
      expect(afterSecond[0]!.n).toBe(1);

      // Global switch off: a second bank with history stays silent.
      const other = await groupWithBank(c, {
        name: "Otra",
        bankName: "Ahorro",
        imports: [{ start: "2020-01-01", end: "2020-01-31" }],
      });
      await query(
        c,
        "update public.settings set value = 'false'::jsonb where key = 'finances.statement_reminder_enabled'",
      );
      const disabled = await runModuleJobNow(
        moduleDeps(c),
        "finances",
        "statement_reminders",
        new Date(Date.now() + 2000),
      );
      expect(disabled.status).toBe("ok");
      const { rows: whileOff } = await query(
        c,
        "select count(*)::int as n from public.event_outbox where type = 'finances.statement_missing'",
      );
      expect(whileOff[0]!.n).toBe(1);

      // Back on: the second bank fires and its notice names it.
      await query(
        c,
        "update public.settings set value = 'true'::jsonb where key = 'finances.statement_reminder_enabled'",
      );
      const enabled = await runModuleJobNow(
        moduleDeps(c),
        "finances",
        "statement_reminders",
        new Date(Date.now() + 3000),
      );
      expect(enabled.status).toBe("ok");
      const { rows: afterEnable } = await query(
        c,
        "select subject_id, resource from public.event_outbox where type = 'finances.statement_missing' order by created_at asc",
      );
      expect(afterEnable).toHaveLength(2);
      expect(afterEnable[1]).toMatchObject({
        subject_id: other.ownerId,
        resource: { bank_account_id: other.bankId },
      });
      const { rows: log } = await query(
        c,
        "select bank_account_id from module_finances.statement_reminder_log order by bank_account_id",
      );
      expect(log).toHaveLength(2);
    });
  });
});
