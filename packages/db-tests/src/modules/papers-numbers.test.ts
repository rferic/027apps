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
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import {
  getDocumentSummary,
  listDocumentSummaries,
  revealDocumentNumber,
  saveDocumentNumber,
} from "@027apps/papers/service.js";
import { listHolders, updateHolder } from "@027apps/papers/holders.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";

/** Documents numbers (task 03): separate table, last4 projection and reveal. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../papers");
const email = (name: string) => `documents-numbers-${name}-${Date.now()}-${Math.random()}@test.local`;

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

function documentsDeps(c: ClientBase) {
  const db: QueryClient = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  let savepoints = 0;
  return {
    db,
    withTransaction: async <T,>(fn: (tx: QueryClient) => Promise<T>): Promise<T> => {
      const name = `documents_numbers_${++savepoints}`;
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
  const { rows: holders } = await query(
    c,
    `insert into module_papers.paper_holders (display_name, user_id, owner_id, created_by)
     values ('Ana', $1, $1, $1), ('Luis', $2, $2, $2)
     returning id, display_name`,
    [ana.userId, luis.userId],
  );
  const holderId = (name: string) =>
    String(holders.find((row) => row.display_name === name)!.id);
  const { rows: docs } = await query(
    c,
    `insert into module_papers.papers
       (holder_id, category_key, subject, number_last4, expires_on, owner_id, created_by)
     values
       ($1, 'personal.dni', null, '678Z', '2034-01-02', $3, $3),
       ($1, 'personal.passport', null, 'T-42', '2035-03-04', $3, $3),
       ($2, 'vehicle.insurance', 'Coche de Luis', '9999', '2027-01-01', $4, $4)
     returning id, category_key`,
    [holderId("Ana"), holderId("Luis"), ana.userId, luis.userId],
  );
  const docId = (category: string) =>
    String(docs.find((row) => row.category_key === category)!.id);
  await query(
    c,
    `insert into module_papers.paper_numbers (document_id, number)
     values ($1, '12345678Z'), ($2, 'PASSPORT-42'), ($3, 'LUIS-9999')`,
    [docId("personal.dni"), docId("personal.passport"), docId("vehicle.insurance")],
  );
  return { manifest, admin, superAdmin, ana, luis, adminMember, holderId, docId };
}

const DNI_NUMBER = "12345678Z";
const PASSPORT_NUMBER = "PASSPORT-42";
const LUIS_NUMBER = "LUIS-9999";

describe("documents numbers", () => {
  it("keeps paper_numbers without an authenticated policy and readable only by service_role", async () => {
    await inRollback(async (c) => {
      const { ana, adminMember, docId } = await setup(c);

      const { rows: policies } = await query(
        c,
        `select policyname from pg_policies
          where schemaname = 'module_papers' and tablename = 'paper_numbers'`,
      );
      expect(policies).toEqual([]);

      const { rows: rls } = await query(
        c,
        `select c.relrowsecurity as enabled
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'module_papers' and c.relname = 'paper_numbers'`,
      );
      expect(rls[0]!.enabled).toBe(true);

      for (const caller of [ana, adminMember]) {
        await c.query("reset role");
        await impersonate(c, caller.userId);
        expect(
          (await query(c, "select document_id, number from module_papers.paper_numbers")).rows,
        ).toHaveLength(0);
      }
      await c.query("reset role");
      expect(
        (await query(c, "select document_id, number from module_papers.paper_numbers")).rows,
      ).toHaveLength(3);
      await c.query("set local role service_role");
      expect(
        (await query(c, "select document_id, number from module_papers.paper_numbers")).rows,
      ).toEqual(
        expect.arrayContaining([
          { document_id: docId("personal.dni"), number: DNI_NUMBER },
          { document_id: docId("personal.passport"), number: PASSPORT_NUMBER },
          { document_id: docId("vehicle.insurance"), number: LUIS_NUMBER },
        ]),
      );
      await c.query("reset role");
    });
  });

  it("writes the normalized number apart and derives number_last4 on write", async () => {
    await inRollback(async (c) => {
      const { ana, luis, docId } = await setup(c);
      const deps = documentsDeps(c);
      const id = docId("personal.dni");

      const saved = await saveDocumentNumber(deps, ana.userId, id, "  ab\t1234  z ");
      expect(saved).toEqual({ id, number_last4: "34 Z" });

      const { rows: stored } = await query(
        c,
        `select d.number_last4, n.number
           from module_papers.papers d
           left join module_papers.paper_numbers n on n.document_id = d.id
          where d.id = $1`,
        [id],
      );
      expect(stored[0]).toEqual({ number_last4: "34 Z", number: "AB 1234 Z" });

      // Updating replaces the single number row without duplicating it.
      const updated = await saveDocumentNumber(deps, ana.userId, id, "XY-9999");
      expect(updated).toEqual({ id, number_last4: "9999" });
      const { rows: count } = await query(
        c,
        "select count(*)::int as total from module_papers.paper_numbers where document_id = $1",
        [id],
      );
      expect(count[0]!.total).toBe(1);

      // Clearing the number removes the full row and the last four characters.
      const cleared = await saveDocumentNumber(deps, ana.userId, id, null);
      expect(cleared).toEqual({ id, number_last4: null });
      const { rows: afterClear } = await query(
        c,
        `select d.number_last4, n.number
           from module_papers.papers d
           left join module_papers.paper_numbers n on n.document_id = d.id
          where d.id = $1`,
        [id],
      );
      expect(afterClear[0]).toEqual({ number_last4: null, number: null });

      // Validation and owner-only access still apply to writes.
      expect(await codeOf(() => saveDocumentNumber(deps, ana.userId, id, "x".repeat(41)))).toBe(
        "validation_failed",
      );
      expect(await codeOf(() => saveDocumentNumber(deps, ana.userId, docId("vehicle.insurance"), "1"))).toBe(
        "not_found",
      );
      const luisPrivate = await saveDocumentNumber(deps, luis.userId, docId("vehicle.insurance"), "luis-1");
      expect(luisPrivate.number_last4).toBe("IS-1");
    });
  });

  it("lists and details only the last four characters and never queries paper_numbers", async () => {
    await inRollback(async (c) => {
      const { ana, docId } = await setup(c);
      const base = documentsDeps(c);
      const statements: string[] = [];
      const deps = {
        ...base,
        db: {
          query: (sql: string, params?: unknown[]) => {
            statements.push(sql);
            return base.db.query(sql, params);
          },
        },
      };

      const listed = await listDocumentSummaries(deps, ana.userId);
      const ids = listed.map((row) => row.id).sort();
      expect(ids).toEqual(
        [docId("personal.dni"), docId("personal.passport")].sort(),
      );
      const dni = listed.find((row) => row.id === docId("personal.dni"))!;
      expect(dni.number_last4).toBe("678Z");
      for (const row of listed) {
        expect(row).not.toHaveProperty("number");
      }
      const serialized = JSON.stringify(listed);
      expect(serialized).not.toContain(DNI_NUMBER);
      expect(serialized).not.toContain(PASSPORT_NUMBER);

      const detail = await getDocumentSummary(deps, ana.userId, docId("personal.dni"));
      expect(detail.number_last4).toBe("678Z");
      expect(detail).not.toHaveProperty("number");
      expect(JSON.stringify(detail)).not.toContain(DNI_NUMBER);
      expect(statements.some((sql) => sql.includes("paper_numbers"))).toBe(false);

      // Another user's document is not in the list and 404s on detail.
      expect(listed.some((row) => row.id === docId("vehicle.insurance"))).toBe(false);
      expect(await codeOf(() => getDocumentSummary(deps, ana.userId, docId("vehicle.insurance")))).toBe(
        "not_found",
      );
    });
  });

  it("reveals the full number only through the owner-checked use case", async () => {
    await inRollback(async (c) => {
      const { ana, luis, adminMember, docId } = await setup(c);
      const deps = documentsDeps(c);

      await expect(revealDocumentNumber(deps, ana.userId, docId("personal.dni"))).resolves.toEqual({
        number: DNI_NUMBER,
      });
      await expect(
        revealDocumentNumber(deps, ana.userId, docId("personal.passport")),
      ).resolves.toEqual({ number: PASSPORT_NUMBER });

      // Another user's document is a uniform 404, even for an admin member.
      for (const caller of [luis, adminMember]) {
        expect(await codeOf(() => revealDocumentNumber(deps, caller.userId, docId("personal.passport")))).toBe(
          "not_found",
        );
      }
      await expect(
        revealDocumentNumber(deps, luis.userId, docId("vehicle.insurance")),
      ).resolves.toEqual({ number: LUIS_NUMBER });
      expect(await codeOf(() => revealDocumentNumber(deps, ana.userId, docId("vehicle.insurance")))).toBe(
        "not_found",
      );
      expect(await codeOf(() => revealDocumentNumber(deps, ana.userId, "00000000-0000-4000-8000-000000000000"))).toBe(
        "not_found",
      );

      // A document without a number has nothing to reveal, and a purged number
      // disappears while its last four characters stay in the listing.
      const { rows: holderRows } = await query(
        c,
        "select holder_id from module_papers.papers where id = $1",
        [docId("personal.dni")],
      );
      const { rows: bare } = await query(
        c,
        `insert into module_papers.papers (holder_id, category_key, owner_id)
         values ($1, 'other.other', $2) returning id`,
        [holderRows[0]!.holder_id, ana.userId],
      );
      const bareId = String(bare[0]!.id);
      expect(await codeOf(() => revealDocumentNumber(deps, ana.userId, bareId))).toBe("not_found");

      await query(
        c,
        "delete from module_papers.paper_numbers where document_id = $1",
        [docId("personal.dni")],
      );
      expect(await codeOf(() => revealDocumentNumber(deps, ana.userId, docId("personal.dni")))).toBe(
        "not_found",
      );
      const detail = await getDocumentSummary(deps, ana.userId, docId("personal.dni"));
      expect(detail.number_last4).toBe("678Z");
    });
  });

  it("scopes holders by owner and relinking never transfers document access", async () => {
    await inRollback(async (c) => {
      const { ana, luis, holderId, docId } = await setup(c);
      const deps = documentsDeps(c);

      // Luis cannot see or change Ana's holders or documents.
      const luisHolders = await listHolders(deps, luis.userId);
      expect(luisHolders.map((holder) => holder.display_name)).toEqual(["Luis"]);
      expect(await codeOf(() => updateHolder(deps, luis.userId, holderId("Ana"), { user_id: luis.userId }))).toBe(
        "not_found",
      );
      expect(await codeOf(() => updateHolder(deps, luis.userId, holderId("Ana"), { archived: true }))).toBe(
        "not_found",
      );

      // Ana may relink her holder to Luis as informational metadata, but the
      // holder and document stay hers and Luis still cannot reach them.
      const relinked = await updateHolder(deps, ana.userId, holderId("Ana"), { user_id: luis.userId });
      expect(relinked.user_id).toBe(luis.userId);
      expect(
        (await listHolders(deps, ana.userId)).map((holder) => holder.display_name),
      ).toEqual(["Ana"]);
      expect(await codeOf(() => getDocumentSummary(deps, luis.userId, docId("personal.passport")))).toBe(
        "not_found",
      );
      const own = await getDocumentSummary(deps, ana.userId, docId("personal.passport"));
      expect(own.holder_name).toBe("Ana");
      expect(own.number_last4).toBe("T-42");
    });
  });

});
