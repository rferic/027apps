import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import type { Caller } from "@027apps/core/api/types.js";
import { validateManifest } from "@027apps/core/modules/manifest.js";
import { CategoryNotFoundError } from "@027apps/papers/catalogue.js";
import { DocumentsDomainError } from "@027apps/papers/errors.js";

/**
 * The Papers MCP registry must cover the manifest exactly and route every call
 * through the same REST use cases (`@/lib/paper-cases`), so validation,
 * idempotency, the actor trace and the optional dates bridge cannot drift
 * between HTTP and MCP. Read tools stay on `papers:read`, write tools on
 * `papers:read_write`; `papers_delete` is the only `optional` tool. No tool
 * accepts or returns files and `papers_get` never returns the full number.
 */

const USER = "33333333-3333-4333-8333-333333333333";
const HOLDER = "44444444-4444-4444-8444-444444444444";
const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const OTHER_DOCUMENT = "22222222-2222-4222-8222-222222222222";
const FULL_NUMBER = "SECRET-1234-Z";
const TODAY = "2026-12-20";

type Db = {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

const service = vi.hoisted(() => ({
  listDocumentSummaries: vi.fn(),
  getDocumentDetail: vi.fn(),
  createDocument: vi.fn(),
  updateDocument: vi.fn(),
  deleteDocument: vi.fn(),
  instanceToday: vi.fn(),
}));

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: ["papers:read", "papers:read_write"] as string[] | null,
  db: { query: async () => ({ rows: [] }) } as Db,
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: infra.db },
  }),
  runInTransaction: async (fn: (db: Db) => Promise<unknown>) => fn(infra.db),
}));

vi.mock("@027apps/papers/service.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/papers/service.js")>()),
  ...service,
}));

import { GET as listDocumentsRoute } from "@/app/api/v1/papers/route";
import { GET as getDocumentRoute } from "@/app/api/v1/papers/[id]/route";
import { papersToolRegistry } from "./papers";

const MANIFEST = validateManifest(
  JSON.parse(
    readFileSync(new URL("../../../../../packages/papers/manifest.json", import.meta.url), "utf8"),
  ),
);

type IdemRow = Record<string, unknown> & {
  endpoint: string;
  request_hash: string;
  status: string;
  response: unknown;
};

function idemKey(params: unknown[]): string {
  return `${String(params[1])}:${String(params[2])}`;
}

function idemInsert(
  rows: Map<string, IdemRow>,
  params: unknown[],
): { rows: Record<string, unknown>[] } {
  const id = idemKey(params);
  if (rows.has(id)) return { rows: [] };
  rows.set(id, {
    endpoint: String(params[3]),
    request_hash: String(params[4]),
    status: "pending",
    response: null,
  });
  return { rows: [{ key: params[2] }] };
}

function idemComplete(
  rows: Map<string, IdemRow>,
  params: unknown[],
): { rows: Record<string, unknown>[] } {
  const row = rows.get(idemKey(params));
  if (row && row.request_hash === String(params[3]) && row.status === "pending") {
    row.status = "completed";
    row.response = JSON.parse(String(params[4])) as unknown;
  }
  return { rows: [] };
}

function idemDelete(
  rows: Map<string, IdemRow>,
  params: unknown[],
): { rows: Record<string, unknown>[] } {
  if (params.length < 4) return { rows: [] };
  const row = rows.get(idemKey(params));
  if (row && row.request_hash === String(params[3]) && row.status === "pending") {
    rows.delete(idemKey(params));
  }
  return { rows: [] };
}

function idempotencyDb(): Db {
  const rows = new Map<string, IdemRow>();
  return {
    async query(sql, params = []) {
      if (sql.includes("INSERT INTO public.api_idempotency")) return idemInsert(rows, params);
      if (sql.includes("SELECT endpoint, request_hash, status, response")) {
        const row = rows.get(idemKey(params));
        return { rows: row ? [row] : [] };
      }
      if (sql.includes("UPDATE public.api_idempotency") && sql.includes("status = 'completed'")) {
        return idemComplete(rows, params);
      }
      if (sql.includes("DELETE FROM public.api_idempotency")) return idemDelete(rows, params);
      return { rows: [] };
    },
  };
}

function summary(overrides: Record<string, unknown> & { id: string }) {
  return {
    holder_id: HOLDER,
    holder_name: "Ana",
    category_key: "vehicle.insurance",
    subject: "Coche de Ana",
    issuer: "Seguros",
    number_last4: "678Z",
    issued_on: "2025-01-15",
    expires_on: "2027-01-15",
    state: "pending",
    visibility: "household",
    archived_at: null,
    renewed_at: null,
    alerts_enabled: true,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

const DOC = summary({ id: DOCUMENT });
const PASSPORT = summary({
  id: OTHER_DOCUMENT,
  category_key: "personal.passport",
  subject: "Pasaporte de Ana",
  expires_on: "2026-12-05",
  alerts_enabled: false,
  number_last4: "9999",
});
const LEASE = summary({
  id: "77777777-7777-4777-8777-777777777777",
  category_key: "home.lease",
  subject: "Alquiler",
  expires_on: "2028-06-30",
  holder_name: "Luis",
});

const LINK_VIEW = {
  status: "linked" as const,
  synced_expires_on: "2027-01-15",
  last_error: null,
  dismissed_at: null,
  removal_requested_at: null,
};

const delegated: Extract<Caller, { kind: "delegated" }> = {
  kind: "delegated",
  keyId: "key-1",
  scopes: ["papers:read", "papers:read_write"],
  roleCap: "user",
  userId: USER,
};

const serviceCaller: Extract<Caller, { kind: "service" }> = {
  kind: "service",
  keyId: "key-2",
  scopes: [],
  roleCap: "admin",
};

function context(caller: Caller = delegated) {
  return { caller, requestId: "req-1", moduleKey: "papers" };
}

const FILE_FIELDS = ["file", "files", "attachments", "file_path", "multipart"] as const;

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = delegated;
  infra.scopes = ["papers:read", "papers:read_write"];
  infra.db = idempotencyDb();
  service.instanceToday.mockResolvedValue(TODAY);
  service.listDocumentSummaries.mockResolvedValue([DOC, PASSPORT, LEASE]);
  service.getDocumentDetail.mockResolvedValue({ document: DOC, event_link: LINK_VIEW });
  service.createDocument.mockResolvedValue({ document: DOC, event_link: null });
  service.updateDocument.mockResolvedValue({ document: DOC, event_link: LINK_VIEW });
  service.deleteDocument.mockResolvedValue({ id: DOCUMENT, pending_removal: false });
});

describe("Papers MCP registry coverage", () => {
  it("covers the manifest's five tools exactly: two reads and three writes", () => {
    expect(Object.keys(papersToolRegistry).sort()).toEqual(
      MANIFEST.mcp_tools.map((tool) => tool.name).sort(),
    );
    expect(MANIFEST.mcp_tools).toMatchObject([
      { name: "papers_list", kind: "read", scopes: ["papers:read"], audience: "user", exposure: "default" },
      { name: "papers_get", kind: "read", scopes: ["papers:read"], audience: "user", exposure: "default" },
      { name: "papers_create", kind: "write", scopes: ["papers:read_write"], audience: "user", exposure: "default" },
      { name: "papers_update", kind: "write", scopes: ["papers:read_write"], audience: "user", exposure: "default" },
      { name: "papers_delete", kind: "write", scopes: ["papers:read_write"], audience: "user", exposure: "optional" },
    ]);
    expect(MANIFEST.docs.mcp).toBe("docs/mcp.md");
  });

  it("documents every tool with its own section in the package docs/mcp.md", () => {
    const doc = readFileSync(
      fileURLToPath(new URL("../../../../../packages/papers/docs/mcp.md", import.meta.url)),
      "utf8",
    );
    for (const tool of MANIFEST.mcp_tools) {
      expect(doc, tool.name).toMatch(new RegExp(`^### \`${tool.name}\``, "m"));
      expect(doc, tool.name).toContain("Kind:");
    }
  });

  it("advertises every schema as a strict JSON object and refuses file arguments", () => {
    const valid: Record<string, Record<string, unknown>> = {
      papers_list: {},
      papers_get: { document_id: DOCUMENT },
      papers_create: { holder_id: HOLDER, category_key: "other.other" },
      papers_update: { document_id: DOCUMENT, subject: "Nuevo" },
      papers_delete: { document_id: DOCUMENT },
    };
    for (const [name, entry] of Object.entries(papersToolRegistry)) {
      const schema = z.toJSONSchema(entry.schema, { io: "input", unrepresentable: "any" });
      expect(schema, name).toMatchObject({ type: "object", additionalProperties: false });
      expect(entry.schema.safeParse(valid[name]).success, name).toBe(true);
      for (const field of FILE_FIELDS) {
        expect(
          entry.schema.safeParse({ ...valid[name], [field]: "x" }).success,
          `${name} accepts ${field}`,
        ).toBe(false);
      }
    }
  });
});

describe("Papers MCP reads", () => {
  it("papers_list filters by category_key and group_key and never returns a number or files", async () => {
    const all = (await papersToolRegistry.papers_list!.run({}, context())) as {
      documents: Record<string, unknown>[];
      next_cursor: unknown;
    };
    expect(all.documents).toHaveLength(3);
    expect(all.next_cursor).toBeNull();

    const byCategory = (await papersToolRegistry.papers_list!.run(
      { category_key: "vehicle.insurance" },
      context(),
    )) as { documents: { id: string; category_label: string; group_key: string }[] };
    expect(byCategory.documents.map((row) => row.id)).toEqual([DOCUMENT]);
    expect(byCategory.documents[0]).toMatchObject({
      category_label: "Vehicle insurance",
      group_key: "vehicle",
      alerts_enabled: true,
      number_last4: "678Z",
    });

    const byGroup = (await papersToolRegistry.papers_list!.run(
      { group_key: "home" },
      context(),
    )) as { documents: { id: string }[] };
    expect(byGroup.documents.map((row) => row.id)).toEqual([LEASE.id]);

    const serialized = JSON.stringify(all);
    expect(serialized).not.toContain(FULL_NUMBER);
    expect(serialized).not.toMatch(/"(files?|attachments|file_path)"\s*:/);
    expect(all.documents[0]).not.toHaveProperty("number");
    expect(all.documents[0]).not.toHaveProperty("files");

    await expect(
      papersToolRegistry.papers_list!.run({ category_key: "personal.unknown" }, context()),
    ).rejects.toMatchObject({ name: "DomainError", code: "category_not_found" });
  });

  it("papers_get returns the category and event link state and never the full number", async () => {
    const result = (await papersToolRegistry.papers_get!.run(
      { document_id: DOCUMENT },
      context(),
    )) as { document: Record<string, unknown>; event_link: unknown };

    expect(result.event_link).toEqual(LINK_VIEW);
    expect(result.document).toMatchObject({
      id: DOCUMENT,
      category_key: "vehicle.insurance",
      category_label: "Vehicle insurance",
      group_key: "vehicle",
      group_label: "Vehicle",
      alerts_enabled: true,
      number_last4: "678Z",
    });
    expect(result.document).not.toHaveProperty("number");
    expect(JSON.stringify(result)).not.toContain(FULL_NUMBER);
    expect(JSON.stringify(result)).not.toMatch(/"(files?|attachments|file_path)"\s*:/);
    expect(service.getDocumentDetail).toHaveBeenCalledWith(
      expect.objectContaining({ caller: delegated, locale: "en" }),
      USER,
      DOCUMENT,
    );
  });

  it("papers_list and papers_get answer exactly like GET /api/v1/papers and GET /api/v1/papers/{id}", async () => {
    const listResponse = await listDocumentsRoute(
      new Request(`http://localhost/api/v1/papers?category_key=vehicle.insurance`, {
        headers: { "accept-language": "en" },
      }),
    );
    expect(listResponse.status).toBe(200);
    const viaList = await papersToolRegistry.papers_list!.run(
      { category_key: "vehicle.insurance" },
      context(delegated),
    );
    expect(viaList).toEqual(await listResponse.json());

    const detailResponse = await getDocumentRoute(
      new Request(`http://localhost/api/v1/papers/${DOCUMENT}`, {
        headers: { "accept-language": "en" },
      }),
      { params: Promise.resolve({ id: DOCUMENT }) },
    );
    expect(detailResponse.status).toBe(200);
    const viaGet = await papersToolRegistry.papers_get!.run(
      { document_id: DOCUMENT },
      context(delegated),
    );
    expect(viaGet).toEqual(await detailResponse.json());
  });
});

describe("Papers MCP writes", () => {
  it("papers_create forwards category, alerts_enabled, trace user and idempotency to the route use case", async () => {
    const args = {
      holder_id: HOLDER,
      category_key: "vehicle.insurance",
      subject: "Coche de Ana",
      number: FULL_NUMBER,
      expires_on: "2027-01-15",
      alerts_enabled: true,
      idempotency_key: "create-1",
    };
    const first = (await papersToolRegistry.papers_create!.run(args, context())) as {
      document: Record<string, unknown>;
      event_link: unknown;
    };
    expect(service.createDocument).toHaveBeenCalledTimes(1);
    expect(service.createDocument).toHaveBeenCalledWith(
      expect.objectContaining({ caller: delegated, locale: "en" }),
      USER,
      expect.objectContaining({
        holder_id: HOLDER,
        category_key: "vehicle.insurance",
        alerts_enabled: true,
        expires_on: "2027-01-15",
        locale: "en",
      }),
    );
    expect(first.document).toMatchObject({
      category_label: "Vehicle insurance",
      alerts_enabled: true,
      number_last4: "678Z",
    });
    expect(first.document).not.toHaveProperty("number");
    expect(JSON.stringify(first)).not.toContain(FULL_NUMBER);
    expect(JSON.stringify(first)).not.toMatch(/"(files?|attachments|file_path)"\s*:/);

    const replay = await papersToolRegistry.papers_create!.run(args, context());
    expect(replay).toEqual(first);
    expect(service.createDocument).toHaveBeenCalledTimes(1);
  });

  it("papers_create and papers_update validate the category against the catalogue", async () => {
    service.createDocument.mockRejectedValueOnce(new CategoryNotFoundError("personal.unknown"));
    await expect(
      papersToolRegistry.papers_create!.run(
        { holder_id: HOLDER, category_key: "personal.unknown" },
        context(),
      ),
    ).rejects.toMatchObject({ name: "DomainError", code: "category_not_found" });

    service.updateDocument.mockRejectedValueOnce(new CategoryNotFoundError("personal.unknown"));
    await expect(
      papersToolRegistry.papers_update!.run(
        { document_id: DOCUMENT, category_key: "personal.unknown" },
        context(),
      ),
    ).rejects.toMatchObject({ name: "DomainError", code: "category_not_found" });
  });

  it("papers_create and papers_update surface the alerts switch rules as domain errors", async () => {
    service.createDocument.mockRejectedValueOnce(
      new DocumentsDomainError("alerts_require_expiry", "alerts require an expiry"),
    );
    await expect(
      papersToolRegistry.papers_create!.run(
        { holder_id: HOLDER, category_key: "vehicle.insurance", alerts_enabled: true },
        context(),
      ),
    ).rejects.toMatchObject({ name: "DomainError", code: "alerts_require_expiry" });

    service.updateDocument.mockRejectedValueOnce(
      new DocumentsDomainError("event_link_unavailable", "the dates module is not available"),
    );
    await expect(
      papersToolRegistry.papers_update!.run(
        { document_id: DOCUMENT, alerts_enabled: true, expires_on: "2027-01-15" },
        context(),
      ),
    ).rejects.toMatchObject({ name: "DomainError", code: "event_link_unavailable" });
  });

  it("papers_update requires a change and forwards category, alerts_enabled and idempotency", async () => {
    expect(
      papersToolRegistry.papers_update!.schema.safeParse({ document_id: DOCUMENT }).success,
    ).toBe(false);

    const args = {
      document_id: DOCUMENT,
      category_key: "home.lease",
      alerts_enabled: true,
      expires_on: "2027-02-01",
      idempotency_key: "update-1",
    };
    const result = (await papersToolRegistry.papers_update!.run(args, context())) as {
      document: Record<string, unknown>;
      event_link: unknown;
    };
    expect(service.updateDocument).toHaveBeenCalledWith(
      expect.objectContaining({ caller: delegated, locale: "en" }),
      USER,
      DOCUMENT,
      expect.objectContaining({
        category_key: "home.lease",
        alerts_enabled: true,
        expires_on: "2027-02-01",
        locale: "en",
      }),
    );
    expect(result.document.category_key).toBe("vehicle.insurance");
    expect(JSON.stringify(result)).not.toContain(FULL_NUMBER);

    const replay = await papersToolRegistry.papers_update!.run(args, context());
    expect(replay).toEqual(result);
    expect(service.updateDocument).toHaveBeenCalledTimes(1);
  });

  it("papers_delete removes through the route case and honours idempotency", async () => {
    const args = { document_id: DOCUMENT, idempotency_key: "delete-1" };
    const result = await papersToolRegistry.papers_delete!.run(args, context());
    expect(result).toEqual({ id: DOCUMENT, pending_removal: false });
    expect(service.deleteDocument).toHaveBeenCalledWith(
      expect.objectContaining({ caller: delegated, locale: "en" }),
      USER,
      DOCUMENT,
    );

    const replay = await papersToolRegistry.papers_delete!.run(args, context());
    expect(replay).toEqual(result);
    expect(service.deleteDocument).toHaveBeenCalledTimes(1);
  });

  it("refuses an instance key without a user as insufficient_scope before touching the service", async () => {
    await expect(
      papersToolRegistry.papers_list!.run({}, context(serviceCaller)),
    ).rejects.toMatchObject({ name: "DomainError", code: "insufficient_scope" });
    expect(service.listDocumentSummaries).not.toHaveBeenCalled();
  });
});
