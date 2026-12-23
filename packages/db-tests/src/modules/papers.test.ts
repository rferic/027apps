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

/** The real Documents package: manifest, digests, DDL, RLS and seed as shipped. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../papers");
const LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"];
const email = (name: string) => `documents-${name}-${Date.now()}-${Math.random()}@test.local`;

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
  const adminMember = await session(c, "admin", "admin-member");

  const { rows: docRows } = await query(
    c,
    `insert into module_papers.papers
       (category_key, subject, issuer, number_last4, issued_on, expires_on, state, owner_id, created_by)
     values
       ('personal.dni', null, 'Policía', '1234', '2024-01-02', '2034-01-02', 'pending', $1, $1),
       ('personal.passport', null, 'Policía', '5678', '2025-03-04', '2035-03-04', 'pending', $1, $1),
       ('vehicle.insurance', 'Coche de Luis', 'Seguros SL', '9999', '2025-01-01', '2027-01-01', 'pending', $2, $2),
       ('home.lease', null, null, null, '2026-01-01', '2027-01-01', 'in_progress', $2, $2),
       ('other.other', null, null, null, null, null, 'pending', $1, $1)
     returning id, category_key`,
    [ana.userId, luis.userId],
  );
  const docId = (category: string) =>
    String(docRows.find((row) => row.category_key === category)!.id);
  await query(
    c,
    `insert into module_papers.paper_numbers (document_id, number)
     values ($1, '12345678Z'), ($2, 'PASSPORT-42')`,
    [docId("personal.dni"), docId("personal.passport")],
  );
  return {
    manifest,
    admin,
    superAdmin,
    ana,
    luis,
    adminMember,
    docId,
  };
}

describe("documents package", () => {
  it("installs, seeds the closed catalogue and RLS, and uninstalls cleanly", async () => {
    await inRollback(async (c) => {
      const { manifest, admin, superAdmin } = await setup(c);

      const { rows: tables } = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_papers' and table_type = 'BASE TABLE'
          order by table_name`,
      );
      expect(tables.map((row) => row.table_name)).toEqual([
        "paper_categories",
        "paper_event_links",
        "paper_numbers",
        "paper_renewals",
        "papers",
      ]);

      const { rows: rls } = await query(
        c,
        `select t.table_name,
                c.relrowsecurity as enabled
           from information_schema.tables t
           join pg_class c on c.relname = t.table_name
           join pg_namespace n on n.oid = c.relnamespace and n.nspname = t.table_schema
          where t.table_schema = 'module_papers' and t.table_type = 'BASE TABLE'
          order by t.table_name`,
      );
      expect(rls).toHaveLength(5);
      expect(rls.every((row) => row.enabled === true)).toBe(true);

      const { rows: groups } = await query(
        c,
        `select count(distinct group_key)::int as total from module_papers.paper_categories`,
      );
      const { rows: categories } = await query(
        c,
        `select count(*)::int as total,
                count(*) filter (where is_fallback)::int as fallback,
                count(*) filter (where is_fallback and key <> 'other.other')::int as wrong_fallback
           from module_papers.paper_categories`,
      );
      expect(groups[0]!.total).toBe(10);
      expect(categories[0]).toEqual({ total: 39, fallback: 1, wrong_fallback: 0 });

      const { rows: seed } = await query(
        c,
        `select key, group_key, label, sort_order, is_fallback
           from module_papers.paper_categories
          where key in ('personal.dni', 'health.health_card', 'vehicle.insurance',
                        'travel.visa', 'other.other')
          order by key`,
      );
      expect(seed).toEqual([
        { key: "health.health_card", group_key: "health", label: "Health card", sort_order: 12, is_fallback: false },
        { key: "other.other", group_key: "other", label: "Other", sort_order: 39, is_fallback: true },
        { key: "personal.dni", group_key: "personal", label: "Identity card", sort_order: 1, is_fallback: false },
        { key: "travel.visa", group_key: "travel", label: "Visa", sort_order: 34, is_fallback: false },
        { key: "vehicle.insurance", group_key: "vehicle", label: "Vehicle insurance", sort_order: 29, is_fallback: false },
      ]);

      const { rows: localeRows } = await query(
        c,
        `select locale, count(*)::int as total
           from public.translations
          where source = 'module:papers'
          group by locale order by locale`,
      );
      expect(localeRows.map((row) => row.locale).sort()).toEqual([...LOCALES].sort());
      expect(localeRows.every((row) => Number(row.total) >= 34)).toBe(true);

      const { rows: translated } = await query(
        c,
        `select text_en, translated_text
           from public.translations
          where source = 'module:papers' and locale = 'es'
            and text_en in ('Papers', 'Identity card', 'Vehicle', 'In progress',
                            'Renew: {document}')
          order by text_en`,
      );
      expect(translated).toEqual([
        { text_en: "Identity card", translated_text: "DNI" },
        { text_en: "In progress", translated_text: "En trámite" },
        { text_en: "Papers", translated_text: "Papeles" },
        { text_en: "Renew: {document}", translated_text: "Renovar: {document}" },
        { text_en: "Vehicle", translated_text: "Vehículo" },
      ]);

      const { rows: registry } = await query(
        c,
        "select public_names, version from public.module_registry where key = 'papers'",
      );
      expect(registry[0]!.version).toBe("1.9.0");
      expect(registry[0]!.public_names).toEqual({
        en: "Papers",
        es: "Papeles",
        ca: "Papers",
        it: "Carte",
        fr: "Papiers",
        de: "Papiere",
        pt: "Papéis",
        gl: "Papeis",
        eu: "Paperak",
      });
      const { rows: appliedMigrations } = await query(
        c,
        `select version from public.module_migrations
          where module_key = 'papers' and direction = 'up'
          order by version`,
      );
      expect(appliedMigrations.map((row) => row.version)).toEqual([
        "1.0.0",
        "1.1.0",
        "1.2.0",
        "1.3.0",
        "1.4.0",
        "1.5.0",
        "1.6.0",
        "1.6.1",
        "1.7.0",
        "1.8.0",
        "1.9.0",
      ]);

      // Holders are gone: no table, no view and no holder_id column.
      const { rows: holderTables } = await query(
        c,
        `select table_name from information_schema.tables
          where table_schema = 'module_papers'
            and table_name in ('paper_holders', 'my_paper_holders')`,
      );
      expect(holderTables).toEqual([]);
      const { rows: holderColumns } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_papers' and table_name = 'papers'
            and column_name = 'holder_id'`,
      );
      expect(holderColumns).toEqual([]);

      const { rows: settings } = await query(
        c,
        `select c.source, c.label as category_label, s.key, s.value, s.is_public
           from public.settings_categories c
           join public.settings s on s.category_key = c.category_key
          where c.category_key = 'papers'`,
      );
      expect(settings).toEqual([]);

      // No profile FK can block purging a user: every FK to profiles is set null.
      const { rows: fks } = await query(
        c,
        `select c.conname
           from pg_constraint c
           join pg_class t on t.oid = c.conrelid
           join pg_namespace n on n.oid = t.relnamespace
          where c.contype = 'f' and n.nspname = 'module_papers'
            and c.confrelid = 'public.profiles'::regclass and c.confdeltype <> 'n'`,
      );
      expect(fks).toHaveLength(0);

      await uninstallModule(moduleDeps(c), superAdmin, "papers", manifest, true);
      const { rows: gone } = await query(
        c,
        "select 1 from pg_namespace where nspname = 'module_papers'",
      );
      expect(gone).toHaveLength(0);
      const { rows: copy } = await query(
        c,
        "select 1 from public.translations where source = 'module:papers'",
      );
      expect(copy).toHaveLength(0);
      const { rows: row } = await query(
        c,
        "select 1 from public.module_registry where key = 'papers'",
      );
      expect(row).toHaveLength(0);
      const { rows: category } = await query(
        c,
        "select 1 from public.settings_categories where category_key = 'papers'",
      );
      expect(category).toHaveLength(0);
    });
  });

  it("isolates documents by owner and hides numbers from authenticated callers", async () => {
    await inRollback(async (c) => {
      const { ana, luis, adminMember, docId } = await setup(c);
      const anaDocs = [docId("personal.dni"), docId("personal.passport"), docId("other.other")].sort();
      const luisDocs = [docId("vehicle.insurance"), docId("home.lease")].sort();

      await impersonate(c, ana.userId);
      const anaVisible = (
        await query(c, "select id from module_papers.papers")
      ).rows.map((row) => String(row.id)).sort();
      expect(anaVisible).toEqual(anaDocs);
      expect(
        (await query(c, "select id from module_papers.my_papers")).rows
          .map((row) => String(row.id))
          .sort(),
      ).toEqual(anaDocs);
      expect(anaVisible).not.toContain(docId("vehicle.insurance"));
      expect(anaVisible).not.toContain(docId("home.lease"));

      // The catalogue is readable by any authenticated caller; writes are not.
      expect(
        Number((await query(c, "select count(*)::int as total from module_papers.paper_categories")).rows[0]!.total),
      ).toBe(39);
      const updatedCategory = await c.query(
        "update module_papers.paper_categories set label = 'Hacked' where key = 'other.other'",
      );
      expect(updatedCategory.rowCount).toBe(0);
      const deletedCategory = await c.query(
        "delete from module_papers.paper_categories where key = 'other.other'",
      );
      expect(deletedCategory.rowCount).toBe(0);
      await c.query("savepoint category_insert");
      await expect(
        c.query(
          "insert into module_papers.paper_categories (key, group_key, label, sort_order) values ('personal.new', 'personal', 'New', 99)",
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint category_insert");

      // The full number table returns no rows to any authenticated caller, even its owner.
      expect(
        (await query(c, "select document_id from module_papers.paper_numbers")).rows,
      ).toHaveLength(0);

      // No write policy on documents: update and delete filter every row.
      const updated = await c.query(
        "update module_papers.papers set subject = 'Hacked' where id = $1",
        [docId("personal.dni")],
      );
      expect(updated.rowCount).toBe(0);
      const deleted = await c.query(
        "delete from module_papers.papers where id = $1",
        [docId("personal.dni")],
      );
      expect(deleted.rowCount).toBe(0);
      await c.query("savepoint document_insert");
      await expect(
        c.query(
          `insert into module_papers.papers (category_key, owner_id)
           values ('personal.dni', $1)`,
          [ana.userId],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint document_insert");

      await c.query("reset role");
      await impersonate(c, adminMember.userId);
      // The administration role is not an exception: foreign documents stay hidden.
      expect((await query(c, "select id from module_papers.papers")).rows).toEqual([]);
      expect(
        (await query(c, "select document_id from module_papers.paper_numbers")).rows,
      ).toHaveLength(0);

      await c.query("reset role");
      await impersonate(c, luis.userId);
      expect(
        (await query(c, "select id from module_papers.papers")).rows.map((row) => String(row.id)).sort(),
      ).toEqual(luisDocs);
      expect(
        (await query(c, "select document_id from module_papers.paper_numbers")).rows,
      ).toHaveLength(0);

      await c.query("reset role");
      expect(
        (await query(c, "select document_id from module_papers.paper_numbers")).rows,
      ).toHaveLength(2);
      await c.query("set local role service_role");
      expect(
        (await query(c, "select document_id from module_papers.paper_numbers")).rows,
      ).toHaveLength(2);
      await c.query("reset role");
    });
  });

  it("enforces the closed catalogue, state and date constraints", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);

      // A category outside the closed catalogue is rejected.
      await c.query("savepoint unknown_category");
      await expect(
        c.query(
          "insert into module_papers.papers (category_key, owner_id) values ('personal.unknown', $1)",
          [ana.userId],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint unknown_category");

      // Closed state, date order, and the state invariants.
      const badDocuments = [
        "insert into module_papers.papers (category_key, state) values ('other.other', 'done')",
        "insert into module_papers.papers (category_key, issued_on, expires_on) values ('other.other', '2030-01-02', '2030-01-01')",
        "insert into module_papers.papers (category_key, state) values ('other.other', 'renewed')",
        "insert into module_papers.papers (category_key, state, renewed_at) values ('other.other', 'renewed', now())",
        "insert into module_papers.papers (category_key, state) values ('other.other', 'in_progress')",
        "insert into module_papers.papers (category_key, subject) values ('other.other', '   ')",
        "insert into module_papers.papers (category_key, subject) values ('other.other', '" + "x".repeat(61) + "')",
        "insert into module_papers.papers (category_key, title) values ('other.other', '   ')",
        "insert into module_papers.papers (category_key, title) values ('other.other', '" + "x".repeat(121) + "')",
        "insert into module_papers.papers (category_key, issuer) values ('other.other', '" + "x".repeat(81) + "')",
        "insert into module_papers.papers (category_key, number_last4) values ('other.other', '12345')",
      ];
      for (const [index, sql] of badDocuments.entries()) {
        await c.query(`savepoint bad_document_${index}`);
        await expect(c.query(sql), sql).rejects.toThrow();
        await c.query(`rollback to savepoint bad_document_${index}`);
      }

      // A renewed document with its new date and timestamp is accepted; the
      // number row cascades when the document is deleted.
      const { rows: renewed } = await query(
        c,
        `insert into module_papers.papers
           (category_key, state, expires_on, renewed_at, owner_id)
         values ('other.other', 'renewed', '2036-01-01', now(), $1)
         returning id`,
        [ana.userId],
      );
      const renewedId = String(renewed[0]!.id);
      await query(
        c,
        "insert into module_papers.paper_numbers (document_id, number) values ($1, 'X-1')",
        [renewedId],
      );
      await query(c, "delete from module_papers.papers where id = $1", [renewedId]);
      expect(
        (await query(c, "select document_id from module_papers.paper_numbers where document_id = $1", [renewedId])).rows,
      ).toHaveLength(0);
    });
  });
  it("expands the catalogue in 1.5.0 and rolls back to 1.4.0 with documents in new categories", async () => {
    await inRollback(async (c) => {
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
      const admin = await session(c, "admin", "catalogue-upgrade");
      const superAdmin = await session(c, "super_admin", "catalogue-super");
      const { rows: installed } = await query(
        c,
        "select 1 from public.module_registry where key = 'papers'",
      );
      if (installed[0]) {
        await uninstallModule(moduleDeps(c), { ...superAdmin }, "papers", manifest, true);
      }
      const previous = {
        ...manifest,
        version: "1.4.0",
        migrations: manifest.migrations.filter((migration: { version: string }) =>
          ["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0"].includes(migration.version),
        ),
      };
      await installModule(moduleDeps(c), admin, previous);
      await activateModule(moduleDeps(c), admin, "papers");

      const { rows: holderRows } = await query(
        c,
        "insert into module_papers.paper_holders (display_name, created_by) values ('Ana', $1) returning id",
        [admin.userId],
      );
      const holderId = String(holderRows[0]!.id);
      const oldKeys = [
        "personal.health_card",
        "personal.vaccination_certificate",
        "health_travel.medical_insurance",
        "health_travel.visa",
        "health_travel.travel_insurance",
        "personal.dni",
      ];
      const { rows: oldDocs } = await query(
        c,
        `insert into module_papers.papers (holder_id, category_key, created_by)
         select $1, k.key, $3 from unnest($2::text[]) as k(key)
         returning id, category_key`,
        [holderId, oldKeys, admin.userId],
      );
      const oldId = (key: string) => String(oldDocs.find((row) => row.category_key === key)!.id);

      const upgraded = await upgradeModule(moduleDeps(c), admin, "papers", manifest);
      expect(upgraded.version).toBe("1.9.0");

      const { rows: counts } = await query(
        c,
        `select count(distinct group_key)::int as groups, count(*)::int as total,
                count(*) filter (where is_fallback)::int as fallback
           from module_papers.paper_categories`,
      );
      expect(counts[0]).toEqual({ groups: 10, total: 39, fallback: 1 });

      const { rows: moved } = await query(
        c,
        `select id, category_key from module_papers.papers
          where category_key <> 'other.other'
          order by id`,
      );
      const byId = new Map(moved.map((row) => [String(row.id), String(row.category_key)]));
      expect(byId.get(oldId("personal.health_card"))).toBe("health.health_card");
      expect(byId.get(oldId("personal.vaccination_certificate"))).toBe("health.vaccination_certificate");
      expect(byId.get(oldId("health_travel.medical_insurance"))).toBe("health.medical_insurance");
      expect(byId.get(oldId("health_travel.visa"))).toBe("travel.visa");
      expect(byId.get(oldId("health_travel.travel_insurance"))).toBe("travel.travel_insurance");
      expect(byId.get(oldId("personal.dni"))).toBe("personal.dni");

      // Documents on brand-new categories make the rollback the tricky case.
      const { rows: newDocs } = await query(
        c,
        `insert into module_papers.papers (category_key, owner_id)
         values ('work.payslip', $1), ('pets.insurance', $1), ('family.family_book', $1)
         returning id, category_key`,
        [admin.userId],
      );
      const newId = (key: string) => String(newDocs.find((row) => row.category_key === key)!.id);

      // The downgrade chain reverses 1.8.0, then 1.7.0, then 1.6.0, then 1.5.0.
      await c.query("set local search_path = module_papers, public");
      await c.query(await readFile(resolve(ROOT, "sql/010-model-renewals.down.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/009-remove-holders.down.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/007-owner-only.down.sql"), "utf8"));
      await c.query(await readFile(resolve(ROOT, "sql/006-catalogue-expand.down.sql"), "utf8"));
      await c.query("reset search_path");

      const { rows: rolledBack } = await query(
        c,
        `select count(distinct group_key)::int as groups, count(*)::int as total,
                count(*) filter (where key = 'other.other' and is_fallback)::int as fallback
           from module_papers.paper_categories`,
      );
      expect(rolledBack[0]).toEqual({ groups: 5, total: 17, fallback: 1 });

      const { rows: afterDown } = await query(
        c,
        `select id, category_key from module_papers.papers`,
      );
      const keyOf = (id: string) => String(afterDown.find((row) => String(row.id) === id)!.category_key);
      // Moved categories map back; brand-new categories fall back to other.other.
      expect(keyOf(oldId("personal.health_card"))).toBe("personal.health_card");
      expect(keyOf(oldId("personal.vaccination_certificate"))).toBe("personal.vaccination_certificate");
      expect(keyOf(oldId("health_travel.medical_insurance"))).toBe("health_travel.medical_insurance");
      expect(keyOf(oldId("health_travel.visa"))).toBe("health_travel.visa");
      expect(keyOf(oldId("health_travel.travel_insurance"))).toBe("health_travel.travel_insurance");
      expect(keyOf(oldId("personal.dni"))).toBe("personal.dni");
      expect(keyOf(newId("work.payslip"))).toBe("other.other");
      expect(keyOf(newId("pets.insurance"))).toBe("other.other");
      expect(keyOf(newId("family.family_book"))).toBe("other.other");
    });
  });

  it("upgrades 1.7.0 to 1.8.0 backfilling title and cycle last4, seeds and clears demo by title, and reverses to 1.7.0", async () => {
    await inRollback(async (c) => {
      const full = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as Record<
        string,
        unknown
      > & { migrations: { version: string }[] };
      const admin = await session(c, "admin", "title-upgrade");
      const superAdmin = await session(c, "super_admin", "title-super");
      const previous = {
        ...full,
        version: "1.7.0",
        migrations: full.migrations.filter((migration) =>
          ["1.0.0", "1.1.0", "1.2.0", "1.3.0", "1.4.0", "1.5.0", "1.6.0", "1.6.1", "1.7.0"].includes(
            migration.version,
          ),
        ),
      };
      const { rows: installed } = await query(
        c,
        "select 1 from public.module_registry where key = 'papers'",
      );
      if (installed[0]) {
        await uninstallModule(moduleDeps(c), { ...superAdmin }, "papers", full, true);
      }
      await installModule(moduleDeps(c), admin, previous);
      await activateModule(moduleDeps(c), admin, "papers");

      const ana = await session(c, "user", "title-ana");
      const { rows: docs } = await query(
        c,
        `insert into module_papers.papers
           (category_key, subject, number_last4, expires_on, owner_id, created_by)
         values ('personal.passport', 'Pasaporte de Ana', '1234', '2034-01-02', $1, $1)
         returning id`,
        [ana.userId],
      );
      const docId = String(docs[0]!.id);
      await query(
        c,
        "insert into module_papers.paper_numbers (document_id, number) values ($1, 'P-1234')",
        [docId],
      );
      await query(
        c,
        `insert into module_papers.paper_renewals
           (document_id, expires_before, started_on, finished_on, actor_id)
         values ($1, '2034-01-02', '2026-01-01', '2026-01-02', $2)`,
        [docId, ana.userId],
      );

      const upgraded = await upgradeModule(moduleDeps(c), admin, "papers", full);
      expect(upgraded.version).toBe("1.9.0");
      const { rows: migrated } = await query(
        c,
        "select title, subject, number_last4 from module_papers.papers where id = $1",
        [docId],
      );
      expect(migrated[0]).toEqual({
        title: "Pasaporte de Ana",
        subject: null,
        number_last4: "1234",
      });
      const { rows: cycles } = await query(
        c,
        "select number_last4 from module_papers.paper_renewals where document_id = $1",
        [docId],
      );
      expect(cycles).toEqual([{ number_last4: "1234" }]);
      const { rows: card } = await query(
        c,
        `select key, group_key, label, sort_order from module_papers.paper_categories
          where key = 'personal.card'`,
      );
      expect(card).toEqual([
        { key: "personal.card", group_key: "personal", label: "Card", sort_order: 7 },
      ]);

      // Demo hooks store and clear by title after the migration.
      const luis = await session(c, "user", "title-luis");
      const marta = await session(c, "user", "title-marta");
      const ids = {
        users: [{ id: ana.userId }, { id: luis.userId }, { id: marta.userId }],
        operator_id: admin.userId,
      };
      await query(c, "select module_papers.seed_demo($1::jsonb)", [JSON.stringify(ids)]);
      const { rows: demo } = await query(
        c,
        `select title, subject from module_papers.papers
          where owner_id = $1 order by title`,
        [admin.userId],
      );
      expect(demo).toEqual([
        { title: "Demo · Identity card", subject: null },
        { title: "Demo · Travel insurance", subject: null },
        { title: "Demo · Vehicle inspection", subject: null },
      ]);
      const { rows: cleared } = await query(c, "select module_papers.clear_demo() as result");
      expect(cleared[0]!.result).toEqual({ documents: 3 });

      // The 1.8.0 down restores 1.7.0 without deleting the real document.
      await c.query("set local search_path = module_papers, public");
      await c.query(await readFile(resolve(ROOT, "sql/010-model-renewals.down.sql"), "utf8"));
      await c.query("reset search_path");
      const { rows: columns } = await query(
        c,
        `select table_name, column_name from information_schema.columns
          where table_schema = 'module_papers'
            and ((table_name = 'papers' and column_name = 'title')
              or (table_name = 'paper_renewals' and column_name = 'number_last4'))`,
      );
      expect(columns).toEqual([]);
      const { rows: restored } = await query(
        c,
        "select subject from module_papers.papers where id = $1",
        [docId],
      );
      expect(restored).toEqual([{ subject: "Pasaporte de Ana" }]);
      const { rows: afterDown } = await query(
        c,
        `select count(*)::int as total,
                count(*) filter (where key = 'personal.card')::int as cards,
                max(sort_order) filter (where key = 'other.other')::int as fallback_order
           from module_papers.paper_categories`,
      );
      expect(afterDown[0]).toEqual({ total: 38, cards: 0, fallback_order: 38 });
    });
  });

  it("upgrades 1.8.0 to 1.9.0 defaulting alert_days to 60/30/7, enforces the constraint and reverses cleanly", async () => {
    await inRollback(async (c) => {
      const full = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as Record<
        string,
        unknown
      > & { migrations: { version: string }[] };
      const admin = await session(c, "admin", "alert-days-upgrade");
      const superAdmin = await session(c, "super_admin", "alert-days-super");
      const previous = {
        ...full,
        version: "1.8.0",
        migrations: full.migrations.filter((migration) => migration.version !== "1.9.0"),
      };
      const { rows: installed } = await query(
        c,
        "select 1 from public.module_registry where key = 'papers'",
      );
      if (installed[0]) {
        await uninstallModule(moduleDeps(c), { ...superAdmin }, "papers", full, true);
      }
      await installModule(moduleDeps(c), admin, previous);
      await activateModule(moduleDeps(c), admin, "papers");

      const ana = await session(c, "user", "alert-days-ana");
      const { rows: docs } = await query(
        c,
        `insert into module_papers.papers
           (category_key, title, expires_on, owner_id, created_by)
         values ('personal.passport', 'Pasaporte de Ana', '2034-01-02', $1, $1)
         returning id`,
        [ana.userId],
      );
      const docId = String(docs[0]!.id);

      const upgraded = await upgradeModule(moduleDeps(c), admin, "papers", full);
      expect(upgraded.version).toBe("1.9.0");
      const { rows: migrated } = await query(
        c,
        "select alert_days from module_papers.papers where id = $1",
        [docId],
      );
      expect(migrated[0]!.alert_days).toEqual([60, 30, 7]);

      for (const invalid of ["{}", "{0}", "{366}", "{30,30}", "{1,2,3,4,5,6,7,8,9,10,11}"]) {
        await c.query("savepoint invalid_alert_days");
        await expect(
          query(c, "update module_papers.papers set alert_days = $2::int[] where id = $1", [
            docId,
            invalid,
          ]),
        ).rejects.toThrow();
        await c.query("rollback to savepoint invalid_alert_days");
        await c.query("release savepoint invalid_alert_days");
      }
      await query(c, "update module_papers.papers set alert_days = $2::int[] where id = $1", [
        docId,
        "{90,14,1}",
      ]);
      const { rows: stored } = await query(
        c,
        "select alert_days from module_papers.papers where id = $1",
        [docId],
      );
      expect(stored[0]!.alert_days).toEqual([90, 14, 1]);

      await c.query("set local search_path = module_papers, public");
      await c.query(await readFile(resolve(ROOT, "sql/011-alert-days.down.sql"), "utf8"));
      await c.query("reset search_path");
      const { rows: columns } = await query(
        c,
        `select column_name from information_schema.columns
          where table_schema = 'module_papers' and table_name = 'papers'
            and column_name = 'alert_days'`,
      );
      expect(columns).toEqual([]);
      const { rows: kept } = await query(
        c,
        "select title from module_papers.papers where id = $1",
        [docId],
      );
      expect(kept).toEqual([{ title: "Pasaporte de Ana" }]);
    });
  });
});
