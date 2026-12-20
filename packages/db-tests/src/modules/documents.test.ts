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
  type ModulesDeps,
} from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";

/** The real Documents package: manifest, digests, DDL, RLS and seed as shipped. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../documents");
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
    "select 1 from public.module_registry where key = 'documents'",
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c), { ...superAdmin }, "documents", manifest, true);
  }
  await installModule(moduleDeps(c), admin, manifest);
  await activateModule(moduleDeps(c), admin, "documents");

  const ana = await session(c, "user", "ana");
  const luis = await session(c, "user", "luis");
  const adminMember = await session(c, "admin", "admin-member");

  const { rows: holderRows } = await query(
    c,
    `insert into module_documents.holders (display_name, user_id, created_by)
     values ('Ana', $1, $1), ('Luis', $2, $2), ('Casa', null, $1)
     returning id, display_name`,
    [ana.userId, luis.userId],
  );
  const holderId = (name: string) =>
    String(holderRows.find((row) => row.display_name === name)!.id);
  const { rows: docRows } = await query(
    c,
    `insert into module_documents.documents
       (holder_id, category_key, subject, issuer, number_last4, issued_on, expires_on, state, visibility, created_by)
     values
       ($1, 'personal.dni', null, 'Policía', '1234', '2024-01-02', '2034-01-02', 'pending', 'household', $3),
       ($1, 'personal.passport', null, 'Policía', '5678', '2025-03-04', '2035-03-04', 'pending', 'private', $3),
       ($2, 'vehicle.insurance', 'Coche de Luis', 'Seguros SL', '9999', '2025-01-01', '2027-01-01', 'pending', 'private', $4),
       ($2, 'home.lease', null, null, null, '2026-01-01', '2027-01-01', 'in_progress', 'household', $4),
       ($5, 'other.other', null, null, null, null, null, 'pending', 'household', $3)
     returning id, holder_id, category_key`,
    [holderId("Ana"), holderId("Luis"), ana.userId, luis.userId, holderId("Casa")],
  );
  const docId = (category: string) =>
    String(docRows.find((row) => row.category_key === category)!.id);
  await query(
    c,
    `insert into module_documents.document_numbers (document_id, number)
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
    holderId,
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
          where table_schema = 'module_documents' and table_type = 'BASE TABLE'
          order by table_name`,
      );
      expect(tables.map((row) => row.table_name)).toEqual([
        "document_categories",
        "document_event_links",
        "document_numbers",
        "document_renewals",
        "documents",
        "holders",
      ]);

      const { rows: rls } = await query(
        c,
        `select t.table_name,
                c.relrowsecurity as enabled
           from information_schema.tables t
           join pg_class c on c.relname = t.table_name
           join pg_namespace n on n.oid = c.relnamespace and n.nspname = t.table_schema
          where t.table_schema = 'module_documents' and t.table_type = 'BASE TABLE'
          order by t.table_name`,
      );
      expect(rls).toHaveLength(6);
      expect(rls.every((row) => row.enabled === true)).toBe(true);

      const { rows: groups } = await query(
        c,
        `select count(distinct group_key)::int as total from module_documents.document_categories`,
      );
      const { rows: categories } = await query(
        c,
        `select count(*)::int as total,
                count(*) filter (where is_fallback)::int as fallback,
                count(*) filter (where is_fallback and key <> 'other.other')::int as wrong_fallback
           from module_documents.document_categories`,
      );
      expect(groups[0]!.total).toBe(5);
      expect(categories[0]).toEqual({ total: 17, fallback: 1, wrong_fallback: 0 });

      const { rows: seed } = await query(
        c,
        `select key, group_key, label, sort_order, is_fallback
           from module_documents.document_categories
          where key in ('personal.dni', 'vehicle.insurance', 'home.lease',
                        'health_travel.visa', 'other.other')
          order by key`,
      );
      expect(seed).toEqual([
        { key: "health_travel.visa", group_key: "health_travel", label: "Visa", sort_order: 15, is_fallback: false },
        { key: "home.lease", group_key: "home", label: "Lease agreement", sort_order: 11, is_fallback: false },
        { key: "other.other", group_key: "other", label: "Other", sort_order: 17, is_fallback: true },
        { key: "personal.dni", group_key: "personal", label: "Identity card", sort_order: 1, is_fallback: false },
        { key: "vehicle.insurance", group_key: "vehicle", label: "Vehicle insurance", sort_order: 7, is_fallback: false },
      ]);

      const { rows: localeRows } = await query(
        c,
        `select locale, count(*)::int as total
           from public.translations
          where source = 'module:documents'
          group by locale order by locale`,
      );
      expect(localeRows.map((row) => row.locale).sort()).toEqual([...LOCALES].sort());
      expect(localeRows.every((row) => Number(row.total) >= 34)).toBe(true);

      const { rows: translated } = await query(
        c,
        `select text_en, translated_text
           from public.translations
          where source = 'module:documents' and locale = 'es'
            and text_en in ('Documents', 'Identity card', 'Vehicle', 'In progress',
                            'Default visibility', 'Renew: {document}')
          order by text_en`,
      );
      expect(translated).toEqual([
        { text_en: "Default visibility", translated_text: "Visibilidad por defecto" },
        { text_en: "Documents", translated_text: "Documentos" },
        { text_en: "Identity card", translated_text: "DNI" },
        { text_en: "In progress", translated_text: "En trámite" },
        { text_en: "Renew: {document}", translated_text: "Renovar: {document}" },
        { text_en: "Vehicle", translated_text: "Vehículo" },
      ]);

      const { rows: registry } = await query(
        c,
        "select public_names, version from public.module_registry where key = 'documents'",
      );
      expect(registry[0]!.version).toBe("1.3.0");
      expect(registry[0]!.public_names).toEqual({
        en: "Documents",
        es: "Documentos",
        ca: "Documents",
        it: "Documenti",
        fr: "Documents",
        de: "Dokumente",
        pt: "Documentos",
        gl: "Documentos",
        eu: "Dokumentuak",
      });
      const { rows: appliedMigrations } = await query(
        c,
        `select version from public.module_migrations
          where module_key = 'documents' and direction = 'up'
          order by version`,
      );
      expect(appliedMigrations.map((row) => row.version)).toEqual(["1.0.0", "1.1.0", "1.2.0", "1.3.0"]);

      const { rows: settings } = await query(
        c,
        `select c.source, c.label as category_label, s.key, s.value, s.is_public
           from public.settings_categories c
           join public.settings s on s.category_key = c.category_key
          where c.category_key = 'documents'`,
      );
      expect(settings).toEqual([
        {
          source: "module:documents",
          category_label: "Documents",
          key: "documents.default_visibility",
          value: "household",
          is_public: false,
        },
      ]);

      // No profile FK can block purging a user: every FK to profiles is set null.
      const { rows: fks } = await query(
        c,
        `select c.conname
           from pg_constraint c
           join pg_class t on t.oid = c.conrelid
           join pg_namespace n on n.oid = t.relnamespace
          where c.contype = 'f' and n.nspname = 'module_documents'
            and c.confrelid = 'public.profiles'::regclass and c.confdeltype <> 'n'`,
      );
      expect(fks).toHaveLength(0);

      await uninstallModule(moduleDeps(c), superAdmin, "documents", manifest, true);
      const { rows: gone } = await query(
        c,
        "select 1 from pg_namespace where nspname = 'module_documents'",
      );
      expect(gone).toHaveLength(0);
      const { rows: copy } = await query(
        c,
        "select 1 from public.translations where source = 'module:documents'",
      );
      expect(copy).toHaveLength(0);
      const { rows: row } = await query(
        c,
        "select 1 from public.module_registry where key = 'documents'",
      );
      expect(row).toHaveLength(0);
      const { rows: category } = await query(
        c,
        "select 1 from public.settings_categories where category_key = 'documents'",
      );
      expect(category).toHaveLength(0);
    });
  });

  it("isolates private documents by holder user and hides numbers from authenticated callers", async () => {
    await inRollback(async (c) => {
      const { ana, luis, adminMember, holderId, docId } = await setup(c);
      const allDocs = [
        docId("personal.dni"),
        docId("personal.passport"),
        docId("vehicle.insurance"),
        docId("home.lease"),
        docId("other.other"),
      ].sort();

      await impersonate(c, ana.userId);
      expect((await query(c, "select id from module_documents.holders")).rows).toHaveLength(3);
      expect(
        (await query(c, "select id from module_documents.my_holders")).rows.map((row) => String(row.id)),
      ).toEqual([holderId("Ana")]);
      const anaVisible = (
        await query(c, "select id from module_documents.documents")
      ).rows.map((row) => String(row.id)).sort();
      // Household documents are visible; Ana's private document is visible; Luis's private one is not.
      expect(anaVisible).toEqual(
        [docId("personal.dni"), docId("personal.passport"), docId("home.lease"), docId("other.other")].sort(),
      );
      expect(anaVisible).not.toContain(docId("vehicle.insurance"));
      expect(
        (await query(c, "select id from module_documents.my_documents")).rows.map((row) => String(row.id)).sort(),
      ).toEqual(anaVisible);
      expect(anaVisible).toHaveLength(4);
      expect(anaVisible.every((id) => allDocs.includes(id))).toBe(true);

      // The catalogue is readable by any authenticated caller; writes are not.
      expect(
        Number((await query(c, "select count(*)::int as total from module_documents.document_categories")).rows[0]!.total),
      ).toBe(17);
      const updatedCategory = await c.query(
        "update module_documents.document_categories set label = 'Hacked' where key = 'other.other'",
      );
      expect(updatedCategory.rowCount).toBe(0);
      const deletedCategory = await c.query(
        "delete from module_documents.document_categories where key = 'other.other'",
      );
      expect(deletedCategory.rowCount).toBe(0);
      await c.query("savepoint category_insert");
      await expect(
        c.query(
          "insert into module_documents.document_categories (key, group_key, label, sort_order) values ('personal.new', 'personal', 'New', 99)",
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint category_insert");

      // The full number table returns no rows to any authenticated caller, even its owner.
      expect(
        (await query(c, "select document_id from module_documents.document_numbers")).rows,
      ).toHaveLength(0);

      // No write policy on documents: update and delete filter every row.
      const updated = await c.query(
        "update module_documents.documents set subject = 'Hacked' where id = $1",
        [docId("personal.dni")],
      );
      expect(updated.rowCount).toBe(0);
      const deleted = await c.query(
        "delete from module_documents.documents where id = $1",
        [docId("personal.dni")],
      );
      expect(deleted.rowCount).toBe(0);
      await c.query("savepoint document_insert");
      await expect(
        c.query(
          `insert into module_documents.documents (holder_id, category_key)
           values ($1, 'personal.dni')`,
          [holderId("Ana")],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint document_insert");

      await c.query("reset role");
      await impersonate(c, adminMember.userId);
      // The administration role is not an exception: a foreign private document stays hidden.
      expect(
        (await query(c, "select id from module_documents.documents")).rows.map((row) => String(row.id)),
      ).not.toContain(docId("vehicle.insurance"));
      expect(
        (await query(c, "select document_id from module_documents.document_numbers")).rows,
      ).toHaveLength(0);

      await c.query("reset role");
      await impersonate(c, luis.userId);
      expect(
        (await query(c, "select id from module_documents.documents")).rows.map((row) => String(row.id)).sort(),
      ).toEqual(
        [docId("personal.dni"), docId("vehicle.insurance"), docId("home.lease"), docId("other.other")].sort(),
      );
      expect(
        (await query(c, "select document_id from module_documents.document_numbers")).rows,
      ).toHaveLength(0);

      await c.query("reset role");
      expect(
        (await query(c, "select document_id from module_documents.document_numbers")).rows,
      ).toHaveLength(2);
      await c.query("set local role service_role");
      expect(
        (await query(c, "select document_id from module_documents.document_numbers")).rows,
      ).toHaveLength(2);
      await c.query("reset role");
    });
  });

  it("enforces the closed catalogue, state, visibility and date constraints", async () => {
    await inRollback(async (c) => {
      const { ana, holderId } = await setup(c);

      // A category outside the closed catalogue is rejected.
      await c.query("savepoint unknown_category");
      await expect(
        c.query(
          "insert into module_documents.documents (holder_id, category_key) values ($1, 'personal.unknown')",
          [holderId("Ana")],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint unknown_category");

      // Active holder names are unique case-insensitively; archiving frees the name.
      await c.query("savepoint duplicate_holder");
      await expect(
        c.query(
          "insert into module_documents.holders (display_name) values ('  ana ')",
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint duplicate_holder");
      await query(c, "update module_documents.holders set archived_at = now() where display_name = 'Ana'");
      await expect(
        query(c, "insert into module_documents.holders (display_name) values ('Ana')"),
      ).resolves.toBeDefined();

      // A holder with documents cannot be deleted.
      await c.query("savepoint holder_restrict");
      await expect(
        c.query("delete from module_documents.holders where id = $1", [holderId("Luis")]),
      ).rejects.toThrow();
      await c.query("rollback to savepoint holder_restrict");

      // Closed state and visibility, date order, and the state invariants.
      const badDocuments = [
        "insert into module_documents.documents (holder_id, category_key, state) values ($H, 'other.other', 'done')",
        "insert into module_documents.documents (holder_id, category_key, visibility) values ($H, 'other.other', 'public')",
        "insert into module_documents.documents (holder_id, category_key, issued_on, expires_on) values ($H, 'other.other', '2030-01-02', '2030-01-01')",
        "insert into module_documents.documents (holder_id, category_key, state) values ($H, 'other.other', 'renewed')",
        "insert into module_documents.documents (holder_id, category_key, state, renewed_at) values ($H, 'other.other', 'renewed', now())",
        "insert into module_documents.documents (holder_id, category_key, state) values ($H, 'other.other', 'in_progress')",
        "insert into module_documents.documents (holder_id, category_key, subject) values ($H, 'other.other', '   ')",
        "insert into module_documents.documents (holder_id, category_key, subject) values ($H, 'other.other', '" + "x".repeat(61) + "')",
        "insert into module_documents.documents (holder_id, category_key, issuer) values ($H, 'other.other', '" + "x".repeat(81) + "')",
        "insert into module_documents.documents (holder_id, category_key, number_last4) values ($H, 'other.other', '12345')",
      ];
      for (const [index, sql] of badDocuments.entries()) {
        await c.query(`savepoint bad_document_${index}`);
        await expect(
          c.query(sql.replace("$H", `'${holderId("Ana")}'`)),
          sql,
        ).rejects.toThrow();
        await c.query(`rollback to savepoint bad_document_${index}`);
      }

      // A renewed document with its new date and timestamp is accepted; the
      // number row cascades when the document is deleted.
      const { rows: renewed } = await query(
        c,
        `insert into module_documents.documents
           (holder_id, category_key, state, expires_on, renewed_at)
         values ($1, 'other.other', 'renewed', '2036-01-01', now())
         returning id`,
        [holderId("Ana")],
      );
      const renewedId = String(renewed[0]!.id);
      await query(
        c,
        "insert into module_documents.document_numbers (document_id, number) values ($1, 'X-1')",
        [renewedId],
      );
      await query(c, "delete from module_documents.documents where id = $1", [renewedId]);
      expect(
        (await query(c, "select document_id from module_documents.document_numbers where document_id = $1", [renewedId])).rows,
      ).toHaveLength(0);
    });
  });
});
