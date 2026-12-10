import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  loadPanelIdentity: vi.fn(),
  hasPanelRole: vi.fn(),
  loadModuleDetail: vi.fn(),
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
vi.mock("@/lib/panel-guard", () => ({
  loadPanelIdentity: mocks.loadPanelIdentity,
  hasPanelRole: mocks.hasPanelRole,
}));
vi.mock("@/lib/panel-modules", () => ({ loadModuleDetail: mocks.loadModuleDetail }));
vi.mock("@/lib/owe-no", () => ({ oweDeps: mocks.oweDeps }));
vi.mock("@027apps/owe-no/domain/importer.js", () => ({
  previewImport: mocks.previewImport,
  commitImport: mocks.commitImport,
}));
vi.mock("@/lib/app/write-guard", () => ({ appWriteBlock: mocks.appWriteBlock }));
vi.mock("@/lib/same-origin", () => ({ isSameOriginMutation: mocks.isSameOriginMutation }));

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
  return new NextRequest(`http://localhost/api/panel/owe-no/${id}/import`, {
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
  mocks.hasPanelRole.mockReturnValue(true);
  mocks.loadModuleDetail.mockResolvedValue({ ok: true, module: { state: "active" } });
  mocks.appWriteBlock.mockResolvedValue(null);
  mocks.isSameOriginMutation.mockReturnValue(true);
  mocks.oweDeps.mockResolvedValue({ owe: OWE });
});

describe("POST /api/panel/owe-no/[id]/import", () => {
  it("rejects a cookie-authenticated upload from another origin", async () => {
    mocks.isSameOriginMutation.mockReturnValue(false);

    const { status } = await answer(
      await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(status).toBe(403);
    expect(mocks.loadPanelIdentity).not.toHaveBeenCalled();
  });

  it("answers 401 without a session and 403 without the admin role", async () => {
    mocks.loadPanelIdentity.mockResolvedValueOnce({ kind: "anonymous" });
    const anonymous = await answer(
      await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );
    expect(anonymous.status).toBe(401);

    mocks.hasPanelRole.mockReturnValue(false);
    const denied = await answer(
      await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );
    expect(denied.status).toBe(403);
    expect(mocks.previewImport).not.toHaveBeenCalled();
  });

  it("answers 404 while the module is not active", async () => {
    mocks.loadModuleDetail.mockResolvedValue({ ok: true, module: { state: "disabled" } });

    const { status } = await answer(
      await POST(previewRequest() as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(status).toBe(404);
    expect(mocks.previewImport).not.toHaveBeenCalled();
  });

  it("accepts a CSV between 1 MB and 2 MB end to end", async () => {
    // The server action it replaced capped the body at 1 MB; the route takes
    // the 2 MB the screen promises. A file in between must reach the domain.
    const csv = "a".repeat(1536 * 1024);
    mocks.previewImport.mockResolvedValue(PREVIEW);

    const { status, body } = await answer(
      await POST(previewRequest(csv) as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(status).toBe(200);
    expect(body).toEqual({ ok: true, preview: PREVIEW });
    expect(mocks.previewImport).toHaveBeenCalledWith(OWE, USER.id, GROUP, csv);
  });

  it("refuses a CSV over 2 MB with the code the wizard explains", async () => {
    const huge = "a".repeat(2 * 1024 * 1024 + 1);

    const { status, body } = await answer(
      await POST(previewRequest(huge) as NextRequest, { params: Promise.resolve({ id: GROUP }) }),
    );

    expect(status).toBe(413);
    expect(body).toEqual({ ok: false, code: "file_too_large" });
    expect(mocks.previewImport).not.toHaveBeenCalled();
  });

  it("commits with the reset flag and the same idempotency key", async () => {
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
            Marta: { display_name: "Marta" },
            Ana: { member_id: "11111111-1111-4111-8111-111111111111", display_name: "Ana" },
          },
          idempotencyKey: "key-1",
          reset: true,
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
      newMembers: [{ name: "Marta" }],
      reset: true,
      idempotencyKey: "key-1",
    });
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
});
