import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import {
  DocumentsDomainError,
  type DocumentsErrorCode,
} from "@027apps/papers/errors.js";
import type { DocumentSummary } from "@027apps/papers/service.js";
import { GET as listDocumentsRoute, POST as createDocumentRoute } from "./route";
import {
  GET as getDocumentRoute,
  PATCH as updateDocumentRoute,
  DELETE as deleteDocumentRoute,
} from "./[id]/route";
import { GET as listCategoriesRoute } from "./categories/route";
import { GET as listHoldersRoute, POST as createHolderRoute } from "./holders/route";
import { PATCH as updateHolderRoute, DELETE as deleteHolderRoute } from "./holders/[id]/route";
import { POST as renewRoute } from "./[id]/renewal/route";
import { POST as archiveRoute } from "./[id]/archive/route";
import { POST as enableEventRoute, DELETE as disableEventRoute } from "./[id]/event/route";

/**
 * The Papers REST surface, pinned through the real route handlers: module
 * scopes, zod validation, the ADR 0007 envelope, idempotent writes, filters,
 * cursor pagination, alerts, the number-only-in-its-route rule and the
 * rejection of multipart/binary/file fields.
 */

const USER = "33333333-3333-4333-8333-333333333333";
const HOLDER = "44444444-4444-4444-8444-444444444444";
const DOCUMENT = "11111111-1111-4111-8111-111111111111";
const OTHER_DOCUMENT = "22222222-2222-4222-8222-222222222222";
const FULL_NUMBER = "SECRET-1234-Z";
const TODAY = "2026-12-20";

const session: Caller = { kind: "session", userId: USER, role: "user" };

type Db = {
  query(sql: string, params?: unknown[]): Promise<{ rows: Record<string, unknown>[] }>;
};

const service = vi.hoisted(() => ({
  listDocumentSummaries: vi.fn(),
  getDocumentDetail: vi.fn(),
  createDocument: vi.fn(),
  updateDocument: vi.fn(),
  deleteDocument: vi.fn(),
  applyRenewalAction: vi.fn(),
  archiveDocument: vi.fn(),
  enableDocumentAlerts: vi.fn(),
  disableDocumentAlerts: vi.fn(),
  instanceToday: vi.fn(),
}));

const holders = vi.hoisted(() => ({
  listHolders: vi.fn(),
  createHolder: vi.fn(),
  updateHolder: vi.fn(),
  deleteHolder: vi.fn(),
}));

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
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

vi.mock("@027apps/papers/holders.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@027apps/papers/holders.js")>()),
  ...holders,
}));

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
  const id = idemKey(params);
  const row = rows.get(id);
  if (row && row.request_hash === String(params[3]) && row.status === "pending") {
    rows.delete(id);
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

function summary(overrides: Partial<DocumentSummary> & { id: string }): DocumentSummary {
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

const LINK_VIEW = {
  status: "linked" as const,
  synced_expires_on: "2027-01-15",
  last_error: null,
  dismissed_at: null,
  removal_requested_at: null,
};

function request(path: string, init?: RequestInit): Request {
  return new Request(`http://localhost/api/v1${path}`, init);
}

function jsonRequest(
  path: string,
  method: string,
  body: unknown,
  headers: Record<string, string> = {},
): Request {
  return request(path, {
    method,
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
  });
}

function params(id: string): { params: Promise<{ id: string }> } {
  return { params: Promise.resolve({ id }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  infra.caller = session;
  infra.scopes = ["papers:read", "papers:read_write"];
  infra.db = idempotencyDb();
  service.instanceToday.mockResolvedValue(TODAY);
  service.listDocumentSummaries.mockResolvedValue([DOC]);
  service.getDocumentDetail.mockResolvedValue({ document: DOC, event_link: null });
  service.createDocument.mockResolvedValue({ document: DOC, event_link: null });
  service.updateDocument.mockResolvedValue({ document: DOC, event_link: null });
  service.deleteDocument.mockResolvedValue({ id: DOCUMENT, pending_removal: false });
  service.applyRenewalAction.mockResolvedValue({
    document: {
      id: DOCUMENT,
      state: "in_progress",
      expires_on: "2027-01-15",
      renewed_at: null,
      archived_at: null,
    },
    cycle: {
      id: "55555555-5555-4555-8555-555555555555",
      document_id: DOCUMENT,
      expires_before: "2027-01-15",
      expires_after: null,
      started_on: TODAY,
      finished_on: null,
      actor_id: USER,
      created_at: "2026-12-20T10:00:00.000Z",
    },
  });
  service.archiveDocument.mockResolvedValue({
    id: DOCUMENT,
    state: "pending",
    expires_on: "2027-01-15",
    renewed_at: null,
    archived_at: "2026-12-20T10:00:00.000Z",
    archived: true,
  });
  service.enableDocumentAlerts.mockResolvedValue({ document: DOC, event_link: LINK_VIEW });
  service.disableDocumentAlerts.mockResolvedValue({ document: DOC, event_link: null });
  holders.listHolders.mockResolvedValue([
    {
      id: HOLDER,
      display_name: "Ana",
      user_id: USER,
      archived_at: null,
      created_by: USER,
      created_at: "2026-12-20T10:00:00.000Z",
      updated_at: "2026-12-20T10:00:00.000Z",
      document_count: 2,
    },
  ]);
  holders.createHolder.mockResolvedValue({
    id: HOLDER,
    display_name: "Ana",
    user_id: null,
    archived_at: null,
    created_by: USER,
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T10:00:00.000Z",
  });
  holders.updateHolder.mockResolvedValue({
    id: HOLDER,
    display_name: "Ana María",
    user_id: USER,
    archived_at: null,
    created_by: USER,
    created_at: "2026-12-20T10:00:00.000Z",
    updated_at: "2026-12-20T11:00:00.000Z",
  });
  holders.deleteHolder.mockResolvedValue({ id: HOLDER, deleted: true });
});

describe("Papers routes authorization", () => {
  it("answers 401 without a session and 403 without the module scope", async () => {
    infra.caller = { kind: "anon" };
    expect((await listDocumentsRoute(request("/papers"))).status).toBe(401);
    expect((await createDocumentRoute(jsonRequest("/papers", "POST", {}))).status).toBe(401);

    infra.caller = session;
    infra.scopes = null;
    expect((await listDocumentsRoute(request("/papers"))).status).toBe(403);
    expect((await listCategoriesRoute(request("/papers/categories"))).status).toBe(403);
    expect((await listHoldersRoute(request("/papers/holders"))).status).toBe(403);
    expect(service.listDocumentSummaries).not.toHaveBeenCalled();
    expect(holders.listHolders).not.toHaveBeenCalled();
  });

  it("enforces papers:read for reads and papers:read_write for writes", async () => {
    infra.scopes = ["papers:read"];
    expect((await listDocumentsRoute(request("/papers"))).status).toBe(200);
    expect((await listCategoriesRoute(request("/papers/categories"))).status).toBe(200);
    expect(
      (await createDocumentRoute(jsonRequest("/papers", "POST", { holder_id: HOLDER, category_key: "other.other" }))).status,
    ).toBe(403);
    expect(
      (await updateDocumentRoute(jsonRequest(`/papers/${DOCUMENT}`, "PATCH", { subject: "x" }), params(DOCUMENT))).status,
    ).toBe(403);
    expect((await deleteDocumentRoute(request(`/papers/${DOCUMENT}`, { method: "DELETE" }), params(DOCUMENT))).status).toBe(403);
    expect((await renewRoute(jsonRequest(`/papers/${DOCUMENT}/renewal`, "POST", { action: "start" }), params(DOCUMENT))).status).toBe(403);
    expect((await archiveRoute(jsonRequest(`/papers/${DOCUMENT}/archive`, "POST", { archived: true }), params(DOCUMENT))).status).toBe(403);
    expect((await enableEventRoute(request(`/papers/${DOCUMENT}/event`, { method: "POST" }), params(DOCUMENT))).status).toBe(403);
    expect((await disableEventRoute(request(`/papers/${DOCUMENT}/event`, { method: "DELETE" }), params(DOCUMENT))).status).toBe(403);
    expect((await createHolderRoute(jsonRequest("/papers/holders", "POST", { display_name: "Ana" }))).status).toBe(403);
    expect(service.createDocument).not.toHaveBeenCalled();
    expect(holders.createHolder).not.toHaveBeenCalled();

    infra.scopes = ["papers:read_write"];
    expect((await listDocumentsRoute(request("/papers"))).status).toBe(403);
    expect((await getDocumentRoute(request(`/papers/${DOCUMENT}`), params(DOCUMENT))).status).toBe(403);
  });
});

describe("GET /api/v1/papers", () => {
  it("lists documents with category label, group, days_left, expiry_status, alerts_enabled and number_last4", async () => {
    const response = await listDocumentsRoute(request("/papers?category_key=vehicle.insurance&group_key=vehicle"));
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      documents: Record<string, unknown>[];
      next_cursor: string | null;
    };
    expect(body.next_cursor).toBeNull();
    expect(body.documents).toHaveLength(1);
    expect(body.documents[0]).toMatchObject({
      id: DOCUMENT,
      category_key: "vehicle.insurance",
      category_label: "Vehicle insurance",
      category_color: "rose",
      category_icon: "shield",
      group_key: "vehicle",
      group_label: "Vehicle",
      group_color: "indigo",
      group_icon: "car",
      days_left: 26,
      expiry_status: "due_30",
      alerts_enabled: true,
      number_last4: "678Z",
      holder_name: "Ana",
    });
    expect(body.documents[0]).not.toHaveProperty("number");
    expect(body.documents[0]).not.toHaveProperty("files");
    expect(JSON.stringify(body)).not.toContain(FULL_NUMBER);
  });

  it("filters by holder, state, expiry band, search and group, hides archived and sorts by category", async () => {
    const luis = summary({
      id: OTHER_DOCUMENT,
      holder_name: "Luis",
      holder_id: "66666666-6666-4666-8666-666666666666",
      category_key: "personal.dni",
      expires_on: "2026-12-05",
      subject: null,
      alerts_enabled: false,
      number_last4: "9999",
    });
    const noExpiry = summary({
      id: "77777777-7777-4777-8777-777777777777",
      category_key: "other.other",
      subject: "Papeles",
      expires_on: null,
      alerts_enabled: false,
      number_last4: null,
    });
    const archived = summary({
      id: "88888888-8888-4888-8888-888888888888",
      archived_at: "2026-12-01T00:00:00.000Z",
      category_key: "personal.passport",
    });
    service.listDocumentSummaries.mockResolvedValue([DOC, luis, noExpiry, archived]);

    const byHolder = (await (await listDocumentsRoute(request(`/papers?holder_id=${luis.holder_id}`))).json()) as {
      documents: { id: string }[];
    };
    expect(byHolder.documents.map((row) => row.id)).toEqual([OTHER_DOCUMENT]);

    const byState = (await (await listDocumentsRoute(request("/papers?state=pending"))).json()) as {
      documents: { id: string }[];
    };
    expect(byState.documents).toHaveLength(3);

    const expired = (await (await listDocumentsRoute(request("/papers?expiry_status=expired"))).json()) as {
      documents: { id: string }[];
    };
    expect(expired.documents.map((row) => row.id)).toEqual([OTHER_DOCUMENT]);

    const none = (await (await listDocumentsRoute(request("/papers?expiry_status=none"))).json()) as {
      documents: { id: string }[];
    };
    expect(none.documents.map((row) => row.id)).toEqual(["77777777-7777-4777-8777-777777777777"]);

    const search = (await (await listDocumentsRoute(request("/papers?q=coche%20de%20ana"))).json()) as {
      documents: { id: string }[];
    };
    expect(search.documents.map((row) => row.id)).toEqual([DOCUMENT]);

    const byGroup = (await (await listDocumentsRoute(request("/papers?group_key=vehicle"))).json()) as {
      documents: { id: string }[];
    };
    expect(byGroup.documents.map((row) => row.id)).toEqual([DOCUMENT]);

    const archivedIncluded = (await (
      await listDocumentsRoute(request("/papers?include_archived=true"))
    ).json()) as { documents: { id: string }[] };
    expect(archivedIncluded.documents.map((row) => row.id)).toContain("88888888-8888-4888-8888-888888888888");

    const byCategory = (await (
      await listDocumentsRoute(request("/papers?sort=category"))
    ).json()) as { documents: { id: string }[] };
    expect(byCategory.documents.map((row) => row.id)).toEqual([
      OTHER_DOCUMENT,
      DOCUMENT,
      "77777777-7777-4777-8777-777777777777",
    ]);
  });

  it("paginates with an opaque cursor and rejects a malformed cursor with 400", async () => {
    const second = summary({ id: OTHER_DOCUMENT, category_key: "personal.dni", expires_on: "2027-01-20", holder_name: "Luis" });
    service.listDocumentSummaries.mockResolvedValue([DOC, second]);

    const first = (await (await listDocumentsRoute(request("/papers?limit=1"))).json()) as {
      documents: { id: string }[];
      next_cursor: string | null;
    };
    expect(first.documents.map((row) => row.id)).toEqual([DOCUMENT]);
    expect(first.next_cursor).toBeTypeOf("string");

    const secondPage = (await (
      await listDocumentsRoute(request(`/papers?limit=1&cursor=${first.next_cursor}`))
    ).json()) as { documents: { id: string }[]; next_cursor: string | null };
    expect(secondPage.documents.map((row) => row.id)).toEqual([OTHER_DOCUMENT]);
    expect(secondPage.next_cursor).toBeNull();

    const badCursor = await listDocumentsRoute(request("/papers?cursor=not-base64"));
    expect(badCursor.status).toBe(400);
    await expect(badCursor.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
  });

  it("rejects an invalid query parameter and an unknown category with the domain code", async () => {
    const bad = await listDocumentsRoute(request("/papers?state=bogus"));
    expect(bad.status).toBe(400);
    await expect(bad.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });

    const unknown = await listDocumentsRoute(request("/papers?category_key=nope.nope"));
    expect(unknown.status).toBe(400);
    await expect(unknown.json()).resolves.toMatchObject({ error: { code: "category_not_found" } });
  });
});

describe("GET /api/v1/papers/{id}", () => {
  it("returns the detail without the number and event_link null when there are no events", async () => {
    const response = await getDocumentRoute(request(`/papers/${DOCUMENT}`), params(DOCUMENT));
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      document: Record<string, unknown>;
      event_link: unknown;
    };
    expect(body.event_link).toBeNull();
    expect(body.document).toMatchObject({
      id: DOCUMENT,
      category_label: "Vehicle insurance",
      category_color: "rose",
      category_icon: "shield",
      group_key: "vehicle",
      group_color: "indigo",
      group_icon: "car",
      days_left: 26,
      expiry_status: "due_30",
      alerts_enabled: true,
      number_last4: "678Z",
    });
    expect(body.document).not.toHaveProperty("number");
    expect(JSON.stringify(body)).not.toContain(FULL_NUMBER);
  });

  it("returns the event link state when it exists", async () => {
    service.getDocumentDetail.mockResolvedValue({ document: DOC, event_link: LINK_VIEW });
    const response = await getDocumentRoute(request(`/papers/${DOCUMENT}`), params(DOCUMENT));
    await expect(response.json()).resolves.toMatchObject({ event_link: LINK_VIEW });
  });

  it("answers 404 for a malformed id and maps not_found from the service", async () => {
    expect(
      (await getDocumentRoute(request("/papers/not-a-uuid"), params("not-a-uuid"))).status,
    ).toBe(404);
    expect(service.getDocumentDetail).not.toHaveBeenCalled();

    service.getDocumentDetail.mockRejectedValueOnce(
      new DocumentsDomainError("not_found", "Document not found"),
    );
    const missing = await getDocumentRoute(request(`/papers/${DOCUMENT}`), params(DOCUMENT));
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toMatchObject({ error: { code: "not_found" } });
  });
});

describe("POST /api/v1/papers", () => {
  const body = {
    holder_id: HOLDER,
    category_key: "vehicle.insurance",
    subject: "Coche de Ana",
    number: FULL_NUMBER,
    expires_on: "2027-01-15",
    alerts_enabled: true,
  };

  it("creates a document with alerts_enabled, returns 201 and event_link null without events", async () => {
    const response = await createDocumentRoute(jsonRequest("/papers", "POST", body));
    expect(response.status).toBe(201);
    const payload = (await response.json()) as {
      document: Record<string, unknown>;
      event_link: unknown;
    };
    expect(payload.event_link).toBeNull();
    expect(payload.document).toMatchObject({ id: DOCUMENT, alerts_enabled: true, number_last4: "678Z" });
    expect(payload.document).not.toHaveProperty("number");
    expect(JSON.stringify(payload)).not.toContain(FULL_NUMBER);
    expect(service.createDocument).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      expect.objectContaining({
        holder_id: HOLDER,
        category_key: "vehicle.insurance",
        alerts_enabled: true,
        expires_on: "2027-01-15",
        locale: "en",
      }),
    );
  });

  it("rejects unknown fields, file metadata, multipart and binary bodies", async () => {
    for (const extra of [
      { file: "base64" },
      { files: [] },
      { attachments: [{ name: "dni.pdf" }] },
      { path: "/tmp/dni.pdf" },
    ]) {
      const response = await createDocumentRoute(jsonRequest("/papers", "POST", { ...body, ...extra }));
      expect(response.status, JSON.stringify(extra)).toBe(400);
      await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    }
    const multipart = await createDocumentRoute(
      request("/papers", {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=x" },
        body: "--x\r\n--x--",
      }),
    );
    expect(multipart.status).toBe(400);
    const binary = await createDocumentRoute(
      request("/papers", {
        method: "POST",
        headers: { "content-type": "application/octet-stream" },
        body: JSON.stringify(body),
      }),
    );
    expect(binary.status).toBe(400);
    expect(service.createDocument).not.toHaveBeenCalled();
  });

  it("validates required fields and the alerts boolean before the service", async () => {
    for (const invalid of [
      { category_key: "other.other" },
      { holder_id: HOLDER },
      { ...body, holder_id: "not-a-uuid" },
      { ...body, alerts_enabled: "yes" },
      { ...body, expires_on: "2026-02-31" },
    ]) {
      const response = await createDocumentRoute(jsonRequest("/papers", "POST", invalid));
      expect(response.status).toBe(400);
      await expect(response.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
    }
    expect(service.createDocument).not.toHaveBeenCalled();
  });

  it("replays an idempotent create once per key and refuses a different payload", async () => {
    const key = "idem-create-1";
    const first = await createDocumentRoute(
      jsonRequest("/papers", "POST", body, { "idempotency-key": key }),
    );
    const second = await createDocumentRoute(
      jsonRequest("/papers", "POST", body, { "idempotency-key": key }),
    );
    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(await second.json()).toEqual(await first.json());
    expect(service.createDocument).toHaveBeenCalledTimes(1);

    const mismatch = await createDocumentRoute(
      jsonRequest("/papers", "POST", { ...body, subject: "Otro" }, { "idempotency-key": key }),
    );
    expect(mismatch.status).toBe(409);
    await expect(mismatch.json()).resolves.toMatchObject({
      error: { code: "conflict", details: { idempotency: "payload_mismatch" } },
    });
    expect(service.createDocument).toHaveBeenCalledTimes(1);

    await createDocumentRoute(
      jsonRequest("/papers", "POST", body, { "idempotency-key": "idem-create-2" }),
    );
    expect(service.createDocument).toHaveBeenCalledTimes(2);
  });

  it("maps domain errors to the ADR 0007 envelope with their HTTP status", async () => {
    const cases: [DocumentsErrorCode, number][] = [
      ["alerts_require_expiry", 400],
      ["event_link_unavailable", 503],
      ["event_link_invalid_input", 400],
      ["event_link_source_mismatch", 400],
      ["event_link_sync_failed", 409],
      ["category_not_found", 400],
      ["private_requires_holder_user", 400],
      ["document_archived", 409],
      ["holder_has_documents", 409],
      ["expiry_not_advanced", 400],
      ["invalid_renewal_transition", 409],
      ["event_link_no_access", 403],
    ];
    for (const [code, status] of cases) {
      service.createDocument.mockRejectedValueOnce(new DocumentsDomainError(code, "boom"));
      const response = await createDocumentRoute(jsonRequest("/papers", "POST", body));
      expect(response.status, code).toBe(status);
      await expect(response.json()).resolves.toMatchObject({ error: { code } });
    }
  });
});

describe("PATCH and DELETE /api/v1/papers/{id}", () => {
  it("edits alerts_enabled, category and expiry through the service", async () => {
    const patch = {
      category_key: "vehicle.inspection",
      expires_on: "2028-01-15",
      alerts_enabled: false,
    };
    const response = await updateDocumentRoute(
      jsonRequest(`/papers/${DOCUMENT}`, "PATCH", patch),
      params(DOCUMENT),
    );
    expect(response.status).toBe(200);
    expect(service.updateDocument).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      DOCUMENT,
      expect.objectContaining({ ...patch, locale: "en" }),
    );
    const body = (await response.json()) as { document: Record<string, unknown>; event_link: unknown };
    expect(body.event_link).toBeNull();
    expect(body.document.alerts_enabled).toBe(true);
  });

  it("rejects an empty patch, unknown fields and invalid values; maps alerts errors", async () => {
    expect(
      (await updateDocumentRoute(jsonRequest(`/papers/${DOCUMENT}`, "PATCH", {}), params(DOCUMENT))).status,
    ).toBe(400);
    expect(
      (await updateDocumentRoute(jsonRequest(`/papers/${DOCUMENT}`, "PATCH", { file: "x" }), params(DOCUMENT))).status,
    ).toBe(400);
    expect(
      (await updateDocumentRoute(jsonRequest(`/papers/${DOCUMENT}`, "PATCH", { alerts_enabled: "on" }), params(DOCUMENT))).status,
    ).toBe(400);
    expect(
      (await updateDocumentRoute(request("/papers/not-a-uuid", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ subject: "x" }) }), params("not-a-uuid"))).status,
    ).toBe(404);
    expect(service.updateDocument).not.toHaveBeenCalled();

    for (const [code, status] of [
      ["alerts_require_expiry", 400],
      ["event_link_unavailable", 503],
      ["event_link_sync_failed", 409],
    ] as [DocumentsErrorCode, number][]) {
      service.updateDocument.mockRejectedValueOnce(new DocumentsDomainError(code, "boom"));
      const response = await updateDocumentRoute(
        jsonRequest(`/papers/${DOCUMENT}`, "PATCH", { alerts_enabled: true }),
        params(DOCUMENT),
      );
      expect(response.status, code).toBe(status);
      await expect(response.json()).resolves.toMatchObject({ error: { code } });
    }
  });

  it("deletes with 204, passes errors and replays an idempotent delete", async () => {
    const response = await deleteDocumentRoute(
      request(`/papers/${DOCUMENT}`, { method: "DELETE", headers: { "idempotency-key": "del-1" } }),
      params(DOCUMENT),
    );
    expect(response.status).toBe(204);
    expect(service.deleteDocument).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      DOCUMENT,
    );

    const replay = await deleteDocumentRoute(
      request(`/papers/${DOCUMENT}`, { method: "DELETE", headers: { "idempotency-key": "del-1" } }),
      params(DOCUMENT),
    );
    expect(replay.status).toBe(204);
    expect(service.deleteDocument).toHaveBeenCalledTimes(1);

    service.deleteDocument.mockRejectedValueOnce(
      new DocumentsDomainError("event_link_sync_failed", "event remove failed"),
    );
    const failed = await deleteDocumentRoute(
      request(`/papers/${DOCUMENT}`, { method: "DELETE" }),
      params(DOCUMENT),
    );
    expect(failed.status).toBe(409);
    await expect(failed.json()).resolves.toMatchObject({ error: { code: "event_link_sync_failed" } });
  });
});

describe("renewal and archive routes", () => {
  it("runs start, finish and cancel, and validates finish needs expires_on", async () => {
    const start = await renewRoute(
      jsonRequest(`/papers/${DOCUMENT}/renewal`, "POST", { action: "start" }),
      params(DOCUMENT),
    );
    expect(start.status).toBe(200);
    expect(service.applyRenewalAction).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      DOCUMENT,
      { action: "start" },
    );
    await expect(start.json()).resolves.toMatchObject({
      document: { id: DOCUMENT, state: "in_progress" },
      cycle: { document_id: DOCUMENT, started_on: TODAY },
    });

    const missingExpiry = await renewRoute(
      jsonRequest(`/papers/${DOCUMENT}/renewal`, "POST", { action: "finish" }),
      params(DOCUMENT),
    );
    expect(missingExpiry.status).toBe(400);
    await expect(missingExpiry.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });

    service.applyRenewalAction.mockRejectedValueOnce(
      new DocumentsDomainError("expiry_not_advanced", "not advanced"),
    );
    const notAdvanced = await renewRoute(
      jsonRequest(`/papers/${DOCUMENT}/renewal`, "POST", { action: "finish", expires_on: "2027-01-15" }),
      params(DOCUMENT),
    );
    expect(notAdvanced.status).toBe(400);
    await expect(notAdvanced.json()).resolves.toMatchObject({ error: { code: "expiry_not_advanced" } });

    service.applyRenewalAction.mockRejectedValueOnce(
      new DocumentsDomainError("invalid_renewal_transition", "invalid"),
    );
    const invalid = await renewRoute(
      jsonRequest(`/papers/${DOCUMENT}/renewal`, "POST", { action: "cancel" }),
      params(DOCUMENT),
    );
    expect(invalid.status).toBe(409);
    await expect(invalid.json()).resolves.toMatchObject({ error: { code: "invalid_renewal_transition" } });
  });

  it("archives and unarchives through the service", async () => {
    const response = await archiveRoute(
      jsonRequest(`/papers/${DOCUMENT}/archive`, "POST", { archived: true }),
      params(DOCUMENT),
    );
    expect(response.status).toBe(200);
    expect(service.archiveDocument).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      DOCUMENT,
      true,
    );
    await expect(response.json()).resolves.toMatchObject({
      document: { id: DOCUMENT, archived: true },
    });

    const bad = await archiveRoute(
      jsonRequest(`/papers/${DOCUMENT}/archive`, "POST", { archived: "yes" }),
      params(DOCUMENT),
    );
    expect(bad.status).toBe(400);
  });
});

describe("event link routes", () => {
  it("enables and disables alerts, returning document and the link state", async () => {
    const enabled = await enableEventRoute(
      request(`/papers/${DOCUMENT}/event`, { method: "POST" }),
      params(DOCUMENT),
    );
    expect(enabled.status).toBe(200);
    expect(service.enableDocumentAlerts).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      DOCUMENT,
      { locale: "en" },
    );
    await expect(enabled.json()).resolves.toMatchObject({
      document: { id: DOCUMENT, alerts_enabled: true },
      event_link: LINK_VIEW,
    });

    const disabled = await disableEventRoute(
      request(`/papers/${DOCUMENT}/event`, { method: "DELETE" }),
      params(DOCUMENT),
    );
    expect(disabled.status).toBe(200);
    expect(service.disableDocumentAlerts).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      DOCUMENT,
    );
    await expect(disabled.json()).resolves.toMatchObject({ event_link: null });
  });

  it("maps switch errors and rejects multipart or unexpected bodies", async () => {
    for (const [code, status] of [
      ["event_link_unavailable", 503],
      ["alerts_require_expiry", 400],
      ["event_link_invalid_input", 400],
      ["event_link_source_mismatch", 400],
      ["event_link_sync_failed", 409],
      ["document_archived", 409],
    ] as [DocumentsErrorCode, number][]) {
      service.enableDocumentAlerts.mockRejectedValueOnce(new DocumentsDomainError(code, "boom"));
      const response = await enableEventRoute(
        request(`/papers/${DOCUMENT}/event`, { method: "POST" }),
        params(DOCUMENT),
      );
      expect(response.status, code).toBe(status);
      await expect(response.json()).resolves.toMatchObject({ error: { code } });
    }

    service.disableDocumentAlerts.mockRejectedValueOnce(
      new DocumentsDomainError("event_link_sync_failed", "remove failed"),
    );
    const failed = await disableEventRoute(
      request(`/papers/${DOCUMENT}/event`, { method: "DELETE" }),
      params(DOCUMENT),
    );
    expect(failed.status).toBe(409);
    await expect(failed.json()).resolves.toMatchObject({ error: { code: "event_link_sync_failed" } });

    expect(
      (
        await enableEventRoute(
          jsonRequest(`/papers/${DOCUMENT}/event`, "POST", { files: ["x"] }),
          params(DOCUMENT),
        )
      ).status,
    ).toBe(400);
    expect(
      (
        await enableEventRoute(
          request(`/papers/${DOCUMENT}/event`, {
            method: "POST",
            headers: { "content-type": "multipart/form-data; boundary=x" },
            body: "--x--",
          }),
          params(DOCUMENT),
        )
      ).status,
    ).toBe(400);
  });
});

describe("categories and holders routes", () => {
  it("serves the closed catalogue translated to the request locale", async () => {
    const spanish = await listCategoriesRoute(
      request("/papers/categories?locale=es", { headers: { "accept-language": "fr" } }),
    );
    expect(spanish.status).toBe(200);
    const body = (await spanish.json()) as {
      locale: string;
      groups: { key: string; label: string; color: string; icon: string }[];
      categories: {
        key: string;
        group_key: string;
        label: string;
        sort_order: number;
        is_fallback: boolean;
        color: string;
        icon: string;
      }[];
    };
    expect(body.locale).toBe("es");
    expect(body.groups).toHaveLength(10);
    expect(body.categories).toHaveLength(38);
    expect(body.categories.find((row) => row.key === "personal.dni")).toMatchObject({
      label: "DNI",
      color: "sky",
      icon: "id-card",
    });
    expect(body.categories.find((row) => row.key === "vehicle.insurance")).toMatchObject({
      label: "Seguro de vehículo",
      color: "rose",
      icon: "shield",
    });
    expect(body.categories.find((row) => row.key === "other.other")).toMatchObject({
      group_key: "other",
      is_fallback: true,
      color: "graphite",
      icon: "file",
    });
    expect(body.groups.find((row) => row.key === "vehicle")).toMatchObject({
      label: "Vehículo",
      color: "indigo",
      icon: "car",
    });
    expect(body.groups.find((row) => row.key === "pets")).toMatchObject({
      label: "Mascotas",
      color: "teal",
      icon: "heart-pulse",
    });
    expect(body.categories.find((row) => row.key === "work.payslip")).toMatchObject({
      group_key: "work",
      label: "Nómina",
      color: "emerald",
      icon: "file-badge",
    });
    expect(body.categories.find((row) => row.key === "travel.visa")).toMatchObject({
      group_key: "travel",
      label: "Visado",
      color: "indigo",
      icon: "stamp",
    });

    const french = (await (
      await listCategoriesRoute(request("/papers/categories", { headers: { "accept-language": "fr-CA,fr;q=0.9" } }))
    ).json()) as { locale: string; categories: { key: string; label: string }[] };
    expect(french.locale).toBe("fr");
    expect(french.categories.find((row) => row.key === "personal.dni")?.label).toBe("Carte d'identité");

    expect((await listCategoriesRoute(request("/papers/categories?file=x"))).status).toBe(400);
  });

  it("lists holders with document counts and cursor pagination", async () => {
    const response = await listHoldersRoute(request("/papers/holders"));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      holders: [expect.objectContaining({ id: HOLDER, display_name: "Ana", document_count: 2 })],
      next_cursor: null,
    });
    expect(holders.listHolders).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
    );

    const bad = await listHoldersRoute(request("/papers/holders?cursor=bad"));
    expect(bad.status).toBe(400);
    await expect(bad.json()).resolves.toMatchObject({ error: { code: "validation_failed" } });
  });

  it("creates, updates and deletes holders with strict validation, idempotency and status mapping", async () => {
    const body = { display_name: "Ana", user_id: USER };
    const created = await createHolderRoute(
      jsonRequest("/papers/holders", "POST", body, { "idempotency-key": "holder-1" }),
    );
    expect(created.status).toBe(201);
    await expect(created.json()).resolves.toMatchObject({ holder: { id: HOLDER } });
    const replay = await createHolderRoute(
      jsonRequest("/papers/holders", "POST", body, { "idempotency-key": "holder-1" }),
    );
    expect(replay.status).toBe(201);
    expect(holders.createHolder).toHaveBeenCalledTimes(1);

    expect(
      (await createHolderRoute(jsonRequest("/papers/holders", "POST", { display_name: "   " }))).status,
    ).toBe(400);
    expect(
      (await createHolderRoute(jsonRequest("/papers/holders", "POST", { display_name: "Ana", file: "x" }))).status,
    ).toBe(400);

    holders.createHolder.mockRejectedValueOnce(
      new DocumentsDomainError("conflict", "duplicate holder name"),
    );
    const duplicate = await createHolderRoute(jsonRequest("/papers/holders", "POST", body));
    expect(duplicate.status).toBe(409);
    await expect(duplicate.json()).resolves.toMatchObject({ error: { code: "conflict" } });

    const patched = await updateHolderRoute(
      jsonRequest(`/papers/holders/${HOLDER}`, "PATCH", { display_name: "Ana María", archived: true }),
      params(HOLDER),
    );
    expect(patched.status).toBe(200);
    expect(holders.updateHolder).toHaveBeenCalledWith(
      expect.objectContaining({ db: expect.anything() }),
      USER,
      HOLDER,
      { display_name: "Ana María", archived: true },
    );
    expect(
      (await updateHolderRoute(jsonRequest(`/papers/holders/${HOLDER}`, "PATCH", {}), params(HOLDER))).status,
    ).toBe(400);
    expect(
      (await updateHolderRoute(jsonRequest("/papers/holders/not-a-uuid", "PATCH", { archived: true }), params("not-a-uuid"))).status,
    ).toBe(404);

    const deleted = await deleteHolderRoute(
      request(`/papers/holders/${HOLDER}`, { method: "DELETE" }),
      params(HOLDER),
    );
    expect(deleted.status).toBe(204);
    holders.deleteHolder.mockRejectedValueOnce(
      new DocumentsDomainError("holder_has_documents", "holder has documents"),
    );
    const refused = await deleteHolderRoute(
      request(`/papers/holders/${HOLDER}`, { method: "DELETE" }),
      params(HOLDER),
    );
    expect(refused.status).toBe(409);
    await expect(refused.json()).resolves.toMatchObject({ error: { code: "holder_has_documents" } });
  });
});
