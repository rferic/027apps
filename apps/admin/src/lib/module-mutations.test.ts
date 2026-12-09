import { describe, expect, it, vi } from "vitest";
import {
  activateModule,
  deactivateModule,
  runModuleJob,
  setModuleDelegable,
  setModuleMcpOptionalTools,
  setModulePublic,
  setModulePublicNames,
  uninstallModule,
  upgradeModule,
} from "./module-mutations";

function json(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), { status, headers });
}

function call(fetcher: ReturnType<typeof vi.fn>): [string, RequestInit] {
  return fetcher.mock.calls[0] as unknown as [string, RequestInit];
}

describe("activateModule", () => {
  it("reactivates through the activate endpoint with the session cookie", async () => {
    const fetcher = vi.fn(async () => json({ module: { key: "inventory" } }));

    await expect(activateModule("inventory", fetcher)).resolves.toEqual({ ok: true });

    const [url, init] = call(fetcher);
    expect(url).toBe("/api/v1/modules/inventory/activate");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.body).toBeUndefined();
  });

  it("escapes the key in the path", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));

    await activateModule("a/b", fetcher);

    expect(call(fetcher)[0]).toBe("/api/v1/modules/a%2Fb/activate");
  });

  it("keeps the conflict code and request id", async () => {
    const fetcher = vi.fn(async () =>
      json({ error: { code: "conflict", request_id: "req-409" } }, 409),
    );

    await expect(activateModule("inventory", fetcher)).resolves.toEqual({
      ok: false,
      code: "conflict",
      requestId: "req-409",
    });
  });
});

describe("deactivateModule", () => {
  it("POSTs the deactivate endpoint", async () => {
    const fetcher = vi.fn(async () => json({ module: { key: "inventory" } }));

    await expect(deactivateModule("inventory", fetcher)).resolves.toEqual({ ok: true });

    const [url, init] = call(fetcher);
    expect(url).toBe("/api/v1/modules/inventory/deactivate");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
  });

  it("degrades a bare 404 to a plain failure", async () => {
    const fetcher = vi.fn(async () => new Response("", { status: 404 }));

    await expect(deactivateModule("missing", fetcher)).resolves.toEqual({ ok: false });
  });
});

describe("runModuleJob", () => {
  it("POSTs the job run endpoint", async () => {
    const fetcher = vi.fn(async () => json({ run: { status: "ok" } }));

    await expect(runModuleJob("inventory", "cleanup", fetcher)).resolves.toEqual({ ok: true });
    const [url, init] = call(fetcher);
    expect(url).toBe("/api/v1/modules/inventory/jobs/cleanup/run");
    expect(init.method).toBe("POST");
  });
});

describe("upgradeModule", () => {
  it("POSTs the upgrade endpoint", async () => {
    const fetcher = vi.fn(async () => json({ module: { key: "inventory", version: "1.1.0" } }));

    await expect(upgradeModule("inventory", fetcher)).resolves.toEqual({ ok: true });
    const [url, init] = call(fetcher);
    expect(url).toBe("/api/v1/modules/inventory/upgrade");
    expect(init.method).toBe("POST");
  });
});

describe("uninstallModule", () => {
  it("POSTs the confirmation flag and accepts the 204", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));

    await expect(uninstallModule("inventory", false, fetcher)).resolves.toEqual({ ok: true });

    const [url, init] = call(fetcher);
    expect(url).toBe("/api/v1/modules/inventory/uninstall");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers).toEqual({ "content-type": "application/json" });
    expect(JSON.parse(String(init.body))).toEqual({ confirm: false });
  });

  it("sends confirm: true on the second attempt", async () => {
    const fetcher = vi.fn(async () => new Response(null, { status: 204 }));

    await uninstallModule("inventory", true, fetcher);

    expect(JSON.parse(String(call(fetcher)[1].body))).toEqual({ confirm: true });
  });

  it("propagates the conflict when the module still has active grants", async () => {
    const fetcher = vi.fn(async () =>
      json({ error: { code: "conflict", request_id: "req-409" } }, 409),
    );

    await expect(uninstallModule("inventory", false, fetcher)).resolves.toEqual({
      ok: false,
      code: "conflict",
      requestId: "req-409",
    });
  });

  it("keeps a 409 detail code so the dialog can tell the grants gate apart", async () => {
    const fetcher = vi.fn(async () =>
      json(
        {
          error: {
            code: "conflict",
            request_id: "req-409",
            details: { code: "grants_active" },
          },
        },
        409,
      ),
    );

    await expect(uninstallModule("inventory", false, fetcher)).resolves.toEqual({
      ok: false,
      code: "conflict",
      requestId: "req-409",
      details: { code: "grants_active" },
    });
  });

  it("does not treat a 200 HTML page as success", async () => {
    const fetcher = vi.fn(async () => new Response("<html></html>", { status: 200 }));

    await expect(uninstallModule("inventory", false, fetcher)).resolves.toEqual({ ok: false });
  });
});

describe("setModulePublic", () => {
  it("making a module public saves it with the session cookie", async () => {
    const fetcher = vi.fn(async () => json({ module: { key: "owe-no" } }));

    await expect(setModulePublic("owe-no", true, fetcher)).resolves.toEqual({ ok: true });

    const [url, init] = call(fetcher);
    expect(url).toBe("/api/v1/modules/owe-no");
    expect(init.method).toBe("PATCH");
    expect(init.credentials).toBe("same-origin");
    expect(init.headers).toEqual({ "content-type": "application/json" });
    expect(init.body).toBe(JSON.stringify({ is_public: true }));
  });

  it("maps a refused change to a failure", async () => {
    const fetcher = vi.fn(async () =>
      json({ error: { code: "insufficient_scope", request_id: "req-403" } }, 403),
    );

    await expect(setModulePublic("owe-no", false, fetcher)).resolves.toMatchObject({
      ok: false,
      code: "insufficient_scope",
      requestId: "req-403",
    });
  });
});

describe("setModulePublicNames", () => {
  it("PATCHes the module with the public names per language", async () => {
    const fetcher = vi.fn(async () => json({ module: { key: "owe-no" } }));

    await expect(
      setModulePublicNames("owe-no", { es: "Gastos", en: "Expenses" }, fetcher),
    ).resolves.toEqual({ ok: true });

    const [url, init] = call(fetcher);
    expect(url).toBe("/api/v1/modules/owe-no");
    expect(init.method).toBe("PATCH");
    expect(init.credentials).toBe("same-origin");
    expect(init.body).toBe(JSON.stringify({ public_names: { es: "Gastos", en: "Expenses" } }));
  });

  it("sends null for a language that returns to the package's own name", async () => {
    const fetcher = vi.fn(async () => json({ module: { key: "owe-no" } }));

    await setModulePublicNames("owe-no", { es: null, en: "Expenses" }, fetcher);

    const [, init] = call(fetcher);
    expect(init.body).toBe(JSON.stringify({ public_names: { es: null, en: "Expenses" } }));
  });
});

describe("setModuleDelegable", () => {
  it("PATCHes the module with the delegable flag", async () => {
    const fetcher = vi.fn(async () => json({ module: { key: "owe-no" } }));

    await expect(setModuleDelegable("owe-no", true, fetcher)).resolves.toEqual({ ok: true });

    const [url, init] = call(fetcher);
    expect(url).toBe("/api/v1/modules/owe-no");
    expect(init.method).toBe("PATCH");
    expect(init.credentials).toBe("same-origin");
    expect(init.body).toBe(JSON.stringify({ delegable: true }));
  });
});

describe("setModuleMcpOptionalTools", () => {
  it("PATCHes the complete list of optional tools the instance enables", async () => {
    const fetcher = vi.fn(async () => json({ module: { key: "owe-no" } }));

    await expect(
      setModuleMcpOptionalTools("owe-no", ["expenses_export", "admin_reindex"], fetcher),
    ).resolves.toEqual({ ok: true });

    const [url, init] = call(fetcher);
    expect(url).toBe("/api/v1/modules/owe-no");
    expect(init.method).toBe("PATCH");
    expect(init.credentials).toBe("same-origin");
    expect(init.body).toBe(
      JSON.stringify({ mcp_tools_optional_enabled: ["expenses_export", "admin_reindex"] }),
    );
  });

  it("sends an empty list when every optional tool is switched off", async () => {
    const fetcher = vi.fn(async () => json({ module: { key: "owe-no" } }));

    await setModuleMcpOptionalTools("owe-no", [], fetcher);

    const [, init] = call(fetcher);
    expect(init.body).toBe(JSON.stringify({ mcp_tools_optional_enabled: [] }));
  });

  it("propagates the role refusal from the Core", async () => {
    const fetcher = vi.fn(async () =>
      json({ error: { code: "insufficient_scope", request_id: "req-403" } }, 403),
    );

    await expect(setModuleMcpOptionalTools("owe-no", ["expenses_export"], fetcher)).resolves.toEqual(
      {
        ok: false,
        code: "insufficient_scope",
        requestId: "req-403",
      },
    );
  });
});
