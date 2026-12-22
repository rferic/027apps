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
import {
  registerEventLinkFactory,
  unregisterEventLinkFactory,
} from "@027apps/core/api/event-links.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  archiveDocument,
  createDocument,
  getDocumentSummary,
  revealDocumentNumber,
  saveDocumentNumber,
} from "@027apps/papers/service.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";

/** Documents task 07: number retention job, clean down and clean uninstall (K5). */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../papers");
const email = (name: string) => `documents-retention-${name}-${Date.now()}-${Math.random()}@test.local`;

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
function documentsDeps(c: ClientBase, now?: () => Date) {
  const db: QueryClient = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  let savepoints = 0;
  return {
    db,
    withTransaction: async <T,>(fn: (tx: QueryClient) => Promise<T>): Promise<T> => {
      const name = `documents_retention_${++savepoints}`;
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
    ...(now ? { now } : {}),
    timezone: "UTC",
  };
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

interface Setup {
  manifest: Record<string, unknown>;
  admin: Caller;
  superAdmin: Caller;
  ana: Caller & { kind: "session"; userId: string; email: string };
  holderId: string;
}

async function setup(c: ClientBase): Promise<Setup> {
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
  const { rows: holders } = await query(
    c,
    `insert into module_papers.paper_holders (display_name, user_id, owner_id, created_by)
     values ('Ana', $1, $1, $1) returning id`,
    [ana.userId],
  );
  return { manifest, admin, superAdmin, ana, holderId: String(holders[0]!.id) };
}

const DAY = 24 * 60 * 60 * 1000;

async function createArchivedWithNumber(
  c: ClientBase,
  setup: Setup,
  archivedAt: Date | null,
): Promise<{ id: string; number: string }> {
  const baseNow = new Date();
  const createDeps = documentsDeps(c, () => baseNow);
  const number = `RET-${Math.random().toString(36).slice(2, 6).toUpperCase()}-1234`;
  const created = await createDocument(createDeps, setup.ana.userId, {
    holder_id: setup.holderId,
    category_key: "personal.dni",
    expires_on: "2036-01-02",
  });
  await saveDocumentNumber(createDeps, setup.ana.userId, created.document.id, number);
  if (archivedAt !== null) {
    await archiveDocument(documentsDeps(c, () => archivedAt), setup.ana.userId, created.document.id, true);
  }
  return { id: created.document.id, number: number.toUpperCase() };
}

async function numberRow(c: ClientBase, documentId: string) {
  const { rows } = await query(
    c,
    `select n.number, d.number_last4, d.archived_at is not null as archived
       from module_papers.papers d
       left join module_papers.paper_numbers n on n.document_id = d.id
      where d.id = $1`,
    [documentId],
  );
  return rows[0];
}

describe("documents retention job", () => {
  it("purges archived numbers after 30 days keeping last4 and leaves live and recent numbers", async () => {
    await inRollback(async (c) => {
      const env = await setup(c);
      const { rows: clock } = await query(c, "select now() as at");
      const at = new Date(String(clock[0]!.at));

      const old = await createArchivedWithNumber(
        c,
        env,
        new Date(at.getTime() - 31 * DAY),
      );
      const boundary = await createArchivedWithNumber(
        c,
        env,
        new Date(at.getTime() - (30 * DAY + 60 * 1000)),
      );
      const recent = await createArchivedWithNumber(
        c,
        env,
        new Date(at.getTime() - (30 * DAY - 10 * 60 * 1000)),
      );
      const live = await createArchivedWithNumber(c, env, null);
      const unarchived = await createArchivedWithNumber(
        c,
        env,
        new Date(at.getTime() - 31 * DAY),
      );
      await archiveDocument(documentsDeps(c), env.ana.userId, unarchived.id, false);

      // The dispatcher runs the function with the module schema on the path.
      await c.query("set local search_path = module_papers, public");
      const { rows: first } = await query(c, "select job_retention() as result");
      expect(first[0]?.result).toEqual({ purged: 2 });

      const oldRow = await numberRow(c, old.id);
      expect(oldRow).toMatchObject({ number: null, number_last4: "1234", archived: true });
      expect((await getDocumentSummary(documentsDeps(c), env.ana.userId, old.id)).number_last4).toBe(
        "1234",
      );
      expect(
        await codeOf(() => revealDocumentNumber(documentsDeps(c), env.ana.userId, old.id)),
      ).toBe("not_found");

      expect(await numberRow(c, boundary.id)).toMatchObject({ number: null, number_last4: "1234" });
      expect(await numberRow(c, recent.id)).toMatchObject({
        number: recent.number,
        number_last4: "1234",
        archived: true,
      });
      expect(await numberRow(c, live.id)).toMatchObject({ number: live.number, number_last4: "1234" });
      expect(await numberRow(c, unarchived.id)).toMatchObject({
        number: unarchived.number,
        number_last4: "1234",
        archived: false,
      });

      // Idempotent: nothing left to purge on the next run.
      const { rows: second } = await query(c, "select job_retention() as result");
      expect(second[0]?.result).toEqual({ purged: 0 });
      await c.query("reset search_path");
    });
  });

  it("is registered as the manifest retention job and runs on demand through the dispatcher", async () => {
    await inRollback(async (c) => {
      const env = await setup(c);
      const { rows: clock } = await query(c, "select now() as at");
      const at = new Date(String(clock[0]!.at));
      const old = await createArchivedWithNumber(c, env, new Date(at.getTime() - 40 * DAY));

      const { rows: registry } = await query(
        c,
        "select jobs, state from public.module_registry where key = 'papers'",
      );
      expect(registry[0]?.state).toBe("active");
      expect(registry[0]?.jobs).toEqual([
        { key: "retention", schedule: "30 3 * * *", fn: "job_retention", timeout_seconds: 60 },
      ]);

      const run = await runModuleJobNow(moduleDeps(c), "papers", "retention", at);
      expect(run).toMatchObject({ module_key: "papers", job_key: "retention", status: "ok" });
      expect(await numberRow(c, old.id)).toMatchObject({ number: null, number_last4: "1234" });

      const again = await runModuleJobNow(
        moduleDeps(c),
        "papers",
        "retention",
        new Date(at.getTime() + 1000),
      );
      expect(again.status).toBe("ok");
    });
  });
});

describe("documents clean down and uninstall (K5)", () => {
  it("reverses 1.6.1 -> 1.6.0 -> 1.5.0 -> 1.4.0 -> 1.3.0 -> 1.2.0 -> 1.1.0 -> 1.0.0 without leftovers and without deleting another module's events", async () => {
    await inRollback(async (c) => {
      const env = await setup(c);
      const archived = await createArchivedWithNumber(c, env, new Date(Date.now() - 40 * DAY));
      await query(
        c,
        `insert into module_papers.paper_renewals
           (document_id, expires_before, started_on)
         values ($1, '2036-01-02', '2026-12-01')`,
        [archived.id],
      );
      await query(
        c,
        `insert into module_papers.paper_event_links (record_id, document_id)
         values ($1, $1)`,
        [archived.id],
      );

      // Another module's schema and rows stand in for the events projections:
      // desinstalar documentos no llama a nadie ni borra sus eventos (K5).
      await c.query("create schema module_dates");
      await c.query(
        `create table module_dates.dates_events (
           id uuid primary key default gen_random_uuid(),
           module_key text not null,
           record_id uuid not null,
           title text not null
         )`,
      );
      await query(
        c,
        `insert into module_dates.dates_events (module_key, record_id, title)
         values ('papers', $1, 'Renew: Identity card')`,
        [archived.id],
      );

      await c.query("set local search_path = module_papers, public");
      for (const file of [
        "sql/008-demo-operator.down.sql",
        "sql/007-owner-only.down.sql",
        "sql/006-catalogue-expand.down.sql",
        "sql/005-demo.down.sql",
        "sql/004-widgets.down.sql",
        "sql/003-event-links.down.sql",
        "sql/002-renewals.down.sql",
        "sql/001-init.down.sql",
      ]) {
        await c.query(await readFile(resolve(ROOT, file), "utf8"));
      }
      await c.query("reset search_path");

      const { rows: relations } = await query(
        c,
        `select c.relname
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'module_papers'
            and c.relkind in ('r', 'p', 'v', 'm', 'S')
          order by c.relname`,
      );
      expect(relations).toEqual([]);
      const { rows: functions } = await query(
        c,
        `select p.proname
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
          where n.nspname = 'module_papers'
          order by p.proname`,
      );
      expect(functions).toEqual([]);

      // The other module's schema and its projection row are untouched.
      const { rows: events } = await query(
        c,
        "select module_key, record_id, title from module_dates.dates_events",
      );
      expect(events).toEqual([
        { module_key: "papers", record_id: archived.id, title: "Renew: Identity card" },
      ]);
    });
  });

  it("uninstalls the module cleanly without touching another module's events or calling a bridge port", async () => {
    await inRollback(async (c) => {
      const env = await setup(c);
      const archived = await createArchivedWithNumber(c, env, new Date(Date.now() - 40 * DAY));
      await query(
        c,
        `insert into module_papers.paper_event_links (record_id, document_id)
         values ($1, $1)`,
        [archived.id],
      );

      await c.query("create schema module_dates");
      await c.query(
        "create table module_dates.dates_events (id uuid primary key default gen_random_uuid(), module_key text, record_id uuid)",
      );
      await query(
        c,
        "insert into module_dates.dates_events (module_key, record_id) values ('papers', $1)",
        [archived.id],
      );

      let bridgeCalls = 0;
      registerEventLinkFactory("dates", () => {
        bridgeCalls += 1;
        return {
          async create() {},
          async update() {},
          async get() {
            return null;
          },
          async remove() {},
        };
      });
      try {
        await uninstallModule(moduleDeps(c), env.superAdmin, "papers", env.manifest, true);
      } finally {
        unregisterEventLinkFactory("dates");
      }
      expect(bridgeCalls).toBe(0);

      expect(
        (await query(c, "select 1 from pg_namespace where nspname = 'module_papers'")).rows,
      ).toEqual([]);
      expect(
        (await query(c, "select 1 from public.module_registry where key = 'papers'")).rows,
      ).toEqual([]);
      expect(
        (await query(c, "select 1 from public.translations where source = 'module:papers'")).rows,
      ).toEqual([]);
      expect(
        (await query(c, "select 1 from public.settings_categories where source = 'module:papers'"))
          .rows,
      ).toEqual([]);
      expect(
        (await query(c, "select module_key, record_id from module_dates.dates_events")).rows,
      ).toEqual([{ module_key: "papers", record_id: archived.id }]);
    });
  });
});
