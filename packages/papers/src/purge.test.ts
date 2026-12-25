import { describe, expect, it, vi } from "vitest";
import { EventLinkError, type EventLinkPort, type EventLinkSource } from "@027apps/core/api/event-links.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import type { Caller } from "@027apps/core/api/types.js";
import { purgeUserPapers } from "./purge";

type PortResolver = (options: { caller: Caller; db: QueryClient }) => Promise<EventLinkPort>;

interface LinkRow {
  id: string;
  record_id: string;
}

function fakeDb(links: LinkRow[], events: string[]) {
  const statements: { sql: string; params: unknown[] }[] = [];
  const db: QueryClient = {
    async query(sql, params = []) {
      const normalized = sql.replace(/\s+/g, " ").trim();
      statements.push({ sql: normalized, params });
      if (normalized.startsWith("select l.id, l.record_id")) {
        events.push("select-links");
        return { rows: links as unknown as Record<string, unknown>[] };
      }
      if (normalized.startsWith("delete from module_papers.paper_event_links")) {
        events.push("delete-links");
        const ids = params[0] as string[];
        return { rows: ids.map((id) => ({ id })) };
      }
      if (normalized.startsWith("delete from module_papers.papers")) {
        events.push("delete-papers");
        return { rows: [{ id: "doc-1" }] };
      }
      throw new Error(`unexpected query: ${normalized}`);
    },
  };
  return { db, statements };
}

function spyPort(
  events: string[],
  options: {
    available?: boolean;
    failOnRecord?: string;
    availableThrows?: boolean;
  } = {},
) {
  const removed: EventLinkSource[] = [];
  const port: EventLinkPort = {
    async available() {
      events.push("available");
      if (options.availableThrows) throw new Error("boom");
      return options.available ?? true;
    },
    async create() {
      throw new Error("create is not expected during purge");
    },
    async update() {
      throw new Error("update is not expected during purge");
    },
    async get() {
      throw new Error("get is not expected during purge");
    },
    async remove(source) {
      events.push(`remove:${source.recordId}`);
      removed.push(source);
      if (options.failOnRecord === source.recordId) {
        throw new EventLinkError("invalid_input");
      }
    },
  };
  return { port, removed };
}

describe("purgeUserPapers", () => {
  it("removes each linked Dates projection before deleting links and papers", async () => {
    const events: string[] = [];
    const { db, statements } = fakeDb(
      [
        { id: "link-1", record_id: "doc-1" },
        { id: "link-2", record_id: "doc-2" },
      ],
      events,
    );
    const { port, removed } = spyPort(events);
    const resolver = vi.fn<PortResolver>(async () => port);

    const result = await purgeUserPapers(db, "user-1", { resolveEventLinkPort: resolver });

    expect(resolver).toHaveBeenCalledTimes(1);
    expect(resolver.mock.calls[0]![0].caller).toMatchObject({
      kind: "service",
      roleCap: "super_admin",
    });
    expect(events).toEqual([
      "select-links",
      "available",
      "remove:doc-1",
      "remove:doc-2",
      "delete-links",
      "delete-papers",
    ]);
    expect(removed).toEqual([
      { moduleKey: "papers", recordId: "doc-1", field: "expires_on" },
      { moduleKey: "papers", recordId: "doc-2", field: "expires_on" },
    ]);
    expect(statements[1]!.params).toEqual([["link-1", "link-2"]]);
    expect(statements[2]!.params).toEqual(["user-1"]);
    // Ownership predicate: the purged owner's documents and ownerless rows
    // created by them; never another user's owned document. Archived rows are
    // included (no archived_at filter).
    const selectSql = statements[0]!.sql;
    expect(selectSql).toContain("l.document_id in (select d.id");
    expect(selectSql).toContain("l.created_by = $1");
    expect(selectSql).toContain("l.record_id in (select d.id");
    const deleteSql = statements[2]!.sql;
    expect(deleteSql).toContain("owner_id = $1");
    expect(deleteSql).toContain("owner_id is null and created_by = $1");
    expect(deleteSql).not.toContain("archived_at");
    expect(result).toEqual({ documents_deleted: 1, links_deleted: 2 });
  });

  it("does not resolve the port when the user has no event links", async () => {
    const events: string[] = [];
    const { db, statements } = fakeDb([], events);
    const resolver = vi.fn<PortResolver>(async () => spyPort(events).port);

    const result = await purgeUserPapers(db, "user-1", { resolveEventLinkPort: resolver });

    expect(resolver).not.toHaveBeenCalled();
    expect(events).toEqual(["select-links", "delete-papers"]);
    expect(statements.some((statement) => statement.sql.includes("delete from module_papers.paper_event_links"))).toBe(false);
    expect(result).toEqual({ documents_deleted: 1, links_deleted: 0 });
  });

  it("rejects without deleting anything when a link exists and the port is unavailable", async () => {
    const events: string[] = [];
    const { db } = fakeDb([{ id: "link-1", record_id: "doc-1" }], events);
    const { port } = spyPort(events, { available: false });

    await expect(
      purgeUserPapers(db, "user-1", { resolveEventLinkPort: async () => port }),
    ).rejects.toMatchObject({ code: "unavailable" });
    expect(events).toEqual(["select-links", "available"]);
  });

  it("treats a thrown availability probe as unavailable", async () => {
    const events: string[] = [];
    const { db } = fakeDb([{ id: "link-1", record_id: "doc-1" }], events);
    const { port } = spyPort(events, { availableThrows: true });

    await expect(
      purgeUserPapers(db, "user-1", { resolveEventLinkPort: async () => port }),
    ).rejects.toMatchObject({ code: "unavailable" });
    expect(events).toEqual(["select-links", "available"]);
  });

  it("propagates a remove failure without deleting links or papers", async () => {
    const events: string[] = [];
    const { db } = fakeDb(
      [
        { id: "link-1", record_id: "doc-1" },
        { id: "link-2", record_id: "doc-2" },
      ],
      events,
    );
    const { port } = spyPort(events, { failOnRecord: "doc-2" });

    await expect(
      purgeUserPapers(db, "user-1", { resolveEventLinkPort: async () => port }),
    ).rejects.toMatchObject({ code: "invalid_input" });
    expect(events).toEqual(["select-links", "available", "remove:doc-1", "remove:doc-2"]);
  });

  it("accepts an explicit caller for the host port resolver", async () => {
    const events: string[] = [];
    const { db } = fakeDb([{ id: "link-1", record_id: "doc-1" }], events);
    const { port } = spyPort(events);
    const resolver = vi.fn<PortResolver>(async () => port);
    const caller = {
      kind: "session" as const,
      userId: "admin-1",
      role: "super_admin" as const,
    };

    await purgeUserPapers(db, "user-1", { resolveEventLinkPort: resolver, caller });

    expect(resolver.mock.calls[0]![0].caller).toEqual(caller);
  });
});
