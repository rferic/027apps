import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { ClientBase } from "pg";
import { createTestUser, impersonate, query, withClient } from "../pg.js";
import {
  activateModule,
  installModule,
  uninstallModule,
  upgradeModule,
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  archiveDocument,
  cancelRenewal,
  createDocument,
  finishRenewal,
  listRenewalHistory,
  revealDocumentNumber,
  saveDocumentNumber,
  startRenewal,
} from "@027apps/papers/service.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";

/** Documents 1.1.0: renewal state machine, renewal cycles and their RLS. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../papers");
const email = (name: string) => `documents-renewals-${name}-${Date.now()}-${Math.random()}@test.local`;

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
  name: string = role,
): Promise<Caller & { kind: "session"; email: string }> {
  const address = email(name);
  const { id } = await createTestUser(c, { email: address, role });
  return { kind: "session", userId: id, role, email: address };
}

function documentsDeps(
  c: ClientBase,
  options: { now?: Date; timezone?: string } = {},
) {
  const db: QueryClient = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  let savepoints = 0;
  return {
    db,
    withTransaction: async <T,>(fn: (tx: QueryClient) => Promise<T>): Promise<T> => {
      const name = `documents_op_${++savepoints}`;
      await c.query(`savepoint ${name}`);
      try {
        const result = await fn(db);
        await c.query(`release savepoint ${name}`);
        return result;
      } catch (error) {
        await c.query(`rollback to savepoint ${name}`);
        throw error;
      }
    },
    now: () => options.now ?? new Date(),
    timezone: options.timezone,
  };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
  const admin = await session(c, "admin", "root");
  const superAdmin = await session(c, "super_admin", "super");
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = 'papers'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), { ...superAdmin }, "papers", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "papers");

  const ana = await session(c, "user", "ana");
  const luis = await session(c, "user", "luis");
  const { rows: docs } = await query(
    c,
    `insert into module_papers.papers
       (category_key, expires_on, state, owner_id, created_by)
     values
       ('personal.dni', '2034-01-02', 'pending', $1, $1),
       ('personal.passport', '2035-03-04', 'pending', $1, $1),
       ('vehicle.insurance', '2027-01-01', 'pending', $2, $2)
     returning id, category_key`,
    [ana.userId, luis.userId],
  );
  const docId = (category: string) =>
    String(docs.find((row) => row.category_key === category)!.id);
  return { manifest, admin, superAdmin, ana, luis, docId };
}

async function codeOf(run: () => Promise<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (error) {
    if (error instanceof DocumentsDomainError) return error.code;
    throw error;
  }
}

const NOW = new Date("2026-12-15T10:00:00.000Z");
const TODAY = "2026-12-15";

describe("documents renewals migration 1.1.0", () => {
  it("upgrades an installed 1.0.0 module to 1.1.0 keeping the existing documents", async () => {
    await inRollback(async (c) => {
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
      const admin = await session(c, "admin", "upgrade-root");
      const superAdmin = await session(c, "super_admin", "upgrade-super");
      const owner = await session(c, "user", "upgrade-owner");
      const { rows: installed } = await query(
        c,
        "select 1 from public.module_registry where key = 'papers'",
      );
      if (installed[0]) {
        await uninstallModule(moduleDeps(c), { ...superAdmin }, "papers", manifest, true);
      }
      const foundation = {
        ...manifest,
        version: "1.0.0",
        migrations: manifest.migrations.filter((migration: { version: string }) => migration.version === "1.0.0"),
      };
      await installModule(moduleDeps(c), admin, foundation);
      await activateModule(moduleDeps(c), admin, "papers");
      const { rows: holderRows } = await query(
        c,
        "insert into module_papers.paper_holders (display_name, user_id) values ('Ana', $1) returning id",
        [owner.userId],
      );
      const { rows: docRows } = await query(
        c,
        `insert into module_papers.papers (holder_id, category_key, expires_on)
         values ($1, 'personal.dni', '2034-01-02') returning id`,
        [holderRows[0]!.id],
      );
      expect(
        (
          await query(
            c,
            "select 1 from information_schema.tables where table_schema = 'module_papers' and table_name = 'paper_renewals'",
          )
        ).rows,
      ).toHaveLength(0);

      const upgraded = await upgradeModule(moduleDeps(c), admin, "papers", manifest);
      expect(upgraded.version).toBe("1.9.0");
      const { rows: kept } = await query(
        c,
        "select id, category_key from module_papers.papers",
      );
      expect(kept).toEqual([{ id: docRows[0]!.id, category_key: "personal.dni" }]);
      const started = await startRenewal(
        documentsDeps(c, { now: NOW, timezone: "UTC" }),
        owner.userId,
        String(docRows[0]!.id),
      );
      expect(started.document.state).toBe("in_progress");
      expect(started.cycle.expires_before).toBe("2034-01-02");
    });
  });

  it("creates paper_renewals with its constraints, index and RLS and cascades with the document", async () => {
    await inRollback(async (c) => {
      const { ana, luis, docId } = await setup(c);

      const { rows: columns } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_papers' and table_name = 'paper_renewals'
          order by ordinal_position`,
      );
      expect(columns.map((row) => row.column_name)).toEqual([
        "id",
        "document_id",
        "expires_before",
        "expires_after",
        "started_on",
        "finished_on",
        "actor_id",
        "created_at",
        "number_last4",
      ]);

      const { rows: indexes } = await query(
        c,
        `select indexname from pg_indexes
          where schemaname = 'module_papers' and tablename = 'paper_renewals'
          order by indexname`,
      );
      expect(indexes.map((row) => row.indexname)).toEqual([
        "paper_renewals_document_started",
        "paper_renewals_one_open",
        "paper_renewals_pkey",
      ]);

      const { rows: policies } = await query(
        c,
        `select policyname, cmd from pg_policies
          where schemaname = 'module_papers' and tablename = 'paper_renewals'`,
      );
      expect(policies).toEqual([{ policyname: "paper_renewals_read", cmd: "SELECT" }]);

      const { rows: rls } = await query(
        c,
        `select c.relrowsecurity as enabled
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'module_papers' and c.relname = 'paper_renewals'`,
      );
      expect(rls[0]!.enabled).toBe(true);

      // Constraints: an open cycle cannot carry the new expiry; a closed one
      // cannot end before it started or renew without advancing.
      const badCycles = [
        `insert into module_papers.paper_renewals
           (document_id, started_on, finished_on) values ($D, '2026-12-10', '2026-12-09')`,
        `insert into module_papers.paper_renewals
           (document_id, expires_before, expires_after, started_on) values ($D, '2026-01-01', '2027-01-01', '2026-12-10')`,
        `insert into module_papers.paper_renewals
           (document_id, expires_before, expires_after, started_on, finished_on)
           values ($D, '2026-01-01', '2026-01-01', '2026-12-10', '2026-12-10')`,
        `insert into module_papers.paper_renewals
           (document_id, expires_before, expires_after, started_on, finished_on)
           values ($D, '2027-01-01', '2026-01-01', '2026-12-10', '2026-12-10')`,
        `insert into module_papers.paper_renewals
           (document_id, started_on, number_last4) values ($D, '2026-12-10', '12345')`,
      ];
      for (const [index, sql] of badCycles.entries()) {
        await c.query(`savepoint bad_cycle_${index}`);
        await expect(c.query(sql.replace("$D", `'${docId("personal.dni")}'`)), sql).rejects.toThrow();
        await c.query(`rollback to savepoint bad_cycle_${index}`);
      }

      // Two open cycles for one document are refused.
      const { rows: cycle } = await query(
        c,
        `insert into module_papers.paper_renewals
           (document_id, expires_before, started_on, actor_id)
         values ($1, '2034-01-02', $2, $3) returning id`,
        [docId("personal.dni"), TODAY, ana.userId],
      );
      await c.query("savepoint duplicate_open_cycle");
      await expect(
        c.query(
          `insert into module_papers.paper_renewals
             (document_id, expires_before, started_on, actor_id)
           values ($1, '2034-01-02', $2, $3)`,
          [docId("personal.dni"), TODAY, ana.userId],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint duplicate_open_cycle");

      // RLS: a cycle is visible only to the owner of its document.
      await query(
        c,
        `insert into module_papers.paper_renewals
           (document_id, expires_before, started_on, actor_id)
         values ($1, '2027-01-01', $2, $3)`,
        [docId("vehicle.insurance"), TODAY, luis.userId],
      );
      await impersonate(c, ana.userId);
      const anaSees = (await query(c, "select id from module_papers.paper_renewals")).rows.map(
        (row) => String(row.id),
      );
      expect(anaSees).toEqual([String(cycle[0]!.id)]);
      await c.query("savepoint authenticated_write");
      await expect(
        c.query(
          "insert into module_papers.paper_renewals (document_id, started_on) values ($1, $2)",
          [docId("personal.dni"), TODAY],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint authenticated_write");
      const updated = await c.query(
        "update module_papers.paper_renewals set finished_on = $1 where id = $2",
        [TODAY, cycle[0]!.id],
      );
      expect(updated.rowCount).toBe(0);
      const deleted = await c.query("delete from module_papers.paper_renewals where id = $1", [
        cycle[0]!.id,
      ]);
      expect(deleted.rowCount).toBe(0);

      await c.query("reset role");
      await impersonate(c, luis.userId);
      const luisSees = (await query(c, "select id from module_papers.paper_renewals")).rows.map(
        (row) => String(row.id),
      );
      expect(luisSees).toHaveLength(1);
      expect(luisSees).not.toContain(String(cycle[0]!.id));
      await c.query("reset role");

      // Deleting the document cascades its cycles.
      await query(c, "delete from module_papers.papers where id = $1", [docId("personal.dni")]);
      expect(
        (
          await query(
            c,
            "select id from module_papers.paper_renewals where document_id = $1",
            [docId("personal.dni")],
          )
        ).rows,
      ).toHaveLength(0);
    });
  });
});

describe("documents renewal state machine service", () => {
  it("runs pending -> in_progress -> renewed -> in_progress -> pending keeping every cycle", async () => {
    await inRollback(async (c) => {
      const { ana, docId } = await setup(c);
      const deps = documentsDeps(c, { now: NOW, timezone: "UTC" });
      const id = docId("personal.dni");

      const started = await startRenewal(deps, ana.userId, id);
      expect(started.document).toMatchObject({ id, state: "in_progress", expires_on: "2034-01-02" });
      expect(started.cycle).toMatchObject({
        document_id: id,
        expires_before: "2034-01-02",
        expires_after: null,
        started_on: TODAY,
        finished_on: null,
        actor_id: ana.userId,
      });

      // Renewing to the same or an earlier date is a typo, not a renewal.
      expect(await codeOf(() => finishRenewal(deps, ana.userId, id, "2034-01-02"))).toBe(
        "expiry_not_advanced",
      );
      expect(await codeOf(() => finishRenewal(deps, ana.userId, id, "2034-01-01"))).toBe(
        "expiry_not_advanced",
      );
      expect(await codeOf(() => finishRenewal(deps, ana.userId, id, "2020-01-01"))).toBe(
        "expiry_not_advanced",
      );
      const afterRejected = await query(
        c,
        `select state, to_char(expires_on, 'YYYY-MM-DD') as expires_on from module_papers.papers where id = $1`,
        [id],
      );
      expect(afterRejected.rows[0]).toEqual({ state: "in_progress", expires_on: "2034-01-02" });
      const openAfterRejected = await listRenewalHistory(deps, ana.userId, id);
      expect(openAfterRejected).toHaveLength(1);
      expect(openAfterRejected[0]!.finished_on).toBeNull();

      const finished = await finishRenewal(deps, ana.userId, id, "2036-01-02");
      expect(finished.document).toMatchObject({
        id,
        state: "renewed",
        expires_on: "2036-01-02",
      });
      expect(finished.document.renewed_at).not.toBeNull();
      expect(finished.cycle).toMatchObject({
        id: started.cycle.id,
        expires_before: "2034-01-02",
        expires_after: "2036-01-02",
        started_on: TODAY,
        finished_on: TODAY,
      });

      const secondStart = await startRenewal(deps, ana.userId, id);
      expect(secondStart.document.state).toBe("in_progress");
      expect(secondStart.cycle).toMatchObject({
        document_id: id,
        expires_before: "2036-01-02",
        expires_after: null,
        started_on: TODAY,
        finished_on: null,
      });
      expect(secondStart.cycle.id).not.toBe(started.cycle.id);

      const cancelled = await cancelRenewal(deps, ana.userId, id);
      expect(cancelled.document.state).toBe("pending");
      expect(cancelled.cycle).toMatchObject({
        id: secondStart.cycle.id,
        expires_before: "2036-01-02",
        expires_after: null,
        finished_on: TODAY,
      });

      const history = await listRenewalHistory(deps, ana.userId, id);
      expect(history).toHaveLength(2);
      const first = history.find((cycle) => cycle.id === started.cycle.id);
      expect(first).toMatchObject({
        expires_before: "2034-01-02",
        expires_after: "2036-01-02",
        started_on: TODAY,
        finished_on: TODAY,
      });
      const second = history.find((cycle) => cycle.id === secondStart.cycle.id);
      expect(second).toMatchObject({
        expires_before: "2036-01-02",
        expires_after: null,
        finished_on: TODAY,
      });
    });
  });


  it("records number_last4 per cycle and keeps or replaces the number on finish", async () => {
    await inRollback(async (c) => {
      const { ana, docId } = await setup(c);
      const deps = documentsDeps(c, { now: NOW, timezone: "UTC" });
      const id = docId("personal.dni");

      // The DNI case: same number, new expiry. The cycle snapshots the kept last4.
      await saveDocumentNumber(deps, ana.userId, id, "12345678Z");
      const startedKeep = await startRenewal(deps, ana.userId, id);
      expect(startedKeep.cycle.number_last4).toBe("678Z");
      const finishedKeep = await finishRenewal(deps, ana.userId, id, "2040-01-02");
      expect(finishedKeep.document.number_last4).toBe("678Z");
      expect(finishedKeep.cycle.number_last4).toBe("678Z");
      expect(await revealDocumentNumber(deps, ana.userId, id)).toEqual({ number: "12345678Z" });

      // The card case: a replacement number updates paper_numbers and number_last4,
      // while the closed cycle keeps the old number's last4.
      const startedChange = await startRenewal(deps, ana.userId, id);
      expect(startedChange.cycle.number_last4).toBe("678Z");
      const finishedChange = await finishRenewal(
        deps,
        ana.userId,
        id,
        "2050-01-02",
        "4111 2222 3333 4444",
      );
      expect(finishedChange.document.number_last4).toBe("4444");
      expect(finishedChange.cycle.number_last4).toBe("678Z");
      expect(await revealDocumentNumber(deps, ana.userId, id)).toEqual({
        number: "4111 2222 3333 4444",
      });
      const history = await listRenewalHistory(deps, ana.userId, id);
      expect(history).toHaveLength(2);
      expect(history.map((cycle) => cycle.number_last4)).toEqual(["678Z", "678Z"]);
      expect(history.find((cycle) => cycle.expires_after === "2050-01-02")?.number_last4).toBe(
        "678Z",
      );
      expect(history.find((cycle) => cycle.expires_after === "2040-01-02")?.number_last4).toBe(
        "678Z",
      );

      // An omitted, null or blank number keeps the current one.
      await startRenewal(deps, ana.userId, id);
      const finishedBlank = await finishRenewal(deps, ana.userId, id, "2060-01-02", "   ");
      expect(finishedBlank.document.number_last4).toBe("4444");
      expect(finishedBlank.cycle.number_last4).toBe("4444");

      // An over-long number is rejected before the document changes.
      await startRenewal(deps, ana.userId, id);
      expect(
        await codeOf(() => finishRenewal(deps, ana.userId, id, "2070-01-02", "x".repeat(41))),
      ).toBe("validation_failed");
      const unchanged = await query(
        c,
        "select state, number_last4, to_char(expires_on, 'YYYY-MM-DD') as expires_on from module_papers.papers where id = $1",
        [id],
      );
      expect(unchanged.rows[0]).toEqual({
        state: "in_progress",
        number_last4: "4444",
        expires_on: "2060-01-02",
      });

      // A document without a number records null on the cycle and can gain one.
      const created = await createDocument(deps, ana.userId, {
        category_key: "personal.card",
        title: "Tarjeta",
        number: "5555 6666 7777 8888",
        expires_on: "2030-01-02",
      });
      const cardId = created.document.id;
      await startRenewal(deps, ana.userId, cardId);
      const firstCard = await finishRenewal(deps, ana.userId, cardId, "2040-01-02");
      expect(firstCard.document.number_last4).toBe("8888");
      expect(firstCard.cycle.number_last4).toBe("8888");

      const bare = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: "2030-01-02",
      });
      await startRenewal(deps, ana.userId, bare.document.id);
      const bareFinished = await finishRenewal(deps, ana.userId, bare.document.id, "2040-01-02");
      expect(bareFinished.document.number_last4).toBeNull();
      expect(bareFinished.cycle.number_last4).toBeNull();
    });
  });

  it("uses the instance timezone for the cycle dates", async () => {
    await inRollback(async (c) => {
      const { ana, docId } = await setup(c);
      await query(
        c,
        `update public.settings set value = '"Europe/Madrid"'::jsonb where key = 'localization.timezone'`,
      );
      const deps = documentsDeps(c, {
        now: new Date("2026-12-15T23:30:00.000Z"),
      });
      const started = await startRenewal(deps, ana.userId, docId("personal.dni"));
      expect(started.cycle.started_on).toBe("2026-12-16");
    });
  });

  it("rejects invalid transitions, archived documents and documents without expiry without touching state", async () => {
    await inRollback(async (c) => {
      const { ana, docId } = await setup(c);
      const deps = documentsDeps(c, { now: NOW, timezone: "UTC" });
      const pending = docId("personal.dni");

      expect(await codeOf(() => finishRenewal(deps, ana.userId, pending, "2040-01-01"))).toBe(
        "invalid_renewal_transition",
      );
      expect(await codeOf(() => cancelRenewal(deps, ana.userId, pending))).toBe(
        "invalid_renewal_transition",
      );

      // An in_progress document cannot start another cycle on top of the open one.
      await startRenewal(deps, ana.userId, pending);
      expect(await codeOf(() => startRenewal(deps, ana.userId, pending))).toBe(
        "invalid_renewal_transition",
      );
      await finishRenewal(deps, ana.userId, pending, "2036-01-02");
      expect(await codeOf(() => cancelRenewal(deps, ana.userId, pending))).toBe(
        "invalid_renewal_transition",
      );
      expect(await codeOf(() => finishRenewal(deps, ana.userId, pending, "2040-01-01"))).toBe(
        "invalid_renewal_transition",
      );
      const state = await query(
        c,
        "select state, to_char(expires_on, 'YYYY-MM-DD') as expires_on from module_papers.papers where id = $1",
        [pending],
      );
      expect(state.rows[0]).toEqual({ state: "renewed", expires_on: "2036-01-02" });
      expect(await listRenewalHistory(deps, ana.userId, pending)).toHaveLength(1);

      // Without an expiry date the document stays pending; no date is invented.
      const { rows: noExpiryRows } = await query(
        c,
        `insert into module_papers.papers (category_key, expires_on, state, owner_id)
         select 'home.deed', null, 'pending', owner_id from module_papers.papers where id = $1
         returning id`,
        [pending],
      );
      const noExpiry = String(noExpiryRows[0]!.id);
      expect(await codeOf(() => startRenewal(deps, ana.userId, noExpiry))).toBe(
        "invalid_renewal_transition",
      );
      const still = await query(
        c,
        "select state, to_char(expires_on, 'YYYY-MM-DD') as expires_on from module_papers.papers where id = $1",
        [noExpiry],
      );
      expect(still.rows[0]).toEqual({ state: "pending", expires_on: null });
      expect(await listRenewalHistory(deps, ana.userId, noExpiry)).toHaveLength(0);

      // Archive never changes state, blocks renewal actions while archived and
      // keeps the original archived_at if archived twice.
      const archived = await archiveDocument(deps, ana.userId, pending, true);
      expect(archived).toMatchObject({ id: pending, state: "renewed", archived: true });
      const { rows: stampRows } = await query(
        c,
        "select archived_at from module_papers.papers where id = $1",
        [pending],
      );
      const firstStamp = stampRows[0]!.archived_at;
      expect(await codeOf(() => startRenewal(deps, ana.userId, pending))).toBe("document_archived");
      const later = documentsDeps(c, {
        now: new Date("2026-12-20T10:00:00.000Z"),
        timezone: "UTC",
      });
      const archivedAgain = await archiveDocument(later, ana.userId, pending, true);
      expect(archivedAgain.state).toBe("renewed");
      const { rows: stampAgain } = await query(
        c,
        "select archived_at from module_papers.papers where id = $1",
        [pending],
      );
      expect(stampAgain[0]!.archived_at).toEqual(firstStamp);

      const unarchived = await archiveDocument(deps, ana.userId, pending, false);
      expect(unarchived).toMatchObject({ id: pending, state: "renewed", archived: false });
      const startedAgain = await startRenewal(deps, ana.userId, pending);
      expect(startedAgain.document.state).toBe("in_progress");
    });
  });

  it("keeps an expired document in its current state without an automatic transition", async () => {
    await inRollback(async (c) => {
      const { ana, docId } = await setup(c);
      const deps = documentsDeps(c, { now: NOW, timezone: "UTC" });
      const id = docId("personal.dni");
      await query(
        c,
        "update module_papers.papers set expires_on = '2020-01-01' where id = $1",
        [id],
      );
      // Reading or time passing never moves the state by itself.
      await listRenewalHistory(deps, ana.userId, id);
      const { rows } = await query(
        c,
        "select state from module_papers.papers where id = $1",
        [id],
      );
      expect(rows[0]!.state).toBe("pending");
      const started = await startRenewal(deps, ana.userId, id);
      expect(started.document.state).toBe("in_progress");
      const finished = await finishRenewal(deps, ana.userId, id, "2030-01-01");
      expect(finished.document.state).toBe("renewed");
      const { rows: later } = await query(
        c,
        "select state from module_papers.papers where id = $1",
        [id],
      );
      expect(later[0]!.state).toBe("renewed");
    });
  });
});
