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
  EventLinkError,
  createInMemoryEventLinkPort,
  type EventLinkInput,
  type EventLinkPort,
  type EventLinkSource,
} from "@027apps/core/api/event-links.js";
import {
  createDocument,
  deleteDocument,
  disableDocumentAlerts,
  enableDocumentAlerts,
  getDocumentDetail,
  getDocumentSummary,
  listDocumentSummaries,
  updateDocument,
  type DocumentsDeps,
} from "@027apps/papers/service.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";
import { RECONCILE_PER_PAGE } from "@027apps/papers/event-bridge.js";

/** Documents 1.2.0: event bridge links, alerts switch and lazy reconciliation. */
const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "../../../papers");
const email = (name: string) =>
  `documents-event-links-${name}-${Date.now()}-${Math.random()}@test.local`;

const NOW = new Date("2026-12-20T10:00:00.000Z");
const EXPIRY_LONG = "2027-03-30";
const EXPIRY_MID = "2027-01-29";
const EXPIRY_SOON = "2026-12-21";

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

interface PortCall {
  method: "available" | "create" | "update" | "get" | "remove";
  source?: EventLinkSource;
  input?: EventLinkInput;
}

interface PortSpy {
  port: EventLinkPort;
  inner: ReturnType<typeof createInMemoryEventLinkPort>;
  calls: PortCall[];
  fail: { method: "create" | "update" | "get" | "remove" | null; error: Error };
  count(method: PortCall["method"]): number;
  clearCalls(): void;
}

function createPortSpy(available = true): PortSpy {
  const inner = createInMemoryEventLinkPort({ available });
  const calls: PortCall[] = [];
  const fail: PortSpy["fail"] = { method: null, error: new EventLinkError("unavailable") };
  const port: EventLinkPort = {
    async available() {
      calls.push({ method: "available" });
      return inner.available();
    },
    async create(source, input) {
      calls.push({ method: "create", source, input });
      if (fail.method === "create") throw fail.error;
      return inner.create(source, input);
    },
    async update(source, input) {
      calls.push({ method: "update", source, input });
      if (fail.method === "update") throw fail.error;
      return inner.update(source, input);
    },
    async get(source) {
      calls.push({ method: "get", source });
      if (fail.method === "get") throw fail.error;
      return inner.get(source);
    },
    async remove(source) {
      calls.push({ method: "remove", source });
      if (fail.method === "remove") throw fail.error;
      return inner.remove(source);
    },
  };
  return {
    port,
    inner,
    calls,
    fail,
    count: (method) => calls.filter((call) => call.method === method).length,
    clearCalls: () => {
      calls.length = 0;
    },
  };
}

function documentsDeps(
  c: ClientBase,
  options: {
    port: EventLinkPort;
    now?: Date;
    timezone?: string;
    locale?: string;
    caller?: Caller;
    resolverCalls?: Caller[];
  },
): DocumentsDeps {
  const db: QueryClient = { query: (sql: string, params: unknown[] = []) => query(c, sql, params) };
  let savepoints = 0;
  return {
    db,
    withTransaction: async <T,>(fn: (tx: QueryClient) => Promise<T>): Promise<T> => {
      const name = `documents_links_${++savepoints}`;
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
    now: () => options.now ?? NOW,
    timezone: options.timezone ?? "UTC",
    locale: options.locale ?? "en",
    caller: options.caller,
    resolveEventLinkPort: async (resolved) => {
      options.resolverCalls?.push(resolved.caller);
      return options.port;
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

async function codeOfSync(run: () => unknown): Promise<string | null> {
  try {
    run();
    return null;
  } catch (error) {
    if (error instanceof DocumentsDomainError) return error.code;
    throw error;
  }
}

async function installFull(c: ClientBase, manifest: Record<string, unknown>) {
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
  return { admin, superAdmin };
}

async function setup(c: ClientBase) {
  const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8")) as Record<
    string,
    unknown
  >;
  const { admin, superAdmin } = await installFull(c, manifest);
  const ana = await session(c, "user", "ana");
  const luis = await session(c, "user", "luis");
  return { manifest, admin, superAdmin, ana, luis };
}

async function linkRow(c: ClientBase, recordId: string) {
  const { rows } = await query(
    c,
    `select record_id, document_id, source_field,
            to_char(synced_expires_on, 'YYYY-MM-DD') as synced_expires_on,
            removal_requested_at, dismissed_at, last_error, created_by
       from module_papers.paper_event_links
      where record_id = $1`,
    [recordId],
  );
  return rows[0] ?? null;
}

describe("documents event links migration 1.2.0", () => {
  it("upgrades 1.1.0 to 1.2.0 keeping documents and adds alerts_enabled and paper_event_links", async () => {
    await inRollback(async (c) => {
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
      const admin = await session(c, "admin", "upgrade-120");
      const superAdmin = await session(c, "super_admin", "upgrade-super");
      const { rows: installed } = await query(
        c,
        "select 1 from public.module_registry where key = 'papers'",
      );
      if (installed[0]) {
        await uninstallModule(moduleDeps(c), { ...superAdmin }, "papers", manifest, true);
      }
      const previous = {
        ...manifest,
        version: "1.1.0",
        migrations: manifest.migrations.filter(
          (migration: { version: string }) =>
            migration.version === "1.0.0" || migration.version === "1.1.0",
        ),
      };
      await installModule(moduleDeps(c), admin, previous);
      await activateModule(moduleDeps(c), admin, "papers");
      const { rows: holderRows } = await query(
        c,
        "insert into module_papers.paper_holders (display_name) values ('Ana') returning id",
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
            "select 1 from information_schema.tables where table_schema = 'module_papers' and table_name = 'paper_event_links'",
          )
        ).rows,
      ).toHaveLength(0);

      const upgraded = await upgradeModule(moduleDeps(c), admin, "papers", manifest);
      expect(upgraded.version).toBe("1.9.0");
      const { rows: kept } = await query(
        c,
        `select id, alerts_enabled from module_papers.papers where id = $1`,
        [docRows[0]!.id],
      );
      expect(kept).toEqual([{ id: docRows[0]!.id, alerts_enabled: false }]);

      // The switch cannot be on without an expiry (alerts_enabled => expires_on is not null).
      await c.query("savepoint alerts_check");
      await expect(
        c.query(
          "update module_papers.papers set alerts_enabled = true, expires_on = null where id = $1",
          [docRows[0]!.id],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint alerts_check");
      await query(
        c,
        "update module_papers.papers set expires_on = null where id = $1",
        [docRows[0]!.id],
      );
      await c.query("savepoint alerts_check_2");
      await expect(
        c.query("update module_papers.papers set alerts_enabled = true where id = $1", [
          docRows[0]!.id,
        ]),
      ).rejects.toThrow();
      await c.query("rollback to savepoint alerts_check_2");

      // Uninstall reverses all four migrations cleanly.
      await uninstallModule(moduleDeps(c), superAdmin, "papers", manifest, true);
      const { rows: schemas } = await query(
        c,
        "select 1 from pg_namespace where nspname = 'module_papers'",
      );
      expect(schemas).toHaveLength(0);
    });
  });

  it("creates paper_event_links with its columns, constraints, RLS read policy and no write policy", async () => {
    await inRollback(async (c) => {
      const { ana, luis } = await setup(c);
      const { rows: columns } = await query(
        c,
        `select column_name, is_nullable, column_default
           from information_schema.columns
          where table_schema = 'module_papers' and table_name = 'paper_event_links'
          order by ordinal_position`,
      );
      expect(columns.map((row) => row.column_name)).toEqual([
        "id",
        "record_id",
        "document_id",
        "source_field",
        "synced_expires_on",
        "removal_requested_at",
        "dismissed_at",
        "last_error",
        "created_by",
        "created_at",
        "updated_at",
      ]);
      expect(columns.find((row) => row.column_name === "source_field")?.is_nullable).toBe("NO");

      const { rows: policies } = await query(
        c,
        `select policyname, cmd from pg_policies
          where schemaname = 'module_papers' and tablename = 'paper_event_links'`,
      );
      expect(policies).toEqual([{ policyname: "paper_event_links_read", cmd: "SELECT" }]);
      const { rows: rls } = await query(
        c,
        `select c.relrowsecurity as enabled
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
          where n.nspname = 'module_papers' and c.relname = 'paper_event_links'`,
      );
      expect(rls[0]!.enabled).toBe(true);

      // Unique record_id and unique non-null document_id; source_field is closed.
      const { rows: docs } = await query(
        c,
        `insert into module_papers.papers
           (category_key, expires_on, owner_id, created_by)
         values
           ('personal.dni', '2034-01-02', $1, $1),
           ('personal.passport', '2034-01-02', $2, $2)
         returning id, owner_id`,
        [ana.userId, luis.userId],
      );
      const anaDocId = String(docs.find((row) => row.owner_id === ana.userId)!.id);
      const luisDocId = String(docs.find((row) => row.owner_id === luis.userId)!.id);
      await query(
        c,
        `insert into module_papers.paper_event_links
           (record_id, document_id, synced_expires_on, created_by)
         values ($1, $2, '2034-01-02', $5), ($3, $4, '2034-01-02', $6)`,
        [anaDocId, anaDocId, luisDocId, luisDocId, ana.userId, luis.userId],
      );
      await c.query("savepoint duplicate_record");
      await expect(
        c.query(
          `insert into module_papers.paper_event_links (record_id, document_id)
           values ($1, null)`,
          [anaDocId],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint duplicate_record");
      await c.query("savepoint bad_source_field");
      await expect(
        c.query(
          `insert into module_papers.paper_event_links (record_id, source_field)
           values ($1, 'other')`,
          [crypto.randomUUID()],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint bad_source_field");
      await c.query("savepoint bad_last_error");
      await expect(
        c.query(
          `insert into module_papers.paper_event_links (record_id, last_error)
           values ($1, repeat('x', 121))`,
          [crypto.randomUUID()],
        ),
      ).rejects.toThrow();
      await c.query("rollback to savepoint bad_last_error");

      // Authenticated RLS: sees the link of an owned document only; no writes.
      await impersonate(c, ana.userId);
      const seen = (await query(c, "select record_id from module_papers.paper_event_links")).rows;
      expect(seen.map((row) => String(row.record_id))).toEqual([anaDocId]);
      await c.query("savepoint authenticated_link_insert");
      await expect(
        c.query(`insert into module_papers.paper_event_links (record_id) values ($1)`, [
          crypto.randomUUID(),
        ]),
      ).rejects.toThrow();
      await c.query("rollback to savepoint authenticated_link_insert");
      const updated = await c.query(
        "update module_papers.paper_event_links set last_error = 'x' where record_id = $1",
        [anaDocId],
      );
      expect(updated.rowCount).toBe(0);
      const deleted = await c.query(
        "delete from module_papers.paper_event_links where record_id = $1",
        [anaDocId],
      );
      expect(deleted.rowCount).toBe(0);
      await c.query("reset role");

      // Deleting the document sets document_id to null while the link row
      // (with its copied record_id) survives for a pending removal.
      await query(c, "delete from module_papers.papers where id = $1", [anaDocId]);
      const kept = await query(
        c,
        "select record_id, document_id from module_papers.paper_event_links where record_id = $1",
        [anaDocId],
      );
      expect(kept.rows).toEqual([{ record_id: anaDocId, document_id: null }]);
    });
  });
});

describe("documents event bridge use cases", () => {
  it("creates the all-day event from a date-only expiry, fills title and future reminders, and forwards the creator caller", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const resolverCalls: Caller[] = [];
      const deps = documentsDeps(c, {
        port: spy.port,
        locale: "es",
        timezone: "Europe/Madrid",
        resolverCalls,
      });

      const result = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        subject: "Coche de Ana",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      expect(result.document).toMatchObject({
        category_key: "personal.dni",
        subject: "Coche de Ana",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      expect(result.event_link).toMatchObject({
        status: "linked",
        synced_expires_on: EXPIRY_LONG,
        last_error: null,
        dismissed_at: null,
        removal_requested_at: null,
      });

      const source = {
        moduleKey: "papers",
        recordId: result.document.id,
        field: "expires_on",
      };
      const creates = spy.calls.filter((call) => call.method === "create");
      expect(creates).toHaveLength(1);
      expect(creates[0]!.source).toEqual(source);
      // Date-only startsAt (never an instant or 09:00); title only the category label.
      expect(creates[0]!.input?.startsAt).toBe(EXPIRY_LONG);
      expect(creates[0]!.input).toEqual({
        moduleKey: "papers",
        recordId: result.document.id,
        title: "Renovar: DNI",
        startsAt: EXPIRY_LONG,
        reminders: [
          { value: 60, unit: "days" },
          { value: 30, unit: "days" },
          { value: 7, unit: "days" },
        ],
      });
      expect(JSON.stringify(creates[0]!.input)).not.toMatch(/Ana|Coche|12345678Z/);
      // The caller forwarded to the resolver is the creator (session user).
      expect(resolverCalls[0]).toMatchObject({ kind: "session", userId: ana.userId });

      const view = await spy.port.get(source);
      expect(view).toMatchObject({
        startsAt: EXPIRY_LONG,
        title: "Renovar: DNI",
        reminders: [
          { value: 60, unit: "days" },
          { value: 30, unit: "days" },
          { value: 7, unit: "days" },
        ],
      });
      expect(await linkRow(c, result.document.id)).toMatchObject({
        record_id: result.document.id,
        document_id: result.document.id,
        source_field: "expires_on",
        synced_expires_on: EXPIRY_LONG,
        removal_requested_at: null,
        dismissed_at: null,
        last_error: null,
        created_by: ana.userId,
      });
    });
  });

  it("omits expired reminders and creates an event with no reminders when expiry is near", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });

      const mid = await createDocument(deps, ana.userId, {
        category_key: "personal.passport",
        expires_on: EXPIRY_MID,
        alerts_enabled: true,
      });
      expect(mid.event_link?.status).toBe("linked");
      const midCreate = spy.calls.find((call) => call.method === "create")!;
      expect(midCreate.input?.reminders).toEqual([
        { value: 30, unit: "days" },
        { value: 7, unit: "days" },
      ]);

      spy.clearCalls();
      const soon = await createDocument(deps, ana.userId, {
        category_key: "vehicle.insurance",
        expires_on: EXPIRY_SOON,
        alerts_enabled: true,
      });
      expect(soon.event_link?.status).toBe("linked");
      expect(spy.calls.find((call) => call.method === "create")!.input?.reminders).toEqual([]);
    });
  });

  it("updates the date and reminders when expiry changes and never rewrites the title", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port, locale: "es", timezone: "UTC" });
      const created = await createDocument(deps, ana.userId, {
        category_key: "vehicle.inspection",
        subject: "Coche de Ana",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const id = created.document.id;
      const source = { moduleKey: "papers", recordId: id, field: "expires_on" };

      spy.clearCalls();
      const edited = await updateDocument(deps, ana.userId, id, {
        expires_on: "2028-04-15",
        subject: "Coche nueva",
      });
      expect(edited.document).toMatchObject({
        expires_on: "2028-04-15",
        subject: "Coche nueva",
        alerts_enabled: true,
      });
      expect(edited.event_link).toMatchObject({
        status: "linked",
        synced_expires_on: "2028-04-15",
      });
      const updates = spy.calls.filter((call) => call.method === "update");
      expect(updates).toHaveLength(1);
      expect(updates[0]!.source).toEqual(source);
      expect(updates[0]!.input?.startsAt).toBe("2028-04-15");
      expect(updates[0]!.input?.reminders).toEqual([
        { value: 60, unit: "days" },
        { value: 30, unit: "days" },
        { value: 7, unit: "days" },
      ]);
      const view = await spy.port.get(source);
      expect(view).toMatchObject({
        startsAt: "2028-04-15",
        title: "Renovar: ITV",
        reminders: [
          { value: 60, unit: "days" },
          { value: 30, unit: "days" },
          { value: 7, unit: "days" },
        ],
      });
      expect(await linkRow(c, id)).toMatchObject({
        synced_expires_on: "2028-04-15",
        last_error: null,
      });

      // Metadata edits that do not change the expiry do not push to the event (C6).
      spy.clearCalls();
      await updateDocument(deps, ana.userId, id, { subject: "Otro" });
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(0);
      expect(spy.calls.filter((call) => call.method === "create")).toHaveLength(0);
    });
  });

  it("stores configurable alert_days, normalizes them and syncs the linked event reminders", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port, locale: "es", timezone: "UTC" });
      const created = await createDocument(deps, ana.userId, {
        category_key: "vehicle.inspection",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
        alert_days: [1, 90, 14],
      });
      const id = created.document.id;
      const source = { moduleKey: "papers", recordId: id, field: "expires_on" };
      expect(created.document.alert_days).toEqual([90, 14, 1]);
      expect(spy.calls.find((call) => call.method === "create")!.input?.reminders).toEqual([
        { value: 90, unit: "days" },
        { value: 14, unit: "days" },
        { value: 1, unit: "days" },
      ]);

      spy.clearCalls();
      const edited = await updateDocument(deps, ana.userId, id, { alert_days: [7, 30] });
      expect(edited.document.alert_days).toEqual([30, 7]);
      expect(edited.event_link).toMatchObject({ status: "linked" });
      const updates = spy.calls.filter((call) => call.method === "update");
      expect(updates).toHaveLength(1);
      expect(updates[0]!.input?.reminders).toEqual([
        { value: 30, unit: "days" },
        { value: 7, unit: "days" },
      ]);
      expect((await spy.port.get(source))?.reminders).toEqual([
        { value: 30, unit: "days" },
        { value: 7, unit: "days" },
      ]);

      // Same days in another order do not push again.
      spy.clearCalls();
      await updateDocument(deps, ana.userId, id, { alert_days: [7, 30] });
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(0);

      // Invalid lists are rejected before touching the document or the event.
      for (const alert_days of [[], [30, 30], [0], [366], [1.5]]) {
        expect(
          await codeOf(() => updateDocument(deps, ana.userId, id, { alert_days: alert_days as number[] })),
        ).toBe("validation_failed");
      }
      expect((await getDocumentDetail(deps, ana.userId, id)).document.alert_days).toEqual([30, 7]);

      // Turning alerts off keeps the configured days; enabling again reuses them.
      spy.clearCalls();
      const off = await updateDocument(deps, ana.userId, id, { alerts_enabled: false });
      expect(off.document).toMatchObject({ alerts_enabled: false, alert_days: [30, 7] });
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(1);
      spy.clearCalls();
      const on = await updateDocument(deps, ana.userId, id, { alerts_enabled: true });
      expect(on.document).toMatchObject({ alerts_enabled: true, alert_days: [30, 7] });
      expect(spy.calls.find((call) => call.method === "create")!.input?.reminders).toEqual([
        { value: 30, unit: "days" },
        { value: 7, unit: "days" },
      ]);

      // A document created without alert_days keeps the historical 60/30/7 cadence.
      const defaults = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
      });
      expect(defaults.document.alert_days).toEqual([60, 30, 7]);
    });
  });

  it("keeps the document and switch on a failed expiry push, records last_error, and reconciles on the next read", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });
      const created = await createDocument(deps, ana.userId, {
        category_key: "home.insurance",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const id = created.document.id;
      const source = { moduleKey: "papers", recordId: id, field: "expires_on" };

      spy.fail.method = "update";
      spy.fail.error = new EventLinkError("unavailable");
      const edited = await updateDocument(deps, ana.userId, id, {
        expires_on: "2028-04-15",
      });
      expect(edited.document).toMatchObject({
        expires_on: "2028-04-15",
        alerts_enabled: true,
      });
      expect(edited.event_link).toMatchObject({
        status: "unsynced",
        synced_expires_on: EXPIRY_LONG,
        last_error: "unavailable",
      });
      expect((await spy.port.get(source))?.startsAt).toBe(EXPIRY_LONG);
      expect(await linkRow(c, id)).toMatchObject({
        synced_expires_on: EXPIRY_LONG,
        last_error: "unavailable",
      });

      // The next read reconciles: get differs, update is pushed once and sealed.
      spy.fail.method = null;
      spy.clearCalls();
      const detail = await getDocumentDetail(deps, ana.userId, id);
      expect(detail.event_link).toMatchObject({
        status: "linked",
        synced_expires_on: "2028-04-15",
        last_error: null,
      });
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(1);
      expect((await spy.port.get(source))?.startsAt).toBe("2028-04-15");

      // Second read sees the same date: no further update.
      spy.clearCalls();
      const again = await getDocumentDetail(deps, ana.userId, id);
      expect(again.event_link?.status).toBe("linked");
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(0);
    });
  });

  it("re-recreates an absent event on read without marking the link dismissed, and lists reconcile only changed rows bounded by page", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });
      const created = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const id = created.document.id;
      const source = { moduleKey: "papers", recordId: id, field: "expires_on" };

      // The event disappears in events without marking dismissal (e.g. reinstall).
      await spy.inner.remove(source);
      spy.clearCalls();
      const detail = await getDocumentDetail(deps, ana.userId, id);
      expect(detail.event_link).toMatchObject({ status: "linked", synced_expires_on: EXPIRY_LONG });
      expect(spy.calls.filter((call) => call.method === "get")).toHaveLength(2);
      expect(spy.calls.filter((call) => call.method === "create")).toHaveLength(1);
      expect((await spy.port.get(source))?.startsAt).toBe(EXPIRY_LONG);

      // An edit with failed push leaves synced stale; the list reconciles the changed row once.
      spy.fail.method = "update";
      await updateDocument(deps, ana.userId, id, { expires_on: "2028-04-15" });
      spy.fail.method = null;
      spy.clearCalls();
      await listDocumentSummaries(deps, ana.userId);
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(1);
      expect((await linkRow(c, id)).synced_expires_on).toBe("2028-04-15");
      spy.clearCalls();
      await listDocumentSummaries(deps, ana.userId);
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(0);
      expect(RECONCILE_PER_PAGE).toBe(10);
    });
  });

  it("turns the alerts switch off with remove, preserves link and switch when remove fails, and never paints or calls with the port unavailable", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });
      const created = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const id = created.document.id;
      const source = { moduleKey: "papers", recordId: id, field: "expires_on" };

      // Failing remove keeps the link and the switch true.
      spy.fail.method = "remove";
      expect(
        await codeOf(() => updateDocument(deps, ana.userId, id, { alerts_enabled: false })),
      ).toBe("event_link_sync_failed");
      const afterFailure = await getDocumentSummary(deps, ana.userId, id);
      expect(afterFailure.alerts_enabled).toBe(true);
      expect(await linkRow(c, id)).not.toBeNull();
      expect((await spy.port.get(source))?.startsAt).toBe(EXPIRY_LONG);

      // With the bridge unavailable the persisted switch survives, event_link is
      // null and no get/create/update/remove reaches the port.
      spy.fail.method = null;
      spy.inner.setAvailable(false);
      spy.clearCalls();
      const detail = await getDocumentDetail(deps, ana.userId, id);
      expect(detail.document.alerts_enabled).toBe(true);
      expect(detail.event_link).toBeNull();
      expect(spy.calls.filter((call) => call.method !== "available")).toHaveLength(0);

      // Turning off with the port back answers removes the event and clears both.
      spy.inner.setAvailable(true);
      spy.clearCalls();
      const off = await updateDocument(deps, ana.userId, id, { alerts_enabled: false });
      expect(off.document.alerts_enabled).toBe(false);
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(1);
      expect(await linkRow(c, id)).toBeNull();
      expect(await spy.port.get(source)).toBeNull();

      // An explicit disable route with a downed port fails with sync_failed and
      // preserves the persisted state when the link exists.
      await enableDocumentAlerts(deps, ana.userId, id);
      spy.inner.setAvailable(false);
      expect(await codeOf(() => disableDocumentAlerts(deps, ana.userId, id))).toBe(
        "event_link_sync_failed",
      );
      spy.inner.setAvailable(true);
      const still = await getDocumentSummary(deps, ana.userId, id);
      expect(still.alerts_enabled).toBe(true);
      expect(await linkRow(c, id)).not.toBeNull();
    });
  });

  it("enforces enable prerequisites (expiry, availability, archived) and leaves the switch off on rejection", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });

      // Without expiry the switch cannot be enabled and the default create is off.
      const noExpiry = await createDocument(deps, ana.userId, {
        category_key: "other.other",
        expires_on: null,
      });
      expect(noExpiry.document.alerts_enabled).toBe(false);
      expect(noExpiry.event_link).toBeNull();
      expect(
        await codeOf(() =>
          updateDocument(deps, ana.userId, noExpiry.document.id, { alerts_enabled: true }),
        ),
      ).toBe("alerts_require_expiry");
      expect(
        await codeOf(() =>
          createDocument(deps, ana.userId, {
            category_key: "other.other",
            expires_on: null,
            alerts_enabled: true,
          }),
        ),
      ).toBe("alerts_require_expiry");

      // With an expiry and availability the switch starts off and is offered.
      const ready = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
      });
      expect(ready.document.alerts_enabled).toBe(false);
      expect(ready.event_link?.status).toBe("offered");
      expect(await linkRow(c, ready.document.id)).toBeNull();

      // No availability: enabling is rejected and nothing is created.
      spy.inner.setAvailable(false);
      spy.clearCalls();
      expect(
        await codeOf(() =>
          updateDocument(deps, ana.userId, ready.document.id, { alerts_enabled: true }),
        ),
      ).toBe("event_link_unavailable");
      expect(spy.calls.filter((call) => call.method === "create")).toHaveLength(0);
      expect((await getDocumentSummary(deps, ana.userId, ready.document.id)).alerts_enabled).toBe(
        false,
      );

      // Available again: enabling creates the event before responding.
      spy.inner.setAvailable(true);
      spy.clearCalls();
      const enabled = await updateDocument(deps, ana.userId, ready.document.id, {
        alerts_enabled: true,
        locale: "es",
      });
      expect(enabled.document.alerts_enabled).toBe(true);
      expect(enabled.event_link?.status).toBe("linked");
      expect(spy.calls.filter((call) => call.method === "create")).toHaveLength(1);
      expect(spy.calls.find((call) => call.method === "create")?.input?.startsAt).toBe(
        EXPIRY_LONG,
      );

      // Enabling with a live link already present updates it instead of creating a duplicate.
      await query(
        c,
        "update module_papers.papers set alerts_enabled = false where id = $1",
        [ready.document.id],
      );
      spy.clearCalls();
      const reenabled = await updateDocument(deps, ana.userId, ready.document.id, {
        alerts_enabled: true,
      });
      expect(reenabled.document.alerts_enabled).toBe(true);
      expect(reenabled.event_link?.status).toBe("linked");
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(1);
      expect(spy.calls.filter((call) => call.method === "create")).toHaveLength(0);

      // Archived documents cannot enable the switch.
      await query(
        c,
        "update module_papers.papers set archived_at = now() where id = $1",
        [ready.document.id],
      );
      expect(
        await codeOf(() =>
          updateDocument(deps, ana.userId, ready.document.id, { alerts_enabled: true }),
        ),
      ).toBe("document_archived");
    });
  });

  it("dismisses a link whose event stays absent (one create), stops retrying, and regenerates only on explicit request", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });
      const created = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const id = created.document.id;
      const source = { moduleKey: "papers", recordId: id, field: "expires_on" };

      // The user deleted the event in events; the 27 remembers the dismissal by source.
      spy.inner.dismiss(source);
      spy.clearCalls();

      const first = await getDocumentDetail(deps, ana.userId, id);
      expect(first.event_link).toMatchObject({ status: "dismissed" });
      expect(first.event_link?.dismissed_at).not.toBeNull();
      expect(spy.calls.filter((call) => call.method === "create")).toHaveLength(1);
      expect((await linkRow(c, id))?.dismissed_at).not.toBeNull();

      // The second read does not retry create.
      spy.clearCalls();
      const second = await getDocumentDetail(deps, ana.userId, id);
      expect(second.event_link?.status).toBe("dismissed");
      expect(spy.calls.filter((call) => call.method === "create")).toHaveLength(0);

      // "Regenerate" is the explicit switch-on action: remove clears the
      // dismissal memory and create recreates the event.
      spy.clearCalls();
      const regenerated = await enableDocumentAlerts(deps, ana.userId, id);
      expect(regenerated.event_link).toMatchObject({
        status: "linked",
        synced_expires_on: EXPIRY_LONG,
        dismissed_at: null,
        last_error: null,
      });
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(1);
      expect(spy.calls.filter((call) => call.method === "create")).toHaveLength(1);
      expect((await spy.port.get(source))?.startsAt).toBe(EXPIRY_LONG);
      expect((await linkRow(c, id))?.dismissed_at).toBeNull();
    });
  });

  it("turns off and unlinks when the expiry is removed, keeping a pending removal when the bridge is down", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });

      const created = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const id = created.document.id;
      const source = { moduleKey: "papers", recordId: id, field: "expires_on" };
      spy.clearCalls();
      const removed = await updateDocument(deps, ana.userId, id, { expires_on: null });
      expect(removed.document).toMatchObject({ expires_on: null, alerts_enabled: false });
      expect(removed.event_link).toBeNull();
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(1);
      expect(await linkRow(c, id)).toBeNull();
      expect(await spy.port.get(source)).toBeNull();

      // Bridge down: removing expiry still turns the switch off and leaves a
      // pending removal that drains once the port returns.
      const second = await createDocument(deps, ana.userId, {
        category_key: "personal.passport",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const secondId = second.document.id;
      const secondSource = { moduleKey: "papers", recordId: secondId, field: "expires_on" };
      spy.inner.setAvailable(false);
      spy.clearCalls();
      const pending = await updateDocument(deps, ana.userId, secondId, { expires_on: null });
      expect(pending.document).toMatchObject({ expires_on: null, alerts_enabled: false });
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(0);
      const pendingRow = await linkRow(c, secondId);
      expect(pendingRow?.removal_requested_at).not.toBeNull();
      expect(pendingRow?.last_error).toBe("unavailable");

      spy.inner.setAvailable(true);
      spy.clearCalls();
      const drained = await getDocumentDetail(deps, ana.userId, secondId);
      expect(drained.document.expires_on).toBeNull();
      expect(drained.event_link).toBeNull();
      // getDocumentDetail drains first, so the pending row is gone before painting.
      expect(await linkRow(c, secondId)).toBeNull();
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(1);

      spy.clearCalls();
      await getDocumentDetail(deps, ana.userId, secondId);
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(0);
      expect(await spy.port.get(secondSource)).toBeNull();
    });
  });

  it("deletes with remove first, keeps document on failure, and leaves a pending removal when the bridge is down", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });

      // Available: remove runs before the delete and the link row disappears.
      const first = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      spy.clearCalls();
      const deleted = await deleteDocument(deps, ana.userId, first.document.id);
      expect(deleted).toEqual({ id: first.document.id, pending_removal: false });
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(1);
      expect(await linkRow(c, first.document.id)).toBeNull();
      expect(
        (await query(c, "select 1 from module_papers.papers where id = $1", [first.document.id]))
          .rows,
      ).toHaveLength(0);

      // remove failure keeps the document and the link.
      const second = await createDocument(deps, ana.userId, {
        category_key: "personal.passport",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      spy.fail.method = "remove";
      expect(await codeOf(() => deleteDocument(deps, ana.userId, second.document.id))).toBe(
        "event_link_sync_failed",
      );
      expect(
        (
          await query(c, "select 1 from module_papers.papers where id = $1", [
            second.document.id,
          ])
        ).rows,
      ).toHaveLength(1);
      expect(await linkRow(c, second.document.id)).not.toBeNull();
      spy.fail.method = null;

      // Bridge down: document disappears, link survives with document_id null
      // and removal_requested_at; the next read with the bridge back removes it once.
      const third = await createDocument(deps, ana.userId, {
        category_key: "vehicle.insurance",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const thirdId = third.document.id;
      const source = { moduleKey: "papers", recordId: thirdId, field: "expires_on" };
      spy.inner.setAvailable(false);
      spy.clearCalls();
      const pending = await deleteDocument(deps, ana.userId, thirdId);
      expect(pending).toEqual({ id: thirdId, pending_removal: true });
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(0);
      const pendingRow = await linkRow(c, thirdId);
      expect(pendingRow).toMatchObject({
        record_id: thirdId,
        document_id: null,
        last_error: "unavailable",
      });
      expect(pendingRow?.removal_requested_at).not.toBeNull();
      expect(
        (await query(c, "select 1 from module_papers.papers where id = $1", [thirdId])).rows,
      ).toHaveLength(0);

      // Volver el puente: the next read drains the pending removal exactly once.
      spy.inner.setAvailable(true);
      spy.clearCalls();
      await listDocumentSummaries(deps, ana.userId);
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(1);
      expect(await linkRow(c, thirdId)).toBeNull();
      expect(await spy.port.get(source)).toBeNull();
      spy.clearCalls();
      await listDocumentSummaries(deps, ana.userId);
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(0);
    });
  });

  it("pushes update on renewal finish when alerts are on, and records last_error without failing the renewal when the port fails", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });
      const created = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const id = created.document.id;
      const source = { moduleKey: "papers", recordId: id, field: "expires_on" };

      // Import lazily so the package surface remains the same.
      const { startRenewal, finishRenewal } = await import("@027apps/papers/service.js");
      await startRenewal(deps, ana.userId, id);
      spy.fail.method = "update";
      const finished = await finishRenewal(deps, ana.userId, id, "2038-05-06");
      expect(finished.document).toMatchObject({ state: "renewed", expires_on: "2038-05-06" });
      expect(await linkRow(c, id)).toMatchObject({
        synced_expires_on: EXPIRY_LONG,
        last_error: "unavailable",
      });
      expect((await spy.port.get(source))?.startsAt).toBe(EXPIRY_LONG);

      spy.fail.method = null;
      spy.clearCalls();
      const detail = await getDocumentDetail(deps, ana.userId, id);
      expect(detail.event_link).toMatchObject({
        status: "linked",
        synced_expires_on: "2038-05-06",
        last_error: null,
      });
      expect((await spy.port.get(source))?.startsAt).toBe("2038-05-06");
    });
  });

  it("never calls the bridge while installing or uninstalling documents and preserves the persisted switch without events availability", async () => {
    await inRollback(async (c) => {
      const manifest = JSON.parse(await readFile(resolve(ROOT, "manifest.json"), "utf8"));
      const { admin, superAdmin } = await installFull(c, manifest);
      const ana = await session(c, "user", "uninstall");
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });
      const created = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      expect(created.document.alerts_enabled).toBe(true);

      // With the port unavailable the detail is silent (event_link null, switch
      // persisted) and no operation other than the probe runs.
      spy.inner.setAvailable(false);
      spy.clearCalls();
      const detail = await getDocumentDetail(deps, ana.userId, created.document.id);
      expect(detail.document.alerts_enabled).toBe(true);
      expect(detail.event_link).toBeNull();
      expect(spy.calls.filter((call) => call.method !== "available")).toHaveLength(0);

      // Uninstalling documents never calls the bridge.
      spy.clearCalls();
      await uninstallModule(moduleDeps(c), superAdmin, "papers", manifest, true);
      expect(spy.calls).toHaveLength(0);
      expect(
        (await query(c, "select 1 from pg_namespace where nspname = 'module_papers'")).rows,
      ).toHaveLength(0);
    });
  });

  it("fails closed when no event port implementation is registered", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const db: QueryClient = {
        query: (sql: string, params: unknown[] = []) => query(c, sql, params),
      };
      let savepoints = 0;
      const deps: DocumentsDeps = {
        db,
        withTransaction: async <T,>(fn: (tx: QueryClient) => Promise<T>): Promise<T> => {
          const name = `documents_no_bridge_${++savepoints}`;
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
        now: () => NOW,
        timezone: "UTC",
      };
      const created = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
        alerts_enabled: false,
      });
      expect(created.event_link).toBeNull();
      expect(
        await codeOf(() =>
          updateDocument(deps, ana.userId, created.document.id, { alerts_enabled: true }),
        ),
      ).toBe("event_link_unavailable");
      expect((await getDocumentSummary(deps, ana.userId, created.document.id)).alerts_enabled).toBe(
        false,
      );
      const detail = await getDocumentDetail(deps, ana.userId, created.document.id);
      expect(detail.event_link).toBeNull();
    });
  });

  it("reconciles at most RECONCILE_PER_PAGE changed links per list read", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });
      const ids: string[] = [];
      for (let index = 0; index < RECONCILE_PER_PAGE + 1; index += 1) {
        const created = await createDocument(deps, ana.userId, {
          category_key: "personal.dni",
          subject: `Documento ${index}`,
          expires_on: EXPIRY_LONG,
          alerts_enabled: true,
        });
        ids.push(created.document.id);
      }
      // Change every expiry directly so all links are stale without a push.
      await query(
        c,
        `update module_papers.papers
            set expires_on = '2028-04-15'
          where id = any($1::uuid[])`,
        [ids],
      );

      spy.clearCalls();
      const listed = await listDocumentSummaries(deps, ana.userId);
      expect(listed).toHaveLength(RECONCILE_PER_PAGE + 1);
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(RECONCILE_PER_PAGE);

      spy.clearCalls();
      await listDocumentSummaries(deps, ana.userId);
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(1);

      spy.clearCalls();
      await listDocumentSummaries(deps, ana.userId);
      expect(spy.calls.filter((call) => call.method === "update")).toHaveLength(0);
    });
  });

  it("drains a pending removal only for its owner, never for another member (F-07)", async () => {
    await inRollback(async (c) => {
      const { ana, luis } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });

      // A owns a document with alerts on; the bridge is down, so deleting it
      // leaves a pending removal bound to A (created_by = ana).
      const created = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
        alerts_enabled: true,
      });
      const id = created.document.id;
      const source = { moduleKey: "papers", recordId: id, field: "expires_on" };
      spy.inner.setAvailable(false);
      await deleteDocument(deps, ana.userId, id);
      expect((await linkRow(c, id))?.removal_requested_at).not.toBeNull();

      // B lists their own papers: the drain must not touch A's pending removal.
      spy.inner.setAvailable(true);
      spy.clearCalls();
      await listDocumentSummaries(deps, luis.userId);
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(0);
      expect((await linkRow(c, id))?.removal_requested_at).not.toBeNull();
      expect(await spy.port.get(source)).not.toBeNull();

      // A's own read drains their pending removal exactly once.
      spy.clearCalls();
      await listDocumentSummaries(deps, ana.userId);
      expect(spy.calls.filter((call) => call.method === "remove")).toHaveLength(1);
      expect(await linkRow(c, id)).toBeNull();
      expect(await spy.port.get(source)).toBeNull();
    });
  });

  it("only offers the switch with expiry and available port and reports an unsynced link state without naming events", async () => {
    await inRollback(async (c) => {
      const { ana } = await setup(c);
      const spy = createPortSpy();
      const deps = documentsDeps(c, { port: spy.port });
      const withoutExpiry = await createDocument(deps, ana.userId, {
        category_key: "other.other",
        expires_on: null,
      });
      expect(withoutExpiry.event_link).toBeNull();
      const withExpiry = await createDocument(deps, ana.userId, {
        category_key: "personal.dni",
        expires_on: EXPIRY_LONG,
      });
      expect(withExpiry.event_link?.status).toBe("offered");
      expect(JSON.stringify(withExpiry.event_link)).not.toMatch(/events|eventos|avisos|alertas/i);
      expect(
        await codeOfSync(() => {
          if (withExpiry.event_link) {
            expect(JSON.stringify(withExpiry.event_link)).not.toMatch(/Title|starts/i);
          }
        }),
      ).toBeNull();
    });
  });
});
