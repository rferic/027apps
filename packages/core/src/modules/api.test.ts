import { describe, expect, it } from "vitest";
import type { Caller, DoorDeps } from "../api/types";
import type { RateLimitStorage } from "../api/rate-limit-storage";
import type { ModulePackage } from "./packages.js";
import {
  modulesRoute,
  moduleGrantsRoute,
  moduleIconRoute,
  moduleJobRunsRoute,
  modulePackagesRoute,
  moduleUpdateSchema,
  myModulesRoute,
  reorderModulesRoute,
  reorderModulesSchema,
  type ModulesRouteDeps,
} from "./api.js";

const admin: Caller = { kind: "session", userId: "admin-1", role: "admin" };

interface ModuleRow {
  key: string;
  name: string;
  version: string;
  state: string;
  is_public: boolean;
  mcp_exposed: string;
  installed_at: string;
  updated_at: string;
  public_names?: Record<string, string>;
}

function countingStorage(): RateLimitStorage {
  const counts = new Map<string, number>();
  return {
    async increment(key) {
      const count = (counts.get(key) ?? 0) + 1;
      counts.set(key, count);
      return { count };
    },
  };
}

/** A fake registry that applies the same filters the SQL applies. */
function pagedDeps(
  rows: ModuleRow[],
  who: Caller = admin,
  grants: string[] = [],
  profileLocale = "en",
): ModulesRouteDeps {
  const door: DoorDeps = { rateLimitStorage: countingStorage(), logger: () => {} };
  return {
    door,
    auth: async () => who,
    manifest: async () => null,
    modules: {
      db: {
        async query(sql: string, params: unknown[] = []) {
          // The caller's language comes from their profile, never from the URL.
          if (sql.includes("public.profiles")) return { rows: [{ locale: profileLocale }] };
          // The non-admin branch binds the user id first and filters in SQL.
          if (typeof params[0] === "string") {
            const [limit, offset] = [Number(params[1]), Number(params[2])];
            const filtered = rows.filter(
              (row) => row.state === "active" && (row.is_public || grants.includes(row.key)),
            );
            const page = filtered.slice(offset, offset + limit);
            return { rows: page.length === 0 ? [{ total: filtered.length }] : page.map((row) => ({ ...row, total: filtered.length })) };
          }
          const [limit, offset] = params.filter(
            (value): value is number => typeof value === "number",
          ) as [number, number];
          const state = params.find(
            (value): value is string =>
              value === "installed" || value === "active" || value === "disabled",
          );
          const visibility = params.find((value): value is boolean => typeof value === "boolean");
          const filtered = rows.filter(
            (row) =>
              (!state || row.state === state) &&
              (visibility === undefined || row.is_public === visibility),
          );
          const page = filtered.slice(offset, offset + limit);
          const total = filtered.length;
          if (page.length === 0) return { rows: [{ total }] };
          return { rows: page.map((row) => ({ ...row, total })) };
        },
      },
    },
  };
}

/** A catalogue with one module of each state and both visibilities. */
function mixedRows(): ModuleRow[] {
  const base = rows(1)[0];
  return [
    { ...base, key: "installed-public", state: "installed", is_public: true },
    { ...base, key: "active-public", state: "active", is_public: true },
    { ...base, key: "active-private", state: "active", is_public: false },
    { ...base, key: "disabled-private", state: "disabled", is_public: false },
    { ...base, key: "disabled-public", state: "disabled", is_public: true },
  ];
}

function rows(count: number): ModuleRow[] {
  return Array.from({ length: count }, (_, index) => ({
    key: `module-${index + 1}`,
    name: `Module ${index + 1}`,
    version: "1.0.0",
    state: "active",
    is_public: index % 2 === 0,
    mcp_exposed: "read",
    installed_at: `2026-01-0${count - index}T00:00:00.000Z`,
    updated_at: `2026-01-0${count - index}T00:00:00.000Z`,
  }));
}

async function list(route: ReturnType<typeof modulesRoute>, url: string) {
  const res = await route(new Request(`http://local${url}`));
  return {
    status: res.status,
    body: (await res.json()) as {
      modules: { key: string; name: string }[];
      total: number;
      limit: number;
      offset: number;
    },
  };
}

describe("module icon route", () => {
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="7"/></svg>';
  const ROOT = "/modules/owe-no";

  function iconDeps(files: Record<string, string>): ModulesRouteDeps {
    const door: DoorDeps = { rateLimitStorage: countingStorage(), logger: () => {} };
    return {
      door,
      // Branding is public: the icon answers without a session.
      auth: async () => ({ kind: "anon" }),
      manifest: async () => null,
      modules: {
        db: {
          async query() {
            return { rows: [] };
          },
        },
        moduleRoot: () => ROOT,
        readFile: async (path: string) => {
          const file = files[path];
          if (file === undefined) throw new Error("missing file");
          return file;
        },
      },
    };
  }

  function manifest(branding: Record<string, unknown>): string {
    return JSON.stringify({ key: "owe-no", branding });
  }

  it("serves the module's own SVG without a session", async () => {
    const deps = iconDeps({
      [`${ROOT}/manifest.json`]: manifest({ color: "emerald", icon: "assets/icon.svg" }),
      [`${ROOT}/assets/icon.svg`]: SVG,
    });

    const res = await moduleIconRoute(deps)(new Request("http://local"), "owe-no");

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
    expect(await res.text()).toBe(SVG);
  });

  it("answers 404 when the module declares no icon", async () => {
    const deps = iconDeps({ [`${ROOT}/manifest.json`]: manifest({ color: "emerald" }) });

    const res = await moduleIconRoute(deps)(new Request("http://local"), "owe-no");

    expect(res.status).toBe(404);
  });

  it("answers 404 instead of reading outside the package", async () => {
    const deps = iconDeps({
      [`${ROOT}/manifest.json`]: manifest({ icon: "../../secrets.svg" }),
    });

    const res = await moduleIconRoute(deps)(new Request("http://local"), "owe-no");

    expect(res.status).toBe(404);
  });
});

describe("module job runs route", () => {
  function jobsDeps(who: Caller): ModulesRouteDeps {
    const door: DoorDeps = { rateLimitStorage: countingStorage(), logger: () => {} };
    return {
      door,
      auth: async () => who,
      manifest: async () => null,
      modules: {
        db: {
          async query() {
            return { rows: [{ job_key: "ping", status: "success", duration_ms: 2 }] };
          },
        },
      },
    };
  }

  it("requires modules:manage: a plain user cannot read the job history", async () => {
    const user: Caller = { kind: "session", userId: "user-1", role: "user" };
    const res = await moduleJobRunsRoute(jobsDeps(user))(new Request("http://local"), "todo");
    expect(res.status).toBe(403);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("insufficient_scope");
  });

  it("lets an admin read the job history", async () => {
    const res = await moduleJobRunsRoute(jobsDeps(admin))(new Request("http://local"), "todo");
    expect(res.status).toBe(200);
  });
});

describe("module grants route", () => {
  function grantsDeps(input: {
    exists?: boolean;
    users?: { id: string; display_name: string }[];
    categories?: { id: string; name: string }[];
    who?: Caller;
  }): ModulesRouteDeps {
    const door: DoorDeps = { rateLimitStorage: countingStorage(), logger: () => {} };
    return {
      door,
      auth: async () => input.who ?? admin,
      manifest: async () => null,
      modules: {
        db: {
          async query(sql: string) {
            if (!sql.includes("json_agg")) return { rows: [] };
            if (input.exists === false) return { rows: [] };
            return { rows: [{ users: input.users ?? [], categories: input.categories ?? [] }] };
          },
        },
      },
    };
  }

  async function grants(deps: ModulesRouteDeps, key = "expenses") {
    const res = await moduleGrantsRoute(deps)(new Request("http://local"), key);
    return { status: res.status, body: (await res.json()) as Record<string, unknown> };
  }

  it("returns the users and categories with access", async () => {
    const { status, body } = await grants(
      grantsDeps({
        users: [{ id: "u-1", display_name: "Ana" }],
        categories: [{ id: "c-1", name: "Familia" }],
      }),
    );

    expect(status).toBe(200);
    expect(body).toEqual({
      users: [{ id: "u-1", display_name: "Ana" }],
      categories: [{ id: "c-1", name: "Familia" }],
    });
  });

  it("requires modules:manage, not modules:read", async () => {
    const delegated: Caller = {
      kind: "delegated",
      keyId: "key-1",
      userId: "user-1",
      scopes: ["modules:read"],
      roleCap: "user",
    };
    const { status, body } = await grants(grantsDeps({ who: delegated }));

    expect(status).toBe(403);
    expect((body as { error: { code: string } }).error.code).toBe("insufficient_scope");
  });

  it("answers 404 for a module that does not exist", async () => {
    const { status, body } = await grants(grantsDeps({ exists: false }));

    expect(status).toBe(404);
    expect((body as { error: { code: string } }).error.code).toBe("not_found");
  });

  it("answers 400 for a malformed key", async () => {
    const { status, body } = await grants(grantsDeps({}), "Not A Key");

    expect(status).toBe(400);
    expect((body as { error: { code: string } }).error.code).toBe("validation_failed");
  });
});

describe("moduleUpdateSchema", () => {
  it("accepts a partial map of the supported languages", () => {
    const parsed = moduleUpdateSchema.safeParse({ public_names: { es: "Gastos", en: null } });

    expect(parsed.success).toBe(true);
  });

  it("trims the submitted names", () => {
    const parsed = moduleUpdateSchema.parse({ public_names: { es: "  Gastos  " } });

    expect(parsed.public_names).toEqual({ es: "Gastos" });
  });

  it("rejects a language that is not one of the nine", () => {
    const parsed = moduleUpdateSchema.safeParse({ public_names: { nl: "Uitgaven" } });

    expect(parsed.success).toBe(false);
  });

  it("rejects a name longer than 60 characters", () => {
    const parsed = moduleUpdateSchema.safeParse({ public_names: { es: "x".repeat(61) } });

    expect(parsed.success).toBe(false);
  });

  it("still accepts the visibility flags without a name", () => {
    expect(moduleUpdateSchema.safeParse({ is_public: true }).success).toBe(true);
  });

  it("accepts the optional MCP tool names the instance enables", () => {
    expect(
      moduleUpdateSchema.safeParse({
        mcp_tools_optional_enabled: ["expenses_export", "admin_reindex"],
      }).success,
    ).toBe(true);
  });

  it("rejects an optional MCP tool name the manifest could never declare", () => {
    expect(
      moduleUpdateSchema.safeParse({ mcp_tools_optional_enabled: ["Expenses Export"] }).success,
    ).toBe(false);
  });
});

describe("modules route pagination", () => {
  it("returns the first page with limit=2 and the total", async () => {
    const { status, body } = await list(modulesRoute(pagedDeps(rows(3))), "/api/v1/modules?limit=2");

    expect(status).toBe(200);
    expect(body.modules.map((row) => row.key)).toEqual(["module-1", "module-2"]);
    expect(body.total).toBe(3);
    expect(body.limit).toBe(2);
    expect(body.offset).toBe(0);
  });

  it("returns the second page with offset=2", async () => {
    const { body } = await list(modulesRoute(pagedDeps(rows(3))), "/api/v1/modules?limit=2&offset=2");

    expect(body.modules.map((row) => row.key)).toEqual(["module-3"]);
    expect(body.total).toBe(3);
    expect(body.offset).toBe(2);
  });

  it("caps a limit over 100", async () => {
    const { body } = await list(modulesRoute(pagedDeps(rows(3))), "/api/v1/modules?limit=500");

    expect(body.limit).toBe(100);
  });

  it("defaults to 20 rows", async () => {
    const { body } = await list(modulesRoute(pagedDeps(rows(3))), "/api/v1/modules");

    expect(body.limit).toBe(20);
  });

  it("rejects a listing without a session", async () => {
    const res = await modulesRoute(pagedDeps(rows(1), { kind: "anon" }))(
      new Request("http://local/api/v1/modules"),
    );

    expect(res.status).toBe(401);
  });
});

describe("modules route filters", () => {
  it("returns the whole catalogue when neither filter is set", async () => {
    const { status, body } = await list(modulesRoute(pagedDeps(mixedRows())), "/api/v1/modules");

    expect(status).toBe(200);
    expect(body.modules).toHaveLength(5);
    expect(body.total).toBe(5);
  });

  it.each(["installed", "active", "disabled"] as const)(
    "filters by state=%s and the total counts only those rows",
    async (state) => {
      const { status, body } = await list(
        modulesRoute(pagedDeps(mixedRows())),
        `/api/v1/modules?state=${state}`,
      );

      expect(status).toBe(200);
      expect(body.modules.every((row) => row.key.includes(state))).toBe(true);
      const expected = { installed: 1, active: 2, disabled: 2 }[state];
      expect(body.modules).toHaveLength(expected);
      expect(body.total).toBe(expected);
    },
  );

  it("filters public=yes", async () => {
    const { body } = await list(modulesRoute(pagedDeps(mixedRows())), "/api/v1/modules?public=yes");

    expect(body.modules.map((row) => row.key)).toEqual([
      "installed-public",
      "active-public",
      "disabled-public",
    ]);
    expect(body.total).toBe(3);
  });

  it("filters public=no", async () => {
    const { body } = await list(modulesRoute(pagedDeps(mixedRows())), "/api/v1/modules?public=no");

    expect(body.modules.map((row) => row.key)).toEqual(["active-private", "disabled-private"]);
    expect(body.total).toBe(2);
  });

  it("combines state and public into the same count", async () => {
    const { body } = await list(
      modulesRoute(pagedDeps(mixedRows())),
      "/api/v1/modules?state=active&public=no",
    );

    expect(body.modules.map((row) => row.key)).toEqual(["active-private"]);
    expect(body.total).toBe(1);
  });

  it("keeps total on the filtered set across pages", async () => {
    const { body } = await list(
      modulesRoute(pagedDeps(mixedRows())),
      "/api/v1/modules?state=active&limit=1&offset=1",
    );

    expect(body.modules.map((row) => row.key)).toEqual(["active-private"]);
    expect(body.total).toBe(2);
    expect(body.offset).toBe(1);
  });

  it("treats state=all and public=all as no filter", async () => {
    const { body } = await list(
      modulesRoute(pagedDeps(mixedRows())),
      "/api/v1/modules?state=all&public=all",
    );

    expect(body.modules).toHaveLength(5);
    expect(body.total).toBe(5);
  });

  it("rejects an unknown state with validation_failed", async () => {
    const res = await modulesRoute(pagedDeps(mixedRows()))(
      new Request("http://local/api/v1/modules?state=broken"),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_failed");
  });

  it("rejects an unknown public value with validation_failed", async () => {
    const res = await modulesRoute(pagedDeps(mixedRows()))(
      new Request("http://local/api/v1/modules?public=maybe"),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_failed");
  });
});

describe("GET /api/v1/me/modules", () => {
  it("gives a user the active public modules and the granted private ones", async () => {
    const user: Caller = { kind: "session", userId: "user-1", role: "user" };
    const deps = pagedDeps(mixedRows(), user, ["active-private"]);
    const result = await list(myModulesRoute(deps), "/api/v1/me/modules");

    expect(result.status).toBe(200);
    expect(result.body.modules.map((module) => module.key).sort()).toEqual([
      "active-private",
      "active-public",
    ]);
    expect(result.body.total).toBe(2);
  });

  it("resolves the names with the caller's profile language", async () => {
    const user: Caller = { kind: "session", userId: "user-1", role: "user" };
    const rowsWithNames = mixedRows().map((row) => ({ ...row, public_names: { es: `ES ${row.key}` } }));
    const deps = pagedDeps(rowsWithNames, user, ["active-private"], "es");
    const result = await list(myModulesRoute(deps), "/api/v1/me/modules");

    expect(result.body.modules.map((module) => module.name).sort()).toEqual([
      "ES active-private",
      "ES active-public",
    ]);
  });

  it("falls back to the manifest name for a language the app does not fix", async () => {
    const user: Caller = { kind: "session", userId: "user-1", role: "user" };
    const rowsWithNames = mixedRows().map((row) => ({ ...row, public_names: { es: `ES ${row.key}` } }));
    const deps = pagedDeps(rowsWithNames, user, [], "fr");
    const result = await list(myModulesRoute(deps), "/api/v1/me/modules");

    expect(result.body.modules.map((module) => module.name)).toEqual(["Module 1"]);
  });

  it("resolves with ?locale= when the app sends its request language", async () => {
    // The app renders in the cookie/Accept-Language locale, which can differ
    // from the profile's: the request language must win, as in `modulesRoute`.
    const user: Caller = { kind: "session", userId: "user-1", role: "user" };
    const rowsWithNames = mixedRows().map((row) => ({
      ...row,
      public_names: { es: `ES ${row.key}`, fr: `FR ${row.key}` },
    }));
    const deps = pagedDeps(rowsWithNames, user, ["active-private"], "fr");
    const result = await list(myModulesRoute(deps), "/api/v1/me/modules?locale=es");

    expect(result.body.modules.map((module) => module.name).sort()).toEqual([
      "ES active-private",
      "ES active-public",
    ]);
  });

  it("gives an admin every module, including installed and disabled ones", async () => {
    const result = await list(myModulesRoute(pagedDeps(mixedRows())), "/api/v1/me/modules");
    expect(result.status).toBe(200);
    expect(result.body.total).toBe(5);
  });

  it("answers 401 for an anonymous caller", async () => {
    const deps = pagedDeps(mixedRows(), { kind: "anon" });
    const res = await myModulesRoute(deps)(new Request("http://local/api/v1/me/modules"));
    expect(res.status).toBe(401);
  });
});

describe("module names per language", () => {
  function named(): ModuleRow[] {
    return [{ ...rows(1)[0], key: "owe-no", name: "Owe", public_names: { es: "Deudas", en: "Debts" } }];
  }

  async function names(url: string, profileLocale = "en") {
    const deps = pagedDeps(named(), admin, [], profileLocale);
    const res = await modulesRoute(deps)(new Request(`http://local/api/v1/modules${url}`));
    const body = (await res.json()) as {
      modules: { name: string; default_name: string; public_names: Record<string, string> }[];
    };
    return { status: res.status, module: body.modules[0] };
  }

  it("resolves with ?locale= when the panel asks for one", async () => {
    const { status, module } = await names("?locale=es", "en");

    expect(status).toBe(200);
    expect(module!.name).toBe("Deudas");
    expect(module!.default_name).toBe("Owe");
    expect(module!.public_names).toEqual({ es: "Deudas", en: "Debts" });
  });

  it("falls back to the caller's profile language without the parameter", async () => {
    const { module } = await names("", "es");

    expect(module!.name).toBe("Deudas");
  });

  it("ignores an unknown locale instead of failing the request", async () => {
    const { status, module } = await names("?locale=nl", "es");

    expect(status).toBe(200);
    expect(module!.name).toBe("Deudas");
  });
});

describe("reorder modules route", () => {
  function orderDeps(who: Caller, registry = ["a", "b"]): ModulesRouteDeps {
    const door: DoorDeps = { rateLimitStorage: countingStorage(), logger: () => {} };
    const db = {
      async query(sql: string, params: unknown[] = []) {
        if (sql.includes("public.profiles")) return { rows: [{ locale: "en" }] };
        if (sql.startsWith("select key from public.module_registry")) {
          return { rows: registry.map((key) => ({ key })) };
        }
        if (sql.includes("update public.module_registry")) {
          return {
            rows: (params[0] as string[]).map((key) => ({
              key,
              name: key,
              version: "1.0.0",
              state: "active",
              is_public: true,
              mcp_exposed: "read",
              manifest_digest: "sha256:abc",
              installed_at: "2026-01-01T00:00:00.000Z",
              updated_at: "2026-01-01T00:00:00.000Z",
              app_actions: [],
              demo: null,
            })),
          };
        }
        return { rows: [] };
      },
    };
    return {
      door,
      auth: async () => who,
      manifest: async () => null,
      modules: { db, withTransaction: async (fn) => fn(db) },
    };
  }

  function patch(body: unknown): RequestInit {
    return {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    };
  }

  it("rewrites the order for an admin and returns the modules in the new order", async () => {
    const res = await reorderModulesRoute(orderDeps(admin))(
      new Request("http://local/api/v1/modules/order", patch({ keys: ["b", "a"] })),
    );

    expect(res.status).toBe(200);
    const body = (await res.json()) as { modules: { key: string }[] };
    expect(body.modules.map((module) => module.key)).toEqual(["b", "a"]);
  });

  it("answers 401 without a session", async () => {
    const res = await reorderModulesRoute(orderDeps({ kind: "anon" }))(
      new Request("http://local/api/v1/modules/order", patch({ keys: ["a", "b"] })),
    );

    expect(res.status).toBe(401);
  });

  it("answers 403 for a signed-in user who is not an administrator", async () => {
    const user: Caller = { kind: "session", userId: "user-1", role: "user" };
    const res = await reorderModulesRoute(orderDeps(user))(
      new Request("http://local/api/v1/modules/order", patch({ keys: ["a", "b"] })),
    );

    expect(res.status).toBe(403);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("insufficient_scope");
  });

  it("answers 400 for a list that does not name every module", async () => {
    const res = await reorderModulesRoute(orderDeps(admin))(
      new Request("http://local/api/v1/modules/order", patch({ keys: ["a"] })),
    );

    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { code: string } };
    expect(body.error.code).toBe("validation_failed");
  });

  it("answers 400 for duplicate keys before reaching the service", async () => {
    const parsed = reorderModulesSchema.safeParse({ keys: ["a", "a"] });
    expect(parsed.success).toBe(false);

    const res = await reorderModulesRoute(orderDeps(admin))(
      new Request("http://local/api/v1/modules/order", patch({ keys: ["a", "a"] })),
    );
    expect(res.status).toBe(400);
  });

  it("answers 400 for an empty list and for a malformed key", async () => {
    const empty = await reorderModulesRoute(orderDeps(admin))(
      new Request("http://local/api/v1/modules/order", patch({ keys: [] })),
    );
    expect(empty.status).toBe(400);

    const malformed = await reorderModulesRoute(orderDeps(admin))(
      new Request("http://local/api/v1/modules/order", patch({ keys: ["Not A Key"] })),
    );
    expect(malformed.status).toBe(400);
  });
});

describe("module packages route", () => {
  const PACKAGES: ModulePackage[] = [
    {
      id: "finances",
      key: "finances",
      name: "Finances",
      version: "1.1.0",
      description: "Accounts and movements",
      valid: true,
      branding: { color: "emerald", icon: "assets/icon.svg" },
      digest: "sha256:111",
    },
    {
      id: "todo",
      key: "todo",
      name: "Todo",
      version: "1.0.0",
      description: "Tasks",
      valid: true,
      branding: { color: "teal", icon: "assets/icon.svg" },
      digest: "sha256:222",
    },
    {
      id: "broken",
      key: "broken",
      name: "broken",
      version: "broken",
      description: "broken",
      valid: false,
      reason: "invalid_manifest",
      branding: { color: "emerald", icon: null },
    },
  ];

  function packagesDeps(
    who: Caller,
    registry: Record<string, unknown>[],
    packages: ModulePackage[] = PACKAGES,
  ): ModulesRouteDeps {
    const door: DoorDeps = { rateLimitStorage: countingStorage(), logger: () => {} };
    return {
      door,
      auth: async () => who,
      manifest: async () => null,
      packages: async () => [...packages],
      modules: {
        db: {
          async query(sql: string) {
            if (sql.includes("from public.module_registry")) return { rows: registry };
            return { rows: [] };
          },
        },
      },
    };
  }

  async function list(deps: ModulesRouteDeps) {
    const res = await modulePackagesRoute(deps)(new Request("http://local/api/v1/modules/packages"));
    return { status: res.status, body: (await res.json()) as { packages: Record<string, unknown>[] } };
  }

  it("crosses the packages with the registry: installed active, update and not installed", async () => {
    const deps = packagesDeps(admin, [
      { key: "finances", version: "1.0.0", state: "active", manifest_digest: "sha256:old" },
    ]);

    const { status, body } = await list(deps);

    expect(status).toBe(200);
    expect(body.packages).toEqual([
      {
        key: "finances",
        name: "Finances",
        version: "1.1.0",
        description: "Accounts and movements",
        branding: { color: "emerald", icon: "assets/icon.svg" },
        valid: true,
        reason: null,
        installed: true,
        state: "active",
        update_available: true,
      },
      {
        key: "todo",
        name: "Todo",
        version: "1.0.0",
        description: "Tasks",
        branding: { color: "teal", icon: "assets/icon.svg" },
        valid: true,
        reason: null,
        installed: false,
        state: null,
        update_available: false,
      },
      {
        key: "broken",
        name: "broken",
        version: "broken",
        description: "broken",
        branding: { color: "emerald", icon: null },
        valid: false,
        reason: "invalid_manifest",
        installed: false,
        state: null,
        update_available: false,
      },
    ]);
  });

  it("flags an update when the same version has a different manifest digest", async () => {
    const deps = packagesDeps(admin, [
      { key: "todo", version: "1.0.0", state: "installed", manifest_digest: "sha256:different" },
    ]);

    const { body } = await list(deps);

    const todo = body.packages.find((pkg) => pkg.key === "todo");
    expect(todo?.update_available).toBe(true);
    expect(todo?.state).toBe("installed");
  });

  it("does not flag an update for an installed package at the same version and digest", async () => {
    const deps = packagesDeps(admin, [
      { key: "todo", version: "1.0.0", state: "installed", manifest_digest: "sha256:222" },
    ]);

    const { body } = await list(deps);

    const todo = body.packages.find((pkg) => pkg.key === "todo");
    expect(todo?.update_available).toBe(false);
  });

  it("does not flag an update when the package version is lower than the installed one", async () => {
    const deps = packagesDeps(admin, [
      { key: "finances", version: "2.0.0", state: "active", manifest_digest: "sha256:old" },
    ]);

    const { body } = await list(deps);

    const finances = body.packages.find((pkg) => pkg.key === "finances");
    expect(finances?.installed).toBe(true);
    expect(finances?.update_available).toBe(false);
  });

  it("keeps a key_mismatch package whose folder is not installed as not installed, even when its claimed key is", async () => {
    const mismatched: ModulePackage = {
      id: "inventory",
      // The manifest key claims an already-installed module; the folder is the
      // install identity, so this package must read as not installed.
      key: "finances",
      name: "Inventory",
      version: "1.0.0",
      description: "Stock",
      valid: false,
      reason: "key_mismatch",
      branding: { color: "emerald", icon: null },
    };
    const deps = packagesDeps(
      admin,
      [{ key: "finances", version: "1.1.0", state: "active", manifest_digest: "sha256:111" }],
      [mismatched],
    );

    const { body } = await list(deps);

    expect(body.packages).toEqual([
      {
        key: "inventory",
        name: "Inventory",
        version: "1.0.0",
        description: "Stock",
        branding: { color: "emerald", icon: null },
        valid: false,
        reason: "key_mismatch",
        installed: false,
        state: null,
        update_available: false,
      },
    ]);
  });

  it.each(["installed", "active"] as const)(
    "reports an invalid package whose folder is installed with its %s row state, never an update",
    async (state) => {
      const deps = packagesDeps(admin, [
        { key: "broken", version: "1.0.0", state, manifest_digest: "sha256:xyz" },
      ]);

      const { body } = await list(deps);

      const broken = body.packages.find((pkg) => pkg.key === "broken");
      expect(broken).toMatchObject({ installed: true, state, update_available: false });
    },
  );

  it("answers 403 insufficient_scope for a plain user", async () => {
    const user: Caller = { kind: "session", userId: "user-1", role: "user" };
    const { status, body } = await list(packagesDeps(user, []));

    expect(status).toBe(403);
    expect((body as unknown as { error: { code: string } }).error.code).toBe("insufficient_scope");
  });

  it("answers 403 for a delegated key that only holds modules:read", async () => {
    const delegated: Caller = {
      kind: "delegated",
      keyId: "key-1",
      userId: "user-1",
      scopes: ["modules:read"],
      roleCap: "user",
    };
    const { status } = await list(packagesDeps(delegated, []));

    expect(status).toBe(403);
  });

  it("answers 500 internal when the packages loader is not wired", async () => {
    const deps = packagesDeps(admin, []);
    delete deps.packages;

    const res = await modulePackagesRoute(deps)(new Request("http://local/api/v1/modules/packages"));

    expect(res.status).toBe(500);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("internal");
  });
});
