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
import { purgeUser, type UsersDeps } from "@027apps/core/users/service.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { createEventLinkAdapter } from "@027apps/dates/port.js";
import { purgeUserPapers } from "@027apps/papers/purge.js";
import {
  archiveDocument,
  createDocument,
  deleteDocument,
  startRenewal,
  type DocumentsDeps,
} from "@027apps/papers/service.js";
import type { EventLinkPort } from "@027apps/core/api/event-links.js";

/**
 * D16 / F-04 option B: purging a user physically deletes their Papers data
 * (active and archived documents, numbers, renewals and event links) and
 * resolves the linked Dates projections, without touching another user's
 * papers or shared event content.
 */
const PAPERS_ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../papers");
const DATES_ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../dates");
const uniq = () => `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const NOW = new Date("2026-12-20T10:00:00.000Z");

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

function queryClient(c: ClientBase): QueryClient {
  return { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
}

function moduleDeps(c: ClientBase, root: string): ModulesDeps {
  const db = queryClient(c);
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
    moduleRoot: () => root,
    readFile: (path) => readFile(path, "utf8"),
  };
}

async function session(
  c: ClientBase,
  role: "super_admin" | "admin" | "user",
  name: string = role,
): Promise<Caller & { kind: "session"; email: string }> {
  const email = `papers-purge-${name}-${uniq()}@test.local`;
  const { id } = await createTestUser(c, { email, role });
  return { kind: "session", userId: id, role, email };
}

async function installAndActivate(
  c: ClientBase,
  root: string,
  key: "dates" | "papers",
  admin: Caller,
  superAdmin: Caller,
): Promise<void> {
  const manifest = JSON.parse(await readFile(resolve(root, "manifest.json"), "utf8"));
  const { rows: installed } = await query(
    c,
    "select 1 from public.module_registry where key = $1",
    [key],
  );
  if (installed[0]) {
    await uninstallModule(moduleDeps(c, root), superAdmin, key, manifest, true);
  }
  await installModule(moduleDeps(c, root), admin, manifest);
  await activateModule(moduleDeps(c, root), admin, key);
}

interface Setup {
  admin: Caller & { kind: "session" };
  superAdmin: Caller & { kind: "session" };
  ana: Caller & { kind: "session"; userId: string };
  luis: Caller & { kind: "session"; userId: string };
}

async function setup(c: ClientBase): Promise<Setup> {
  const admin = await session(c, "admin", "admin");
  const superAdmin = await session(c, "super_admin", "super");
  await installAndActivate(c, DATES_ROOT, "dates", admin, superAdmin);
  await installAndActivate(c, PAPERS_ROOT, "papers", admin, superAdmin);
  const ana = await session(c, "user", "ana");
  const luis = await session(c, "user", "luis");
  return { admin, superAdmin, ana, luis };
}

/** Real Dates adapter injected as the port, without relying on global registration. */
function realDatesPort(): (options: { caller: Caller; db: QueryClient }) => Promise<EventLinkPort> {
  return async ({ caller, db }) => {
    const adapter = createEventLinkAdapter({ caller, db });
    return {
      available: async () => true,
      create: adapter.create,
      update: adapter.update,
      get: adapter.get,
      remove: adapter.remove,
    };
  };
}

function unavailableDatesPort(): (options: {
  caller: Caller;
  db: QueryClient;
}) => Promise<EventLinkPort> {
  return async () => ({
    available: async () => false,
    create: async () => {
      throw new Error("unavailable");
    },
    update: async () => {
      throw new Error("unavailable");
    },
    get: async () => {
      throw new Error("unavailable");
    },
    remove: async () => {
      throw new Error("unavailable");
    },
  });
}

function documentsDeps(
  c: ClientBase,
  resolver: (options: { caller: Caller; db: QueryClient }) => Promise<EventLinkPort> = realDatesPort(),
): DocumentsDeps {
  return {
    db: queryClient(c),
    now: () => NOW,
    timezone: "UTC",
    locale: "en",
    resolveEventLinkPort: resolver,
  };
}

async function countOf(c: ClientBase, sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await query(c, sql, params);
  return Number(Object.values(rows[0] ?? { n: 0 })[0] ?? 0);
}

async function eventRow(c: ClientBase, recordId: string) {
  const { rows } = await query(
    c,
    `select id, title, source_module_key, source_record_id, source_field
       from module_dates.dates_events
      where source_module_key = 'papers' and source_record_id = $1`,
    [recordId],
  );
  return rows[0] ?? null;
}

describe("Papers user purge (D16 option B)", () => {
  it("deletes active and archived documents, numbers, renewals and links, resolves Dates projections and leaves the other user intact", async () => {
    await inRollback(async (c) => {
      const { superAdmin, ana, luis } = await setup(c);
      const deps = documentsDeps(c);

      // Ana: an active linked document with full number and an open renewal.
      const anaActive = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        title: "Ana DNI",
        expires_on: "2030-01-01",
        number: "ANA-1234",
        alerts_enabled: true,
      });
      await startRenewal(deps, ana.userId, anaActive.document.id);
      const anaActiveEvent = await eventRow(c, anaActive.document.id);
      expect(anaActiveEvent).not.toBeNull();

      // Ana: an archived linked document with full number.
      const anaArchived = await createDocument(deps, ana.userId, {
        category_key: "vehicle.inspection",
        title: "Ana ITV",
        expires_on: "2030-02-01",
        number: "ANA-9999",
        alerts_enabled: true,
      });
      await archiveDocument(deps, ana.userId, anaArchived.document.id, true);
      expect(await eventRow(c, anaArchived.document.id)).not.toBeNull();

      // Ana: a document deleted while the bridge was down leaves a pending
      // removal link (document_id null) whose Dates event must still be removed.
      const anaPending = await createDocument(deps, ana.userId, {
        category_key: "health.medical_insurance",
        title: "Ana medical",
        expires_on: "2030-04-01",
        alerts_enabled: true,
      });
      const pendingEvent = await eventRow(c, anaPending.document.id);
      expect(pendingEvent).not.toBeNull();
      const pendingDeleted = await deleteDocument(
        documentsDeps(c, unavailableDatesPort()),
        ana.userId,
        anaPending.document.id,
      );
      expect(pendingDeleted.pending_removal).toBe(true);

      // Ana: an unlinked document (must be deleted even with no event link).
      const anaPlain = await createDocument(deps, ana.userId, {
        category_key: "other.other",
        title: "Ana plain",
        expires_on: "2030-05-01",
      });

      // Luis: his own linked document, number, renewal and Dates event.
      const luisDoc = await createDocument(deps, luis.userId, {
        category_key: "home.insurance",
        title: "Luis home",
        expires_on: "2031-03-01",
        number: "LUIS-5555",
        alerts_enabled: true,
      });
      const luisEvent = await eventRow(c, luisDoc.document.id);
      expect(luisEvent).not.toBeNull();
      await query(
        c,
        `insert into module_papers.paper_renewals
           (document_id, expires_before, started_on, actor_id, number_last4)
         values ($1, '2031-03-01', '2026-01-01', $2, '5555')`,
        [luisDoc.document.id, ana.userId],
      );

      // Luis's paper was created/updated by Ana: it belongs to Luis, so the
      // purge must keep it and only let the FK null Ana's attribution.
      const { rows: luisFromAnaRows } = await query(
        c,
        `insert into module_papers.papers
           (category_key, title, expires_on, state, owner_id, created_by, updated_by)
         values ('personal.passport', 'Luis from Ana', '2032-01-01', 'pending', $1, $2, $2)
         returning id`,
        [luis.userId, ana.userId],
      );
      const luisFromAnaId = String(luisFromAnaRows[0]!.id);
      await query(
        c,
        `insert into module_papers.paper_event_links
           (record_id, document_id, source_field, synced_expires_on, created_by)
         values ($1, $1, 'expires_on', '2032-01-01', $2)`,
        [luisFromAnaId, ana.userId],
      );

      // Ana is a participant in Luis's event: the shared event belongs to Luis
      // and must survive, with Ana's participant user_id nulled by its FK.
      await query(
        c,
        `insert into module_dates.dates_event_participants
           (event_id, display_name, user_id, sort_order)
         values ($1, 'Ana', $2, 1)`,
        [luisEvent!.id, ana.userId],
      );
      // Luis is a participant in Ana's active projected event: that projection
      // belongs to Ana's document and is removed with it.
      await query(
        c,
        `insert into module_dates.dates_event_participants
           (event_id, display_name, user_id, sort_order)
         values ($1, 'Luis', $2, 1)`,
        [anaActiveEvent!.id, luis.userId],
      );

      await query(c, "update public.profiles set deactivated_at = now() where id = $1", [
        ana.userId,
      ]);

      // The hook runs inside the purge transaction, while Ana still resolves,
      // before `auth.users` is deleted.
      const order: string[] = [];
      let hookResult: Awaited<ReturnType<typeof purgeUserPapers>> | null = null;
      const usersDeps: UsersDeps = {
        db: queryClient(c),
        prePurge: async (txDb, userId) => {
          order.push("prePurge:start");
          const { rows } = await query(c, "select 1 from auth.users where id = $1", [userId]);
          expect(rows).toHaveLength(1);
          hookResult = await purgeUserPapers(txDb, userId, {
            resolveEventLinkPort: realDatesPort(),
          });
          order.push("prePurge:done");
        },
      };
      await purgeUser(usersDeps, superAdmin, ana.userId);
      order.push("purged");

      expect(order).toEqual(["prePurge:start", "prePurge:done", "purged"]);
      expect(hookResult).toEqual({ documents_deleted: 3, links_deleted: 3 });

      // Ana's account, papers, numbers, renewals and links are gone.
      expect(await countOf(c, "select count(*)::int as n from auth.users where id = $1", [ana.userId])).toBe(0);
      expect(
        await countOf(
          c,
          `select count(*)::int as n from module_papers.papers
            where owner_id = $1 or (owner_id is null and created_by = $1)`,
          [ana.userId],
        ),
      ).toBe(0);
      for (const id of [anaActive.document.id, anaArchived.document.id, anaPlain.document.id]) {
        expect(
          await countOf(c, "select count(*)::int as n from module_papers.papers where id = $1", [id]),
        ).toBe(0);
        expect(
          await countOf(c, "select count(*)::int as n from module_papers.paper_numbers where document_id = $1", [id]),
        ).toBe(0);
        expect(
          await countOf(c, "select count(*)::int as n from module_papers.paper_renewals where document_id = $1", [id]),
        ).toBe(0);
      }
      expect(
        await countOf(
          c,
          `select count(*)::int as n from module_papers.paper_event_links
            where created_by = $1
               or record_id in ($2::uuid, $3::uuid, $4::uuid)`,
          [ana.userId, anaActive.document.id, anaArchived.document.id, anaPending.document.id],
        ),
      ).toBe(0);

      // Ana's Dates projections are actually deleted (not just dismissed), so
      // no source event keeps pointing at a deleted paper.
      for (const recordId of [
        anaActive.document.id,
        anaArchived.document.id,
        anaPending.document.id,
      ]) {
        expect(await eventRow(c, recordId)).toBeNull();
      }
      expect(
        await countOf(
          c,
          "select count(*)::int as n from module_dates.dates_event_participants where event_id = $1",
          [anaActiveEvent!.id],
        ),
      ).toBe(0);

      // Luis's papers, number, renewal, link and Dates event remain.
      expect(
        await countOf(c, "select count(*)::int as n from module_papers.papers where owner_id = $1", [luis.userId]),
      ).toBe(2);
      expect(
        await countOf(
          c,
          "select count(*)::int as n from module_papers.paper_numbers where document_id = $1",
          [luisDoc.document.id],
        ),
      ).toBe(1);
      const { rows: luisRenewals } = await query(
        c,
        `select document_id, actor_id from module_papers.paper_renewals where document_id = $1`,
        [luisDoc.document.id],
      );
      expect(luisRenewals).toEqual([{ document_id: luisDoc.document.id, actor_id: null }]);
      const luisLink = await query(
        c,
        "select record_id, document_id, created_by from module_papers.paper_event_links where record_id = $1",
        [luisFromAnaId],
      );
      expect(luisLink.rows).toEqual([
        { record_id: luisFromAnaId, document_id: luisFromAnaId, created_by: null },
      ]);
      const { rows: luisOwned } = await query(
        c,
        "select created_by, updated_by from module_papers.papers where id = $1",
        [luisFromAnaId],
      );
      expect(luisOwned).toEqual([{ created_by: null, updated_by: null }]);

      expect(await eventRow(c, luisDoc.document.id)).toMatchObject({
        id: luisEvent!.id,
        title: "Renew: Home insurance",
        source_module_key: "papers",
        source_record_id: luisDoc.document.id,
      });
      const { rows: luisParticipants } = await query(
        c,
        `select display_name, user_id from module_dates.dates_event_participants where event_id = $1`,
        [luisEvent!.id],
      );
      expect(luisParticipants).toEqual([{ display_name: "Ana", user_id: null }]);
    });
  });

  it("fails closed without deleting papers when a link exists and the Dates port is unavailable", async () => {
    await inRollback(async (c) => {
      const { superAdmin, ana } = await setup(c);
      const deps = documentsDeps(c);
      const doc = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        title: "Ana DNI",
        expires_on: "2030-01-01",
        number: "ANA-1234",
        alerts_enabled: true,
      });
      await query(c, "update public.profiles set deactivated_at = now() where id = $1", [
        ana.userId,
      ]);

      await expect(
        purgeUser(
          {
            db: queryClient(c),
            prePurge: async (txDb, userId) => {
              await purgeUserPapers(txDb, userId, {
                resolveEventLinkPort: unavailableDatesPort(),
              });
            },
          },
          superAdmin,
          ana.userId,
        ),
      ).rejects.toMatchObject({ code: "unavailable" });

      // The hook threw before deleting anything, so the paper, number, link and
      // Dates event are still there for a retry once Dates is reachable.
      expect(
        await countOf(c, "select count(*)::int as n from module_papers.papers where id = $1", [doc.document.id]),
      ).toBe(1);
      expect(
        await countOf(
          c,
          "select count(*)::int as n from module_papers.paper_event_links where record_id = $1",
          [doc.document.id],
        ),
      ).toBe(1);
      expect(await eventRow(c, doc.document.id)).not.toBeNull();
    });
  });
});
