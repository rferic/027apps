import { afterEach, describe, expect, it, vi } from "vitest";
import { panelImportPath, requestImportCommit, requestImportPreview } from "./owe-no-import-client";

/**
 * The panel wizard uploads through a route handler, never a server action
 * (backlog entry 1): a server action caps the body at 1 MB and the screen
 * promises 2 MB. These tests pin the transport and how a refusal becomes a code
 * the wizard can explain.
 */
const GROUP = "11111111-1111-4111-8111-111111111111";
const PREVIEW = {
  movements: 1,
  payments: 0,
  derived: 0,
  skipped: 0,
  errors: [],
  currencies: ["EUR"],
  unresolved: [],
  duplicates: 0,
  sample: [],
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("panel import upload", () => {
  it("posts the preview to its own route, not a server action", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, preview: PREVIEW }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await requestImportPreview(GROUP, "date,description\n");

    expect(panelImportPath(GROUP)).toBe(`/api/panel/owe-no/${GROUP}/import`);
    expect(fetchMock).toHaveBeenCalledWith(
      `/api/panel/owe-no/${GROUP}/import`,
      expect.objectContaining({
        method: "POST",
        credentials: "same-origin",
        body: JSON.stringify({ mode: "preview", csv: "date,description\n" }),
      }),
    );
    expect(result).toEqual({ ok: true, preview: PREVIEW });
  });

  it("sends the reset flag and the idempotency key with a commit", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      jsonResponse({
        ok: true,
        result: { created: 1, skipped_duplicates: 0, errors: 0, categories: 0 },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await requestImportCommit(GROUP, "csv", { Marta: { display_name: "Marta" } }, {
      reset: true,
      idempotencyKey: "key-1",
    });

    expect(fetchMock.mock.calls[0]?.[1]).toMatchObject({
      body: JSON.stringify({
        mode: "commit",
        csv: "csv",
        choices: { Marta: { display_name: "Marta" } },
        idempotencyKey: "key-1",
        reset: true,
      }),
    });
  });

  it("turns an empty 413 into the file-too-large code", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 413 })));

    await expect(requestImportPreview(GROUP, "csv")).resolves.toEqual({
      ok: false,
      code: "file_too_large",
    });
  });

  it("turns a network failure into the generic code", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));

    await expect(requestImportCommit(GROUP, "csv", {}, { idempotencyKey: "k" })).resolves.toEqual({
      ok: false,
      code: "failed",
    });
  });
});
