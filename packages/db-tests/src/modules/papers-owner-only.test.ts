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
import { localizedCatalogue } from "@027apps/papers/catalogue.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";
import { buildPaperFolders } from "@027apps/papers/folders.js";
import {
  archiveDocument,
  cancelRenewal,
  createDocument,
  deleteDocument,
  disableDocumentAlerts,
  enableDocumentAlerts,
  getDocumentDetail,
  getDocumentSummary,
  listDocumentSummaries,
  listRenewalHistory,
  revealDocumentNumber,
  saveDocumentNumber,
  startRenewal,
  updateDocument,
} from "@027apps/papers/service.js";

/** Papers 1.7.0: owner-only documents without holders. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../papers");
const email = (name: string) => `documents-owner-${name}-${Date.now()}-${Math.random()}@test.local`;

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
): Promise<Caller & { kind: "session"; userId: string; email: string }> {
  const address = email(name);
  const { id } = await createTestUser(c, { email: address, role });
  return { kind: "session", userId: id, role, email: address };
}

function documentsDeps(c: ClientBase) {
  const db: QueryClient = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  let savepoints = 0;
  return {
    db,
    withTransaction: async <T,>(fn: (tx: QueryClient) => Promise<T>): Promise<T> => {
      const name = `papers_owner_${++savepoints}`;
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

async function installLatest(c: ClientBase, manifestOverride?: Record<string, unknown>) {
  const full = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as Record<string, unknown> & {
    migrations: { version: string }[];
  };
  const manifest = manifestOverride ?? full;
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
  return { manifest, admin, superAdmin };
}

function manifestAt(full: Record<string, unknown>, version: string) {
  const migrations = (full.migrations as { version: string }[]).filter(
    (migration) => migration.version.localeCompare(version, undefined, { numeric: true }) <= 0,
  );
  return { ...full, version, migrations };
}

async function ownerFixture(c: ClientBase) {
  await installLatest(c);
  const ana = await session(c, "user", "ana");
  const luis = await session(c, "user", "luis");
  const other = await session(c, "user", "other");
  const deps = documentsDeps(c);
  const anaDoc = await createDocument(deps, ana.userId, {
    category_key: "personal.passport",
    subject: "Pasaporte de Ana",
    number: "ANA-1234",
    expires_on: "2036-01-01",
  });
  const luisDoc = await createDocument(deps, luis.userId, {
    category_key: "vehicle.insurance",
    subject: "Seguro de Luis",
    number: "LUIS-9876",
    expires_on: "2027-01-01",
  });
  return { deps, ana, luis, other, anaDoc, luisDoc };
}

async function hasHoldersSchema(c: ClientBase): Promise<boolean> {
  const { rows } = await query(
    c,
    `select 1 from information_schema.tables
      where table_schema = 'module_papers' and table_name = 'paper_holders'`,
  );
  return rows.length > 0;
}

describe("owner-only Papers 1.7.0", () => {
  it("isolates every document and number operation by owner without holders", async () => {
    await inRollback(async (c) => {
      const { deps, ana, luis, other, anaDoc, luisDoc } = await ownerFixture(c);
      const anaId = anaDoc.document.id;
      const luisId = luisDoc.document.id;

      // Lists and folder counts include only the caller's own rows.
      const anaList = await listDocumentSummaries(deps, ana.userId);
      expect(anaList.map((row) => row.id)).toEqual([anaId]);
      expect(anaList[0]).not.toHaveProperty("visibility");
      expect(anaList[0]).not.toHaveProperty("holder_id");
      expect(anaList[0]).not.toHaveProperty("holder_name");
      const luisList = await listDocumentSummaries(deps, luis.userId);
      expect(luisList.map((row) => row.id)).toEqual([luisId]);
      expect(await listDocumentSummaries(deps, other.userId)).toEqual([]);
      const catalogue = localizedCatalogue("en");
      const anaFolders = buildPaperFolders(
        catalogue,
        anaList.map((row) => row.category_key),
      );
      const anaCount = (key: string) =>
        anaFolders.find((group) => group.key === key)?.count ?? 0;
      expect(anaCount("personal")).toBe(1);
      expect(anaCount("vehicle")).toBe(0);
      const luisFolders = buildPaperFolders(
        catalogue,
        luisList.map((row) => row.category_key),
      );
      expect(luisFolders.find((group) => group.key === "vehicle")?.count).toBe(1);
      expect(luisFolders.find((group) => group.key === "personal")?.count).toBe(0);

      // Detail, summary and number operations answer a uniform not_found.
      expect((await getDocumentDetail(deps, ana.userId, anaId)).document.id).toBe(anaId);
      expect(await codeOf(() => getDocumentSummary(deps, ana.userId, luisId))).toBe("not_found");
      expect(await codeOf(() => getDocumentDetail(deps, luis.userId, anaId))).toBe("not_found");
      expect(await codeOf(() => saveDocumentNumber(deps, ana.userId, luisId, "HACK"))).toBe(
        "not_found",
      );
      expect(await codeOf(() => revealDocumentNumber(deps, ana.userId, luisId))).toBe(
        "not_found",
      );
      await saveDocumentNumber(deps, ana.userId, anaId, "ANA-1234");
      expect(await revealDocumentNumber(deps, ana.userId, anaId)).toEqual({ number: "ANA-1234" });
      expect(await codeOf(() => revealDocumentNumber(deps, luis.userId, anaId))).toBe(
        "not_found",
      );

      // Writes are owner-scoped and leave the foreign document untouched.
      expect(await codeOf(() => updateDocument(deps, ana.userId, luisId, { subject: "Hacked" }))).toBe(
        "not_found",
      );
      expect(await codeOf(() => archiveDocument(deps, ana.userId, luisId, true))).toBe(
        "not_found",
      );
      expect(await codeOf(() => startRenewal(deps, ana.userId, luisId))).toBe("not_found");
      expect(await codeOf(() => cancelRenewal(deps, ana.userId, luisId))).toBe("not_found");
      expect(await codeOf(() => enableDocumentAlerts(deps, ana.userId, luisId))).toBe(
        "not_found",
      );
      expect(await codeOf(() => disableDocumentAlerts(deps, ana.userId, luisId))).toBe(
        "not_found",
      );
      expect(await codeOf(() => deleteDocument(deps, ana.userId, luisId))).toBe("not_found");
      expect(await listRenewalHistory(deps, ana.userId, luisId)).toEqual([]);
      expect((await getDocumentSummary(deps, luis.userId, luisId)).subject).toBe("Seguro de Luis");

      // New documents are owned by the actor and visible only to them.
      const otherDoc = await createDocument(deps, other.userId, {
        category_key: "personal.dni",
      });
      expect(await listDocumentSummaries(deps, other.userId)).toEqual([
        expect.objectContaining({ id: otherDoc.document.id }),
      ]);
      expect(await codeOf(() => getDocumentSummary(deps, ana.userId, otherDoc.document.id))).toBe(
        "not_found",
      );
    });
  });

  it("backfills owners on upgrade from 1.5.0, then 1.7.0 drops holders and preserves owners", async () => {
    await inRollback(async (c) => {
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as Record<
        string,
        unknown
      >;
      const admin = await session(c, "admin", "upgrade-root");
      const superAdmin = await session(c, "super_admin", "upgrade-super");
      await installLatest(c, manifestAt(manifest, "1.5.0"));

      const ana = await session(c, "user", "backfill-ana");
      const luis = await session(c, "user", "backfill-luis");
      const { rows: holders } = await query(
        c,
        `insert into module_papers.paper_holders (display_name, user_id, created_by)
         values
           ('Creator holder', $2, $1),
           ('Linked holder', $2, null),
           ('Orphan holder', null, null)
         returning id, display_name`,
        [ana.userId, luis.userId],
      );
      const holderId = (name: string) =>
        String(holders.find((holder) => holder.display_name === name)!.id);
      const { rows: docs } = await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, expires_on, visibility, created_by)
         values
           ($1, 'personal.dni', '2034-01-02', 'household', $4),
           ($2, 'personal.passport', '2034-01-02', 'private', null),
           ($3, 'home.lease', '2034-01-02', 'household', null)
         returning id, category_key`,
        [holderId("Creator holder"), holderId("Linked holder"), holderId("Orphan holder"), ana.userId],
      );
      const docId = (key: string) => String(docs.find((doc) => doc.category_key === key)!.id);

      // 1.6.0 backfills owners from created_by and the holder's linked user.
      const upgraded = await upgradeModule(moduleDeps(c), admin, "papers", manifestAt(manifest, "1.6.0"));
      expect(upgraded.version).toBe("1.6.0");
      const { rows: owners } = await query(
        c,
        `select d.id, d.owner_id, h.owner_id as holder_owner
           from module_papers.papers d
           join module_papers.paper_holders h on h.id = d.holder_id
          order by d.id`,
      );
      const ownerByDoc = new Map(owners.map((row) => [String(row.id), row.owner_id]));
      expect(ownerByDoc.get(docId("personal.dni"))).toBe(ana.userId);
      expect(ownerByDoc.get(docId("personal.passport"))).toBe(luis.userId);
      expect(ownerByDoc.get(docId("home.lease"))).toBeNull();
      const { rows: holderOwners } = await query(
        c,
        "select id, owner_id from module_papers.paper_holders order by display_name",
      );
      const holderOwner = new Map(holderOwners.map((row) => [String(row.id), row.owner_id]));
      expect(holderOwner.get(holderId("Creator holder"))).toBe(ana.userId);
      expect(holderOwner.get(holderId("Linked holder"))).toBe(luis.userId);
      expect(holderOwner.get(holderId("Orphan holder"))).toBeNull();

      // 1.7.0 removes the holder table/column and keeps every document owner.
      const removed = await upgradeModule(moduleDeps(c), admin, "papers", manifest);
      expect(removed.version).toBe("1.9.0");
      expect(await hasHoldersSchema(c)).toBe(false);
      const { rows: columns } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_papers' and table_name = 'papers'
            and column_name in ('visibility', 'owner_id', 'holder_id')`,
      );
      expect(columns.map((row) => row.column_name)).toEqual(["owner_id"]);
      const { rows: views } = await query(
        c,
        `select table_name from information_schema.views
          where table_schema = 'module_papers' order by table_name`,
      );
      expect(views.map((row) => row.table_name)).toEqual(["my_papers"]);
      const { rows: keptOwners } = await query(
        c,
        "select id, owner_id from module_papers.papers order by id",
      );
      expect(new Map(keptOwners.map((row) => [String(row.id), row.owner_id]))).toEqual(
        new Map([
          [docId("personal.dni"), ana.userId],
          [docId("personal.passport"), luis.userId],
          [docId("home.lease"), null],
        ]),
      );

      // The orphan belongs to nobody and is never opened to authenticated callers.
      await impersonate(c, ana.userId);
      expect(
        (await query(c, "select id from module_papers.papers")).rows.map((row) => String(row.id)),
      ).toEqual([docId("personal.dni")]);
      await c.query("reset role");
      await impersonate(c, luis.userId);
      expect(
        (await query(c, "select id from module_papers.papers")).rows.map((row) => String(row.id)),
      ).toEqual([docId("personal.passport")]);
      await c.query("reset role");

      const deps = documentsDeps(c);
      expect(await codeOf(() => getDocumentSummary(deps, ana.userId, docId("home.lease")))).toBe(
        "not_found",
      );
      expect(await codeOf(() => getDocumentSummary(deps, luis.userId, docId("home.lease")))).toBe(
        "not_found",
      );
      expect(await listDocumentSummaries(deps, ana.userId)).toHaveLength(1);
      expect((await getDocumentSummary(deps, ana.userId, docId("personal.dni"))).subject).toBeNull();
      expect((await getDocumentSummary(deps, luis.userId, docId("personal.passport"))).subject).toBeNull();

      // New rows always carry the creator as owner.
      const created = await createDocument(deps, luis.userId, {
        category_key: "personal.driving_licence",
      });
      const { rows: newOwner } = await query(
        c,
        "select owner_id from module_papers.papers where id = $1",
        [created.document.id],
      );
      expect(newOwner[0]!.owner_id).toBe(luis.userId);
    });
  });

  it("reverses 1.7.0 and 1.6.0 without losing rows, then restores the owner-only schema", async () => {
    await inRollback(async (c) => {
      const { deps, luis, ana, anaDoc, luisDoc } = await ownerFixture(c);
      await c.query("set local search_path = module_papers, public");
      await c.query(await readFile(resolve(ROOT, "sql/010-model-renewals.down.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/009-remove-holders.down.sql"), "utf8"));
      expect(await hasHoldersSchema(c)).toBe(true);
      await c.query(await readFile(resolve(ROOT, "sql/007-owner-only.down.sql"), "utf8"));
      await c.query("reset search_path");
      // The installer normally re-applies module grants after a migration; do
      // the same here because the down SQL was executed directly as superuser.
      await c.query(
        "grant select on module_papers.my_papers, module_papers.my_paper_holders to authenticated",
      );

      const { rows: columns } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_papers' and table_name = 'papers'
            and column_name in ('visibility', 'owner_id', 'holder_id')`,
      );
      expect(columns.map((row) => row.column_name).sort()).toEqual(["holder_id", "visibility"]);
      const { rows: kept } = await query(
        c,
        "select visibility from module_papers.papers where id = $1",
        [luisDoc.document.id],
      );
      expect(kept).toEqual([{ visibility: "household" }]);
      expect((await query(c, "select count(*)::int as total from module_papers.papers")).rows[0]).toEqual({
        total: 2,
      });

      // The old view exposes the household document to any authenticated user.
      await impersonate(c, ana.userId);
      expect(
        (await query(c, "select id from module_papers.papers")).rows.map((row) => String(row.id)),
      ).toContain(luisDoc.document.id);
      await c.query("reset role");

      // Restoring 1.6.0, 1.7.0 and 1.8.0 leaves the owner-only model again.
      await c.query("set local search_path = module_papers, public");
      await c.query(await readFile(resolve(ROOT, "sql/007-owner-only.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/009-remove-holders.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/010-model-renewals.sql"), "utf8"));
      await c.query("reset search_path");
      expect(await hasHoldersSchema(c)).toBe(false);
      expect((await listDocumentSummaries(deps, ana.userId)).map((row) => row.id)).toEqual([
        anaDoc.document.id,
      ]);
      expect((await getDocumentSummary(deps, luis.userId, luisDoc.document.id)).id).toBe(
        luisDoc.document.id,
      );
      expect(await codeOf(() => getDocumentSummary(deps, ana.userId, luisDoc.document.id))).toBe(
        "not_found",
      );
    });
  });

  it("upgrades 1.6.1 to 1.7.0 preserving numbers, renewals and holders' down round-trip", async () => {
    await inRollback(async (c) => {
      const full = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as Record<
        string,
        unknown
      >;
      const { admin } = await installLatest(c, manifestAt(full, "1.6.1"));
      const ana = await session(c, "user", "numbers-ana");
      const { rows: holders } = await query(
        c,
        `insert into module_papers.paper_holders (display_name, owner_id, created_by)
         values ('Ana', $1, $1) returning id`,
        [ana.userId],
      );
      const holderId = String(holders[0]!.id);
      const { rows: docs } = await query(
        c,
        `insert into module_papers.papers
           (holder_id, category_key, subject, expires_on, state, owner_id, created_by)
         values ($1, 'personal.passport', 'Pasaporte', '2036-01-01', 'in_progress', $2, $2)
         returning id`,
        [holderId, ana.userId],
      );
      const docId = String(docs[0]!.id);
      await query(
        c,
        `insert into module_papers.paper_numbers (document_id, number) values ($1, 'P-1234')`,
        [docId],
      );
      await query(
        c,
        `insert into module_papers.paper_renewals (document_id, started_on, actor_id)
         values ($1, current_date, $2)`,
        [docId, ana.userId],
      );

      const upgraded = await upgradeModule(moduleDeps(c), admin, "papers", full);
      expect(upgraded.version).toBe("1.9.0");
      expect(await hasHoldersSchema(c)).toBe(false);
      expect((await query(c, "select count(*)::int as total from module_papers.papers")).rows[0]).toEqual({
        total: 1,
      });
      expect(
        (
          await query(
            c,
            "select number from module_papers.paper_numbers where document_id = $1",
            [docId],
          )
        ).rows,
      ).toEqual([{ number: "P-1234" }]);
      expect(
        (
          await query(
            c,
            "select count(*)::int as total from module_papers.paper_renewals where document_id = $1",
            [docId],
          )
        ).rows[0],
      ).toEqual({ total: 1 });

      const deps = documentsDeps(c);
      expect(await revealDocumentNumber(deps, ana.userId, docId)).toEqual({ number: "P-1234" });
      expect(await listRenewalHistory(deps, ana.userId, docId)).toHaveLength(1);
      expect((await listDocumentSummaries(deps, ana.userId)).map((row) => row.id)).toEqual([docId]);

      // The 1.8.0 and 1.7.0 down restore the holder table/column and keep the rows.
      await c.query("set local search_path = module_papers, public");
      await c.query(await readFile(resolve(ROOT, "sql/010-model-renewals.down.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/009-remove-holders.down.sql"), "utf8"));
      await c.query("reset search_path");
      expect(await hasHoldersSchema(c)).toBe(true);
      const { rows: restored } = await query(
        c,
        `select holder_id, owner_id from module_papers.papers where id = $1`,
        [docId],
      );
      expect(restored[0]!.owner_id).toBe(ana.userId);
      expect(restored[0]!.holder_id).toBeTruthy();
      expect(
        (
          await query(
            c,
            "select count(*)::int as total from module_papers.paper_renewals where document_id = $1",
            [docId],
          )
        ).rows[0],
      ).toEqual({ total: 1 });

      // Re-applying 1.7.0 and 1.8.0 returns to the current schema with the same rows.
      await c.query("set local search_path = module_papers, public");
      await c.query(await readFile(resolve(ROOT, "sql/009-remove-holders.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/010-model-renewals.sql"), "utf8"));
      await c.query("reset search_path");
      expect(await hasHoldersSchema(c)).toBe(false);
      expect((await query(c, "select count(*)::int as total from module_papers.papers")).rows[0]).toEqual({
        total: 1,
      });
    });
  });

  it("keeps rows but makes them inaccessible when a profile is deleted", async () => {
    await inRollback(async (c) => {
      const { deps, luis, luisDoc } = await ownerFixture(c);
      await query(c, "delete from auth.users where id = $1", [luis.userId]);
      const { rows } = await query(
        c,
        "select owner_id from module_papers.papers where id = $1",
        [luisDoc.document.id],
      );
      expect(rows[0]!.owner_id).toBeNull();
      expect(await listDocumentSummaries(deps, luis.userId)).toEqual([]);
      expect(await codeOf(() => getDocumentSummary(deps, luis.userId, luisDoc.document.id))).toBe(
        "not_found",
      );
    });
  });
});
