import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Caller } from "@027apps/core/api/types.js";
import { DomainError } from "@027apps/core/errors.js";
import { POST as extractStatementRoute } from "./extract/route";
import { GET as listImportsRoute, POST as confirmImportRoute } from "./imports/route";
import { GET as getImportRoute } from "./imports/[id]/route";
import { GET as catalogueRoute } from "./catalogue/route";
import { GET as categoriesRoute } from "./categories/route";
import { GET as listConceptsRoute } from "./concepts/route";
import { PATCH as updateConceptRoute } from "./concepts/[id]/route";

/**
 * Finances REST surface at the door: every read needs `finances:read`, every
 * write and extraction needs `finances:read_write` (extraction spends AI),
 * validation failures stay inside the ADR 0007 envelope, POST /imports
 * requires `Idempotency-Key`, and the catalogue resolves labels in the request
 * locale.
 */

const ACCOUNT = "11111111-1111-4111-8111-111111111111";
const BANK = "22222222-2222-4222-8222-222222222222";
const IMPORT_ID = "44444444-4444-4444-8444-444444444444";
const ROW_ID = "55555555-5555-4555-8555-555555555555";

const session: Caller = {
  kind: "session",
  userId: "33333333-3333-4333-8333-333333333333",
  role: "user",
};

const infra = vi.hoisted(() => ({
  caller: {} as unknown,
  scopes: null as string[] | null,
}));

const extraction = vi.hoisted(() => ({ extractStatement: vi.fn() }));
const confirmation = vi.hoisted(() => ({ confirmImport: vi.fn() }));
const imports = vi.hoisted(() => ({ listImports: vi.fn(), getImport: vi.fn() }));
const concepts = vi.hoisted(() => ({
  listConceptPatterns: vi.fn(),
  setConceptPatternVariable: vi.fn(),
}));

vi.mock("@/lib/api/door", () => ({
  getInfra: async () => ({
    auth: async () => infra.caller,
    deps: {
      moduleScopes: async () => infra.scopes,
      rateLimitStorage: { increment: async () => ({ count: 1 }) },
      logger: () => undefined,
    },
    settingsDeps: { db: { query: async () => ({ rows: [] }) }, encryption: null },
  }),
  runInTransaction: vi.fn(),
}));

vi.mock("@027apps/finances/extraction.js", () => extraction);

vi.mock("@027apps/finances/confirm.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@027apps/finances/confirm.js")>();
  return { ...actual, confirmImport: confirmation.confirmImport };
});

vi.mock("@027apps/finances/imports.js", () => imports);

vi.mock("@027apps/finances/concepts.js", () => concepts);

const validRow = {
  row_id: ROW_ID,
  occurred_on: "2026-11-03",
  amount_minor: -4250,
  concept: "COMPRA TARJETA MERCADONA",
  category_key: "food.groceries",
  nature: "one_off" as const,
  recurring: "no" as const,
  cost_type: "variable" as const,
  beneficiary: "household" as const,
  reimbursable: "no" as const,
  learn_rule: true,
};

const review = {
  format: "csv",
  account_id: ACCOUNT,
  bank_account_id: BANK,
  period_start: "2026-11-03",
  period_end: "2026-11-17",
  currency: "EUR",
  rows: [],
  row_count: 0,
  checksum: {
    status: "ok",
    ok: true,
    ack_required: false,
    opening_balance_minor: 250000,
    closing_balance_minor: 383750,
    declared: {
      opening_balance_minor: 250000,
      closing_balance_minor: 383750,
      total_in_minor: 150000,
      total_out_minor: -16250,
      period_start: "2026-11-03",
      period_end: "2026-11-17",
    },
    calculated: { sum_minor: 133750, in_minor: 150000, out_minor: -16250 },
    checks: [],
    continuity: { checked: 0, mismatches: 0, ok: null },
    differences: {},
  },
  checksum_ok: true,
  checksum_ack_required: false,
  profile: null,
  profile_detected: true,
  warnings: [],
  dropped_rows: 0,
  already_imported_count: 0,
  already_imported_all: false,
  review_token: "v1.payload.signature",
  token_expires_at: "2026-11-08T12:00:00.000Z",
};

const imported = {
  id: IMPORT_ID,
  account_id: ACCOUNT,
  bank_account_id: BANK,
  period_start: "2026-11-03",
  period_end: "2026-11-17",
  currency: "EUR",
  movements_created: 1,
  movements_skipped: 0,
  movements_count: 1,
  ai_connector_id: null,
  ai_model: null,
  ai_prompt_version: null,
  checksum_ok: true,
  checksum_ack_reason: null,
  created_by: session.userId,
  created_at: "2026-12-01T10:00:00.000Z",
};

function jsonRequest(path: string, method = "GET", body?: unknown): Request {
  return new Request(`http://localhost/api/v1/finances${path}`, {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

function extractRequest(
  fields: { accountId?: string; bankAccountId?: string; file?: File | null },
  headers: Record<string, string> = {},
): Request {
  const form = new FormData();
  if (fields.accountId !== undefined) form.set("account_id", fields.accountId);
  if (fields.bankAccountId !== undefined) form.set("bank_account_id", fields.bankAccountId);
  if (fields.file !== undefined && fields.file !== null) form.set("file", fields.file);
  return new Request("http://localhost/api/v1/finances/extract", {
    method: "POST",
    body: form,
    headers,
  });
}

function rawMultipart(options: {
  files?: Uint8Array[];
  fields?: Array<[string, string]>;
  headers?: Record<string, string>;
} = {}): Request {
  const boundary = "----auditboundary";
  const parts: Buffer[] = [];
  const fields = options.fields ?? [
    ["account_id", ACCOUNT],
    ["bank_account_id", BANK],
  ];
  for (const [name, value] of fields) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`,
      ),
    );
  }
  for (const file of options.files ?? []) {
    parts.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="statement.csv"\r\nContent-Type: text/csv\r\n\r\n`,
      ),
    );
    parts.push(Buffer.from(file));
    parts.push(Buffer.from("\r\n"));
  }
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  return new Request("http://localhost/api/v1/finances/extract", {
    method: "POST",
    headers: {
      "content-type": `multipart/form-data; boundary=${boundary}`,
      ...(options.headers ?? {}),
    },
    body: Buffer.concat(parts),
  });
}

function params<T extends Record<string, string>>(value: T): { params: Promise<T> } {
  return { params: Promise.resolve(value) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("SETTINGS_ENCRYPTION_KEY", Buffer.alloc(32, 7).toString("base64"));
  infra.caller = session;
  infra.scopes = ["finances:read", "finances:read_write"];
  extraction.extractStatement.mockResolvedValue(review);
  confirmation.confirmImport.mockResolvedValue({
    import_id: IMPORT_ID,
    created: 1,
    skipped: [],
  });
  imports.listImports.mockResolvedValue([imported]);
  imports.getImport.mockResolvedValue(imported);
  concepts.listConceptPatterns.mockResolvedValue([
    {
      id: "66666666-6666-4666-8666-111111111111",
      pattern: "bizum",
      match: "prefix",
      category_variable: true,
      reason: "Generic bank pattern: the category is variable by default.",
      source: "seed",
      updated_by: null,
      created_at: "2026-12-14T09:00:00.000Z",
      updated_at: "2026-12-14T09:00:00.000Z",
    },
  ]);
  concepts.setConceptPatternVariable.mockResolvedValue({
    id: "66666666-6666-4666-8666-111111111111",
    pattern: "bizum",
    match: "prefix",
    category_variable: false,
    reason: "Unmarked as a variable category in the panel",
    source: "panel",
    updated_by: session.userId,
    created_at: "2026-12-14T09:00:00.000Z",
    updated_at: "2026-12-14T10:00:00.000Z",
  });
});

describe("POST /finances/extract", () => {
  it("requires finances:read_write and rejects read-only callers without calling the use case", async () => {
    const file = new File(["x"], "extracto.csv", { type: "text/csv" });
    infra.caller = { kind: "anon" };
    expect(
      (
        await extractStatementRoute(
          extractRequest({ accountId: ACCOUNT, bankAccountId: BANK, file }),
        )
      ).status,
    ).toBe(401);
    infra.caller = session;
    infra.scopes = ["finances:read"];
    const response = await extractStatementRoute(
      extractRequest({ accountId: ACCOUNT, bankAccountId: BANK, file }),
    );
    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "insufficient_scope" },
    });
    expect(extraction.extractStatement).not.toHaveBeenCalled();
  });

  it("skips AI when the legacy extract route is asked for the deterministic fallback", async () => {
    const file = new File(["csv-bytes"], "extracto.csv", { type: "text/csv" });
    const response = await extractStatementRoute(
      new Request("http://localhost/api/v1/finances/extract?deterministic=1", {
        method: "POST",
        body: (() => {
          const form = new FormData();
          form.set("account_id", ACCOUNT);
          form.set("bank_account_id", BANK);
          form.set("file", file);
          return form;
        })(),
      }),
    );
    expect(response.status).toBe(200);
    const [, input] = extraction.extractStatement.mock.calls.at(-1)!;
    expect(input).toMatchObject({ deterministicOnly: true });
  });

  it("extracts the multipart statement and returns the review plus token", async () => {
    const file = new File(["csv-bytes"], "extracto.csv", { type: "text/csv" });
    const response = await extractStatementRoute(
      extractRequest(
        { accountId: ACCOUNT, bankAccountId: BANK, file },
        { "accept-language": "es-ES,es;q=0.9" },
      ),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    await expect(response.json()).resolves.toEqual(review);
    const [deps, input] = extraction.extractStatement.mock.calls[0]!;
    expect(deps).toMatchObject({
      settingsEncryptionKey: process.env.SETTINGS_ENCRYPTION_KEY,
      ocrEnabled: true,
      locale: "es",
    });
    expect(input).toMatchObject({
      accountId: ACCOUNT,
      bankAccountId: BANK,
      userId: session.userId,
      maxFileBytes: 4 * 1024 * 1024,
      maxPages: 60,
      file: { name: "extracto.csv", mime: "text/csv" },
    });
    expect(Buffer.from(input.file.bytes).toString("utf8")).toBe("csv-bytes");
  });

  it("returns the structured all-already-imported notice with empty rows and HTTP 200", async () => {
    const allExisting = {
      ...review,
      rows: [],
      row_count: 0,
      already_imported_count: 3,
      already_imported_all: true,
    };
    extraction.extractStatement.mockResolvedValue(allExisting);
    const file = new File(["csv-bytes"], "extracto.csv", { type: "text/csv" });
    const response = await extractStatementRoute(
      extractRequest({ accountId: ACCOUNT, bankAccountId: BANK, file }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual(allExisting);
  });

  it("answers a validation envelope when the file or ids are missing", async () => {
    const response = await extractStatementRoute(
      extractRequest({ accountId: ACCOUNT, bankAccountId: BANK, file: null }),
    );
    expect(response.status).toBe(400);
    const body = (await response.json()) as {
      error: { code: string; details: { fieldErrors: Record<string, string[]> } };
    };
    expect(body.error.code).toBe("validation_failed");
    expect(body.error.details.fieldErrors.file).toEqual(["Required"]);
    expect(extraction.extractStatement).not.toHaveBeenCalled();
  });

  it("rejects an oversized body with no content-length before calling the use case", async () => {
    const maxFileBytes = 4 * 1024 * 1024;
    const body = new Uint8Array(maxFileBytes + 64 * 1024 + 1).fill(0x41);
    const response = await extractStatementRoute(
      new Request("http://localhost/api/v1/finances/extract", {
        method: "POST",
        headers: { "content-type": "multipart/form-data; boundary=x" },
        body,
      }),
    );
    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "payload_too_large", details: { reason: "file_too_large" } },
    });
    expect(extraction.extractStatement).not.toHaveBeenCalled();
  });

  it("rejects an oversized body with an invalid content-length before calling the use case", async () => {
    const maxFileBytes = 4 * 1024 * 1024;
    const body = new Uint8Array(maxFileBytes + 64 * 1024 + 1).fill(0x41);
    const response = await extractStatementRoute(
      new Request("http://localhost/api/v1/finances/extract", {
        method: "POST",
        headers: {
          "content-type": "multipart/form-data; boundary=x",
          "content-length": "not-a-number",
        },
        body,
      }),
    );
    expect(response.status).toBe(413);
    expect(extraction.extractStatement).not.toHaveBeenCalled();
  });

  it("rejects an oversized declared content-length before reading the body", async () => {
    const response = await extractStatementRoute(
      rawMultipart({
        files: [new Uint8Array(10)],
        headers: { "content-length": String(4 * 1024 * 1024 + 64 * 1024 + 1) },
      }),
    );
    expect(response.status).toBe(413);
    expect(extraction.extractStatement).not.toHaveBeenCalled();
  });

  it("accepts a file at the 4 MB boundary and sets no-store", async () => {
    const maxFileBytes = 4 * 1024 * 1024;
    const bytes = new Uint8Array(maxFileBytes).fill(0x41);
    const response = await extractStatementRoute(rawMultipart({ files: [bytes] }));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    const input = extraction.extractStatement.mock.calls[0]?.[1] as {
      file?: { bytes?: Uint8Array };
    };
    expect(input.file?.bytes?.length).toBe(maxFileBytes);
  });

  it("rejects a file just over max_file_mb even when the body fits the cap", async () => {
    const response = await extractStatementRoute(
      rawMultipart({ files: [new Uint8Array(4 * 1024 * 1024 + 1)] }),
    );
    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "payload_too_large", details: { reason: "file_too_large" } },
    });
    expect(extraction.extractStatement).not.toHaveBeenCalled();
  });

  it("rejects oversized non-file fields and multiple file fields", async () => {
    const tooLongField = await extractStatementRoute(
      rawMultipart({
        files: [new Uint8Array(10)],
        fields: [
          ["account_id", ACCOUNT],
          ["bank_account_id", BANK],
          ["extra", "x".repeat(1025)],
        ],
      }),
    );
    expect(tooLongField.status).toBe(400);
    await expect(tooLongField.json()).resolves.toMatchObject({
      error: { code: "validation_failed", details: { fieldErrors: { extra: ["Too long"] } } },
    });

    const multiple = await extractStatementRoute(
      rawMultipart({ files: [new Uint8Array(10), new Uint8Array(10)] }),
    );
    expect(multiple.status).toBe(400);
    await expect(multiple.json()).resolves.toMatchObject({
      error: {
        code: "validation_failed",
        details: { fieldErrors: { file: ["Only one file is allowed"] } },
      },
    });
    expect(extraction.extractStatement).not.toHaveBeenCalled();
  });

  it("maps an unsupported format to the validation envelope", async () => {
    extraction.extractStatement.mockRejectedValue(
      new DomainError("validation_failed", "Unsupported", { reason: "unsupported_format" }),
    );
    const response = await extractStatementRoute(
      extractRequest({
        accountId: ACCOUNT,
        bankAccountId: BANK,
        file: new File(["legacy"], "extracto.xls", { type: "application/vnd.ms-excel" }),
      }),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "validation_failed", details: { reason: "unsupported_format" } },
    });
  });
});

describe("POST /finances/imports", () => {
  const body = { review_token: "v1.payload.signature", rows: [validRow] };

  it("requires finances:read_write", async () => {
    infra.scopes = ["finances:read"];
    const response = await confirmImportRoute(
      new Request("http://localhost/api/v1/finances/imports", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "key-12345" },
        body: JSON.stringify(body),
      }),
    );
    expect(response.status).toBe(403);
    expect(confirmation.confirmImport).not.toHaveBeenCalled();
  });

  it("requires the Idempotency-Key header before calling confirmImport", async () => {
    const response = await confirmImportRoute(jsonRequest("/imports", "POST", body));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "validation_failed" },
    });
    expect(confirmation.confirmImport).not.toHaveBeenCalled();
  });

  it("returns the validation envelope for a malformed body", async () => {
    const response = await confirmImportRoute(
      new Request("http://localhost/api/v1/finances/imports", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "key-12345" },
        body: JSON.stringify({ rows: [] }),
      }),
    );
    expect(response.status).toBe(400);
    const envelope = (await response.json()) as {
      error: { code: string; details: { fieldErrors: Record<string, string[]> } };
    };
    expect(envelope.error.code).toBe("validation_failed");
    expect(envelope.error.details.fieldErrors.review_token).toBeDefined();
    expect(envelope.error.details.fieldErrors.rows).toBeDefined();
    expect(confirmation.confirmImport).not.toHaveBeenCalled();
  });

  it("confirms with the header key and returns created, skipped and the import id", async () => {
    confirmation.confirmImport.mockResolvedValue({
      import_id: IMPORT_ID,
      created: 0,
      skipped: [{ row_id: ROW_ID, reason: "already_imported" }],
    });
    const response = await confirmImportRoute(
      new Request("http://localhost/api/v1/finances/imports", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": " key-12345 " },
        body: JSON.stringify(body),
      }),
    );
    expect(response.status).toBe(201);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    await expect(response.json()).resolves.toEqual({
      import_id: IMPORT_ID,
      created: 0,
      skipped: [{ row_id: ROW_ID, reason: "already_imported" }],
    });
    expect(confirmation.confirmImport).toHaveBeenCalledWith(
      expect.objectContaining({ settingsEncryptionKey: process.env.SETTINGS_ENCRYPTION_KEY }),
      session.userId,
      expect.objectContaining({
        review_token: "v1.payload.signature",
        rows: [validRow],
        idempotency_key: "key-12345",
      }),
    );
  });

  it("maps an expired review token to conflict/review_expired", async () => {
    confirmation.confirmImport.mockRejectedValue(
      new DomainError("conflict", "The review token is not valid", { reason: "review_expired" }),
    );
    const response = await confirmImportRoute(
      new Request("http://localhost/api/v1/finances/imports", {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": "key-12345" },
        body: JSON.stringify(body),
      }),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({
      error: { code: "conflict", details: { reason: "review_expired" } },
    });
  });
});

describe("GET /finances/imports and /finances/imports/{id}", () => {
  it("requires finances:read", async () => {
    infra.scopes = null;
    expect((await listImportsRoute(jsonRequest("/imports"))).status).toBe(403);
    expect(
      (await getImportRoute(jsonRequest(`/imports/${IMPORT_ID}`), params({ id: IMPORT_ID }))).status,
    ).toBe(403);
    expect(imports.listImports).not.toHaveBeenCalled();
    expect(imports.getImport).not.toHaveBeenCalled();
  });

  it("lists imports with the optional account filter and validates the query envelope", async () => {
    const response = await listImportsRoute(jsonRequest(`/imports?account_id=${ACCOUNT}`));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    await expect(response.json()).resolves.toEqual({ imports: [imported] });
    expect(imports.listImports).toHaveBeenCalledWith(expect.anything(), session.userId, {
      accountId: ACCOUNT,
    });

    const invalid = await listImportsRoute(jsonRequest("/imports?account_id=not-a-uuid"));
    expect(invalid.status).toBe(400);
    await expect(invalid.json()).resolves.toMatchObject({
      error: { code: "validation_failed" },
    });
  });

  it("returns one import with its counts and maps not_found", async () => {
    const response = await getImportRoute(
      jsonRequest(`/imports/${IMPORT_ID}`),
      params({ id: IMPORT_ID }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("pragma")).toBe("no-cache");
    await expect(response.json()).resolves.toEqual({ import: imported });

    imports.getImport.mockRejectedValue(new DomainError("not_found"));
    const missing = await getImportRoute(
      jsonRequest(`/imports/${IMPORT_ID}`),
      params({ id: IMPORT_ID }),
    );
    expect(missing.status).toBe(404);
    await expect(missing.json()).resolves.toMatchObject({ error: { code: "not_found" } });
  });
});

describe("GET /finances/catalogue", () => {
  it("requires finances:read", async () => {
    infra.scopes = null;
    const response = await catalogueRoute(jsonRequest("/catalogue"));
    expect(response.status).toBe(403);
    expect((await categoriesRoute(jsonRequest("/categories"))).status).toBe(403);
  });

  it("returns 14 groups, 69 leaves and the attribute domains in the request locale", async () => {
    const response = await catalogueRoute(
      new Request("http://localhost/api/v1/finances/catalogue", {
        headers: { "accept-language": "es-ES,es;q=0.9" },
      }),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as {
      locale: string;
      groups: { key: string; label: string; color_slot: string; icon: string; sort_order: number }[];
      leaves: { key: string; label: string; group_key: string; icon: string }[];
      categories: { key: string; label: string }[];
      attribute_domains: Record<string, string[]>;
    };
    expect(body.locale).toBe("es");
    expect(body.groups).toHaveLength(14);
    expect(body.leaves).toHaveLength(69);
    expect(body.categories).toEqual(body.leaves);
    expect(body.groups[0]).toEqual({
      key: "home",
      label: "Hogar",
      sort_order: 1,
      color_slot: "teal",
      icon: "house",
    });
    expect(body.groups.find((group) => group.key === "banca")).toEqual({
      key: "banca",
      label: "Ahorro e inversión",
      sort_order: 10,
      color_slot: "sky",
      icon: "piggy-bank",
    });
    expect(new Set(body.groups.map((group) => group.color_slot)).size).toBe(14);
    expect(
      body.groups.every((group) =>
        [
          "teal",
          "cyan",
          "amber",
          "orange",
          "rose",
          "emerald",
          "violet",
          "fuchsia",
          "blue",
          "sky",
          "slate",
          "red",
          "indigo",
          "lime",
        ].includes(group.color_slot),
      ),
    ).toBe(true);
    expect(body.leaves.find((leaf) => leaf.key === "food.groceries")).toMatchObject({
      label: "Supermercado",
      group_key: "food",
      icon: "shopping-cart",
    });
    expect(body.leaves.filter((leaf) => leaf.group_key === "banca").map((leaf) => leaf.label)).toEqual([
      "Ahorro",
      "Huchas",
      "Inversión",
      "Pensiones",
    ]);
    expect(body.leaves.find((leaf) => leaf.key === "finance.fees")?.group_key).toBe("finance");
    expect(body.leaves.find((leaf) => leaf.key === "internal.transfer")).toMatchObject({
      label: "Traspaso entre cuentas propias",
      group_key: "internal",
    });
    expect(body.leaves.find((leaf) => leaf.key === "otros.transferencias")).toMatchObject({
      label: "Transferencias",
      group_key: "otros",
    });
    expect(body.leaves.filter((leaf) => leaf.group_key === "shopping").map((leaf) => leaf.key)).toEqual([
      "shopping.clothing",
      "shopping.electronics",
      "shopping.personal_care",
      "shopping.home",
      "shopping.sports",
      "shopping.toys",
      "shopping.books",
      "shopping.gifts",
      "shopping.jewelry",
      "shopping.pets",
      "shopping.general",
    ]);
    expect(body.attribute_domains).toEqual({
      nature: ["one_off", "subscription", "refund", "fee", "transfer"],
      recurring: ["yes", "no"],
      cost_type: ["fixed", "variable"],
      beneficiary: ["me", "partner", "children", "household", "others"],
      reimbursable: ["yes", "no", "pending"],
    });
  });

  it("serves the /categories alias and honours the locale query parameter", async () => {
    const response = await categoriesRoute(
      new Request("http://localhost/api/v1/finances/categories?locale=fr"),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      locale: "fr",
      groups: expect.arrayContaining([
        expect.objectContaining({
          key: "home",
          label: "Logement",
          color_slot: "teal",
          icon: "house",
        }),
      ]),
      leaves: expect.arrayContaining([
        expect.objectContaining({ key: "home.rent", icon: "key" }),
      ]),
    });
  });
});

describe("GET/PATCH /finances/concepts", () => {
  const conceptId = "66666666-6666-4666-8666-111111111111";

  it("lists the concept dictionary with finances:read and accepts the variable filter", async () => {
    infra.scopes = null;
    expect((await listConceptsRoute(jsonRequest("/concepts"))).status).toBe(403);
    infra.scopes = ["finances:read"];
    const response = await listConceptsRoute(
      jsonRequest("/concepts?category_variable=true"),
    );
    expect(response.status).toBe(200);
    const body = (await response.json()) as { concepts: { pattern: string; category_variable: boolean }[] };
    expect(body.concepts).toEqual([
      expect.objectContaining({ pattern: "bizum", category_variable: true }),
    ]);
    expect(concepts.listConceptPatterns).toHaveBeenCalledWith(expect.anything(), {
      categoryVariable: true,
    });
    const invalid = await listConceptsRoute(jsonRequest("/concepts?category_variable=maybe"));
    expect(invalid.status).toBe(400);
    expect(concepts.listConceptPatterns).toHaveBeenCalledTimes(1);
  });

  it("toggles the flag with finances:read_write, validates the body and records the actor", async () => {
    infra.scopes = ["finances:read"];
    expect(
      (
        await updateConceptRoute(
          jsonRequest(`/concepts/${conceptId}`, "PATCH", { category_variable: false }),
          params({ id: conceptId }),
        )
      ).status,
    ).toBe(403);
    infra.scopes = ["finances:read", "finances:read_write"];
    const malformed = await updateConceptRoute(
      jsonRequest(`/concepts/${conceptId}`, "PATCH", { category_variable: "no" }),
      params({ id: conceptId }),
    );
    expect(malformed.status).toBe(400);

    const response = await updateConceptRoute(
      jsonRequest(`/concepts/${conceptId}`, "PATCH", { category_variable: false }),
      params({ id: conceptId }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      concept: { id: conceptId, category_variable: false },
    });
    expect(concepts.setConceptPatternVariable).toHaveBeenCalledWith(
      expect.anything(),
      session.userId,
      conceptId,
      { category_variable: false },
    );
  });
});
