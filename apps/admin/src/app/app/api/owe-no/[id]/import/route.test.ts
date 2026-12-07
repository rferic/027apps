import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadPanelIdentity: vi.fn(),
  oweDeps: vi.fn(),
  previewImport: vi.fn(),
  commitImport: vi.fn(),
  appWriteBlock: vi.fn(),
  isSameOriginMutation: vi.fn(),
}));

vi.mock("next/server", async (importOriginal) => {
  const actual = await importOriginal<typeof import("next/server")>();
  return { ...actual, connection: async () => undefined };
});
vi.mock("@/lib/panel-guard", () => ({ loadPanelIdentity: mocks.loadPanelIdentity }));
vi.mock("@/lib/owe-no", () => ({ oweDeps: mocks.oweDeps }));
vi.mock("@027apps/owe-no/domain/importer.js", () => ({
  previewImport: mocks.previewImport,
  commitImport: mocks.commitImport,
}));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/same-origin", () => ({ isSameOriginMutation: mocks.isSameOriginMutation }));

import { OweDomainError } from "@027apps/owe-no/domain/errors.js";

import { POST } from "./route";

const USER = { id: "u-1" };
const GROUP = "11111111-1111-4111-8111-111111111111";
const OWE = { marker: "owe-deps" };
const CSV = "date,description,Ana,Marta\n2026-01-01,Ticket,10.00,-10.00\n";

const PREVIEW = {
  movements: 1,
  payments: 0,
  derived: 0,
  skipped: 0,
  errors: [],
  currencies: ["EUR"],
  unresolved: ["Marta"],
  duplicates: 0,
  sample: [],
};

function request(body: unknown, id = GROUP): Request {
  return new NextRequest(`http://localhost/app/api/owe-no/${id}/import`, {
    method: "POST",
    headers: { "content-type": "application/json", origin: "http://localhost" },
    body: JSON.stringify(body),
  });
}

function previewRequest(csv = CSV, id = GROUP): Request {
  return request({ mode: "preview", csv }, id);
}

async function answer(response: Response) {
  return { status: response.status, body: await response.json() };
}

beforeEach(() => {
  for (const mock of Object.values(mocks)) mock.mockReset();
  mocks.loadPanelIdentity.mockResolvedValue({ kind: "user", user: USER });
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.isSameOriginMutation.mockReturnValue(true);
  mocks.oweDeps.mockResolvedValue({ owe: OWE });
});

describe("POST /app/api/owe-no/[id]/import", () => {
  it("rejects a cookie-authenticated upload from another origin", async () => {
    mocks.isSameOriginMutation.mockReturnValue(false);

    const { status } = await answer(await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }));

    expect(status).toBe(403);
    expect(mocks.loadPanelIdentity).not.toHaveBeenCalled();
  });

  it("answers 401 without a session", async () => {
    mocks.loadPanelIdentity.mockResolvedValue({ kind: "anonymous" });

    const { status } = await answer(await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }));

    expect(status).toBe(401);
  });

  it("answers 404 for a malformed group id without touching the domain", async () => {
    const { status } = await answer(
      await POST(previewRequest(CSV, "not-a-uuid") as NextRequest, {
        params: Promise.resolve({ id: "not-a-uuid" }),
      }),
    );

    expect(status).toBe(404);
    expect(mocks.previewImport).not.toHaveBeenCalled();
  });

  it("blocks the upload while the instance is in maintenance", async () => {
    mocks.appWriteBlock.mockResolvedValue("maintenance");

    const { status, body } = await answer(
      await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(status).toBe(503);
    expect(body).toEqual({ ok: false, code: "maintenance" });
    expect(mocks.previewImport).not.toHaveBeenCalled();
  });

  it("blocks the upload once the write budget is spent", async () => {
    mocks.appWriteBlock.mockResolvedValue("rate_limited");

    const { status, body } = await answer(
      await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(status).toBe(429);
    expect(body).toEqual({ ok: false, code: "rate_limited" });
  });

  it("dry-runs through the shared importer and never writes", async () => {
    mocks.previewImport.mockResolvedValue(PREVIEW);

    const { status, body } = await answer(
      await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, preview: PREVIEW });
    expect(mocks.previewImport).toHaveBeenCalledWith(OWE, USER.id, GROUP, CSV);
    expect(mocks.commitImport).not.toHaveBeenCalled();
  });

  it("rejects an empty file before the domain", async () => {
    const { body } = await answer(
      await POST(previewRequest("  \n ") as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(body).toEqual({ ok: false, code: "empty_file" });
    expect(mocks.previewImport).not.toHaveBeenCalled();
  });

  it("refuses a CSV over 2 MB before the domain", async () => {
    const huge = "a".repeat(2 * 1024 * 1024 + 1);

    const { status, body } = await answer(
      await POST(previewRequest(huge) as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(status).toBe(413);
    expect(body).toEqual({ ok: false, code: "file_too_large" });
    expect(mocks.previewImport).not.toHaveBeenCalled();
  });

  it("turns a domain failure into the code the screen knows", async () => {
    mocks.previewImport.mockRejectedValue(
      new OweDomainError("validation_failed", "the file mixes currencies", {
        code: "multi_currency",
      }),
    );

    const { body } = await answer(
      await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(body).toEqual({ ok: false, code: "validation_failed" });
  });

  it("commits with the same idempotency key and returns the counters", async () => {
    mocks.commitImport.mockResolvedValue({
      created: 3,
      skipped_duplicates: 1,
      errors: 0,
      categories: 2,
    });

    const { body } = await answer(
      await POST(
        request({
          mode: "commit",
          csv: CSV,
          choices: {
            Ana: {
              member_id: "11111111-1111-4111-8111-111111111111",
              display_name: "Ana Ruiz",
            },
            Marta: { user_id: "22222222-2222-4222-8222-222222222222", display_name: "Marta" },
            Luis: { display_name: "Luis" },
          },
          idempotencyKey: "key-1",
        }) as NextRequest,
        { params: Promise.resolve({ id: GROUP }) },
      ),
    );

    expect(body).toEqual({
      ok: true,
      result: { created: 3, skipped_duplicates: 1, errors: 0, categories: 2 },
    });
    expect(mocks.commitImport).toHaveBeenCalledWith(OWE, USER.id, GROUP, CSV, {
      mapping: { Ana: "11111111-1111-4111-8111-111111111111" },
      newMembers: [
        { name: "Marta", userId: "22222222-2222-4222-8222-222222222222" },
        { name: "Luis" },
      ],
      idempotencyKey: "key-1",
    });
  });

  it("refuses a malformed body without writing", async () => {
    const { status } = await answer(
      await POST(request({ mode: "commit", csv: CSV }) as NextRequest, {
        params: Promise.resolve({ id: GROUP }),
      }),
    );

    expect(status).toBe(400);
    expect(mocks.commitImport).not.toHaveBeenCalled();
  });
});
