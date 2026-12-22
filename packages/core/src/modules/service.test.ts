import { describe, expect, it } from "vitest";
import type { QueryClient } from "../api/rate-limit-storage.js";
import type { Caller } from "../api/types.js";
import {
  getModule,
  getModuleSettings,
  installModule,
  listModuleGrants,
  listModules,
  reorderModules,
  uninstallModule,
  updateModule,
  updateModuleSetting,
  type ModuleGrantCategory,
  type ModuleGrantUser,
  type ModulesDeps,
} from "./service.js";

const admin: Caller = { kind: "session", userId: "admin-1", role: "admin" };
const plainUser: Caller = { kind: "session", userId: "user-1", role: "user" };
const root: Caller = { kind: "session", userId: "root-1", role: "super_admin" };
const serviceAdmin: Caller = {
  kind: "service",
  keyId: "key-1",
  scopes: ["modules:manage"],
  roleCap: "admin",
};
const delegatedRead: Caller = {
  kind: "delegated",
  keyId: "key-2",
  userId: "user-1",
  scopes: ["modules:read"],
  roleCap: "user",
};

interface RecordedQuery {
  sql: string;
  params: unknown[];
}

function grantsDeps(input: {
  exists?: boolean;
  users?: ModuleGrantUser[];
  categories?: ModuleGrantCategory[];
}): { deps: ModulesDeps; queries: RecordedQuery[] } {
  const queries: RecordedQuery[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      queries.push({ sql, params });
      if (sql.includes("json_agg")) {
        if (input.exists === false) return { rows: [] };
        return { rows: [{ users: input.users ?? [], categories: input.categories ?? [] }] };
      }
      return { rows: [] };
    },
  };
  return { deps: { db }, queries };
}

describe("listModuleGrants", () => {
  it("returns the active users and the assigned categories of the module", async () => {
    const { deps } = grantsDeps({
      users: [
        { id: "u-ana", display_name: "Ana" },
        { id: "u-zoe", display_name: "Zoe" },
      ],
      categories: [
        { id: "c-amigos", name: "Amigos" },
        { id: "c-familia", name: "Familia" },
      ],
    });

    await expect(listModuleGrants(deps, admin, "expenses")).resolves.toEqual({
      users: [
        { id: "u-ana", display_name: "Ana" },
        { id: "u-zoe", display_name: "Zoe" },
      ],
      categories: [
        { id: "c-amigos", name: "Amigos" },
        { id: "c-familia", name: "Familia" },
      ],
    });
  });

  it("excludes revoked grants and orders deterministically in one statement", async () => {
    const { deps, queries } = grantsDeps({ users: [], categories: [] });

    await listModuleGrants(deps, admin, "expenses");

    expect(queries).toHaveLength(1);
    const sql = queries[0]!.sql;
    expect(sql).toContain("from public.module_registry");
    expect(sql).toContain("u.revoked_at is null");
    expect(sql).toContain("order by p.display_name asc, p.id asc");
    expect(sql).toContain("order by c.name asc, c.id asc");
    expect(sql).toContain("coalesce");
    expect(queries[0]!.params).toEqual(["expenses"]);
  });

  it("returns empty arrays when the module has no grants", async () => {
    const { deps } = grantsDeps({ users: [], categories: [] });

    await expect(listModuleGrants(deps, admin, "expenses")).resolves.toEqual({
      users: [],
      categories: [],
    });
  });

  it("rejects a module that does not exist", async () => {
    const { deps } = grantsDeps({ exists: false });

    await expect(listModuleGrants(deps, admin, "ghost")).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("rejects a key that is not a module key before touching the database", async () => {
    const { deps, queries } = grantsDeps({});

    await expect(listModuleGrants(deps, admin, "Not A Key")).rejects.toMatchObject({
      code: "validation_failed",
    });
    expect(queries).toHaveLength(0);
  });

  it("requires an administrator, not just modules:read", async () => {
    const { deps, queries } = grantsDeps({});

    await expect(listModuleGrants(deps, plainUser, "expenses")).rejects.toMatchObject({
      code: "insufficient_scope",
    });
    await expect(listModuleGrants(deps, delegatedRead, "expenses")).rejects.toMatchObject({
      code: "insufficient_scope",
    });
    expect(queries).toHaveLength(0);
  });

  it("accepts a service key with an admin role cap", async () => {
    const { deps } = grantsDeps({ users: [], categories: [] });

    await expect(listModuleGrants(deps, serviceAdmin, "expenses")).resolves.toEqual({
      users: [],
      categories: [],
    });
  });
});

describe("manifest_digest", () => {
  it("is part of the module view, not a hidden column", async () => {
    const queries: RecordedQuery[] = [];
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        if (sql.includes("from public.module_registry")) {
          return {
            rows: [
              {
                key: "expenses",
                name: "Expenses",
                version: "1.0.0",
                state: "active",
                is_public: false,
                mcp_exposed: "read",
                manifest_digest: "sha256:abc",
                installed_at: "2026-01-01T00:00:00.000Z",
                updated_at: "2026-01-01T00:00:00.000Z",
              },
            ],
          };
        }
        return { rows: [] };
      },
    };

    const module = await getModule({ db }, admin, "expenses");

    expect(module.manifest_digest).toBe("sha256:abc");
    expect(queries[0]!.sql).toContain("manifest_digest");
  });
});

describe("updateModule", () => {
  function updateDeps(input: {
    returning?: Record<string, unknown> | null;
  }): { deps: ModulesDeps; queries: RecordedQuery[] } {
    const queries: RecordedQuery[] = [];
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        return {
          rows: input.returning === undefined ? [] : input.returning === null ? [] : [input.returning],
        };
      },
    };
    return { deps: { db }, queries };
  }

  const UPDATED = {
    key: "expenses",
    name: "Expenses",
    version: "1.0.0",
    state: "active",
    is_public: false,
    delegable: true,
    mcp_exposed: "read",
    manifest_digest: "sha256:abc",
    installed_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };

  it("marks a private module delegable in the same update as visibility", async () => {
    const { deps, queries } = updateDeps({ returning: UPDATED });

    const module = await updateModule(deps, admin, "expenses", { delegable: true });

    expect(module.delegable).toBe(true);
    const update = queries.find((query) => query.sql.includes("update public.module_registry"));
    expect(update?.sql).toContain("delegable = $1");
    expect(update?.params).toEqual([true, "expenses"]);
  });

  it("only writes the fields the caller sends", async () => {
    const { deps, queries } = updateDeps({ returning: UPDATED });

    await updateModule(deps, admin, "expenses", { is_public: true });

    const update = queries.find((query) => query.sql.includes("update public.module_registry"));
    expect(update?.sql).toContain("is_public = $1");
    expect(update?.sql).not.toContain("delegable =");
    expect(update?.params).toEqual([true, "expenses"]);
  });

  it("merges the public names map so one language never drops another", async () => {
    const { deps, queries } = updateDeps({ returning: UPDATED });

    await updateModule(deps, admin, "expenses", { public_names: { es: "Gastos" } });

    const update = queries.find((query) => query.sql.includes("update public.module_registry"));
    expect(update?.sql).toContain(
      "public_names = (public_names - $1::text[]) || $2::jsonb",
    );
    expect(update?.params).toEqual([[], '{"es":"Gastos"}', "expenses"]);
  });

  it("drops a language sent blank or null and trims the rest", async () => {
    const { deps, queries } = updateDeps({ returning: UPDATED });

    await updateModule(deps, admin, "expenses", {
      public_names: { es: null, en: "  Expenses  ", ca: "" },
    });

    const update = queries.find((query) => query.sql.includes("update public.module_registry"));
    expect(update?.params).toEqual([["es", "ca"], '{"en":"Expenses"}', "expenses"]);
  });

  it("refuses a language that is not one of the nine", async () => {
    const { deps, queries } = updateDeps({ returning: UPDATED });

    await expect(
      updateModule(deps, admin, "expenses", { public_names: { nl: "Uitgaven" } }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    expect(queries).toHaveLength(0);
  });

  it("refuses a name longer than 60 characters", async () => {
    const { deps } = updateDeps({ returning: UPDATED });

    await expect(
      updateModule(deps, admin, "expenses", { public_names: { es: "x".repeat(61) } }),
    ).rejects.toMatchObject({ code: "validation_failed" });
  });

  it("refuses a non-administrator", async () => {
    const { deps, queries } = updateDeps({ returning: UPDATED });

    await expect(updateModule(deps, plainUser, "expenses", { delegable: true })).rejects.toMatchObject({
      code: "insufficient_scope",
    });
    expect(queries).toHaveLength(0);
  });

  it("lets a superadmin switch optional MCP tools on and returns the stored list", async () => {
    const returning = {
      ...UPDATED,
      mcp_tools_optional_enabled: ["expenses_export", "admin_reindex"],
    };
    const { deps, queries } = updateDeps({ returning });

    const module = await updateModule(deps, root, "expenses", {
      mcp_tools_optional_enabled: [" expenses_export ", "admin_reindex", "expenses_export"],
    });

    const update = queries.find((query) => query.sql.includes("update public.module_registry"));
    expect(update?.sql).toContain("mcp_tools_optional_enabled = $1::jsonb");
    expect(update?.params).toEqual([
      JSON.stringify(["expenses_export", "admin_reindex"]),
      "expenses",
    ]);
    expect(module.mcp_tools_optional_enabled).toEqual(["expenses_export", "admin_reindex"]);
  });

  it("refuses an admin switching optional MCP tools, even without raising the ceiling", async () => {
    const { deps, queries } = updateDeps({ returning: UPDATED });

    await expect(
      updateModule(deps, admin, "expenses", { mcp_tools_optional_enabled: ["expenses_export"] }),
    ).rejects.toMatchObject({ code: "insufficient_scope" });
    expect(queries).toHaveLength(0);
  });

  it("refuses a name that is not a manifest tool identifier", async () => {
    const { deps, queries } = updateDeps({ returning: UPDATED });

    await expect(
      updateModule(deps, root, "expenses", { mcp_tools_optional_enabled: ["Not A Tool"] }),
    ).rejects.toMatchObject({ code: "validation_failed" });
    expect(queries).toHaveLength(0);
  });
});

describe("public names per language", () => {
  const ROW = {
    key: "owe-no",
    name: "Owe",
    public_names: { en: "Debts", es: "Deudas" },
    version: "1.0.0",
    state: "active",
    is_public: true,
    mcp_exposed: "read",
    manifest_digest: "sha256:abc",
    installed_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };

  function detailDeps(row: Record<string, unknown>): ModulesDeps {
    return {
      db: {
        async query(sql: string) {
          if (sql.includes("from public.module_registry")) return { rows: [row] };
          return { rows: [] };
        },
      },
    };
  }

  it("resolves the name of the requested language", async () => {
    const module = await getModule(detailDeps(ROW), admin, "owe-no", "es");

    expect(module.name).toBe("Deudas");
    expect(module.default_name).toBe("Owe");
    expect(module.public_names).toEqual({ en: "Debts", es: "Deudas" });
  });

  it("never borrows another language's name", async () => {
    const module = await getModule(detailDeps({ ...ROW, public_names: { es: "Deudas" } }), admin, "owe-no");

    expect(module.name).toBe("Owe");
    expect(module.public_names).toEqual({ es: "Deudas" });
  });

  it("keeps the manifest name when the map is empty", async () => {
    const module = await getModule(detailDeps({ ...ROW, public_names: {} }), admin, "owe-no", "en");

    expect(module.name).toBe("Owe");
    expect(module.public_names).toEqual({});
  });

  it("parses the map when the driver hands it over as JSON text", async () => {
    const module = await getModule(
      detailDeps({ ...ROW, public_names: '{"ca":"Deutes"}' }),
      admin,
      "owe-no",
      "ca",
    );

    expect(module.name).toBe("Deutes");
  });
});

describe("admin screens in the module detail", () => {
  const ROW = {
    key: "split-expenses",
    name: "Split expenses",
    version: "1.1.0",
    state: "active",
    is_public: true,
    mcp_exposed: "read",
    manifest_digest: "sha256:abc",
    installed_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };

  function detailDeps(manifest: unknown, withFiles = true): ModulesDeps {
    return {
      db: {
        async query(sql: string) {
          if (sql.includes("from public.module_registry")) return { rows: [ROW] };
          return { rows: [] };
        },
      },
      ...(withFiles
        ? {
            moduleRoot: () => "/modules/split-expenses",
            readFile: async () => JSON.stringify(manifest),
          }
        : {}),
    };
  }

  it("returns the screens the manifest declares", async () => {
    const module = await getModule(
      detailDeps({
        admin_screens: [
          { key: "overview", title: "Expenses overview", api_route: "/api/v1/split-expenses/groups" },
        ],
      }),
      admin,
      "split-expenses",
    );

    expect(module.admin_screens).toEqual([
      { key: "overview", title: "Expenses overview", api_route: "/api/v1/split-expenses/groups" },
    ]);
  });

  it("returns an empty list when the manifest declares none", async () => {
    const module = await getModule(detailDeps({ admin_screens: [] }), admin, "split-expenses");

    expect(module.admin_screens).toEqual([]);
  });

  it("returns an empty list when there is no package to read", async () => {
    const module = await getModule(detailDeps({}, false), admin, "split-expenses");

    expect(module.admin_screens).toEqual([]);
  });
});

describe("module settings in the reader's language", () => {
  const ROW = {
    key: "owe-no",
    name: "OweNo",
    version: "1.0.0",
    state: "active",
    is_public: true,
    mcp_exposed: "read",
    manifest_digest: "sha256:abc",
    installed_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  const SETTING = {
    category_key: "owe_no",
    key: "owe_no.default_currency",
    label: "Default currency",
    help: "Currency a new group starts with.",
    value: "EUR",
    value_encrypted: null,
    is_secret: false,
    is_public: false,
    mcp_access: "read",
    sort_order: 10,
    updated_at: "2026-01-01T00:00:00.000Z",
  };

  function settingsDeps(translations: { text_en: string; translated_text: string }[]): ModulesDeps {
    return {
      db: {
        async query(sql: string) {
          if (sql.includes("from public.module_registry")) return { rows: [ROW] };
          if (sql.includes("from public.settings")) return { rows: [SETTING] };
          if (sql.includes("from public.translations")) return { rows: translations };
          return { rows: [] };
        },
      },
    };
  }

  it("translates label and help for the requested language", async () => {
    const settings = await getModuleSettings(
      settingsDeps([
        { text_en: "Default currency", translated_text: "Moneda por defecto" },
        {
          text_en: "Currency a new group starts with.",
          translated_text: "Moneda con la que empieza un grupo nuevo.",
        },
      ]),
      admin,
      "owe-no",
      "es",
    );

    expect(settings[0]!.label).toBe("Moneda por defecto");
    expect(settings[0]!.help).toBe("Moneda con la que empieza un grupo nuevo.");
  });

  it("keeps the manifest text when the catalog has no translation", async () => {
    const settings = await getModuleSettings(settingsDeps([]), admin, "owe-no", "ca");

    expect(settings[0]!.label).toBe("Default currency");
    expect(settings[0]!.help).toBe("Currency a new group starts with.");
  });

  it("localizes the public settings of the module detail too", async () => {
    const module = await getModule(
      settingsDeps([
        { text_en: "Default currency", translated_text: "Moneda por defecto" },
      ]),
      admin,
      "owe-no",
      "es",
    );

    expect(module.settings_public[0]!.label).toBe("Moneda por defecto");
  });

  it("reads the package catalog before the mirrored table", async () => {
    const deps: ModulesDeps = {
      ...settingsDeps([]),
      moduleRoot: () => "/modules/owe-no",
      readFile: async (path) =>
        path.endsWith("/locales/es.json")
          ? JSON.stringify({
              "Default currency": "Moneda del paquete",
              "Currency a new group starts with.": "La moneda del paquete.",
            })
          : "",
    };

    const settings = await getModuleSettings(deps, admin, "owe-no", "es");

    expect(settings[0]!.label).toBe("Moneda del paquete");
    expect(settings[0]!.help).toBe("La moneda del paquete.");
  });

  it("exposes a select setting with its options localized in the reader's language", async () => {
    const selectSetting = {
      ...SETTING,
      key: "owe_no.default_visibility",
      label: "Default visibility",
      help: "household or private.",
      value: "household",
    };
    const manifest = {
      key: "owe-no",
      name: "OweNo",
      branding: { description: "Split expenses", icon: "assets/icon.svg", color: "teal" },
      version: "1.0.0",
      contract: 1,
      is_public: false,
      i18n: ["en", "es"],
      settings: [
        {
          category: "owe_no",
          label: "OweNo",
          sort_order: 10,
          settings: [
            {
              key: "default_visibility",
              type: "string",
              control: "select",
              options: [
                { value: "household", label: "Household" },
                { value: "private", label: "Private" },
              ],
              default: "household",
              label: "Default visibility",
              help: "household or private.",
              is_public: false,
              is_secret: false,
              mcp_access: "none",
              sort_order: 10,
            },
          ],
        },
      ],
      docs: { readme: "README.md", settings: "docs/settings.md" },
    };
    const deps: ModulesDeps = {
      db: {
        async query(sql: string) {
          if (sql.includes("from public.module_registry")) return { rows: [ROW] };
          if (sql.includes("from public.settings")) return { rows: [selectSetting] };
          if (sql.includes("from public.translations")) return { rows: [] };
          return { rows: [] };
        },
      },
      moduleRoot: () => "/modules/owe-no",
      readFile: async (path) => {
        if (path.endsWith("manifest.json")) return JSON.stringify(manifest);
        if (path.endsWith("/locales/es.json")) {
          return JSON.stringify({
            "Default visibility": "Visibilidad por defecto",
            "household or private.": "Hogar o privado.",
            Household: "Hogar",
            Private: "Privado",
          });
        }
        throw new Error(`missing ${path}`);
      },
    };

    const settings = await getModuleSettings(deps, admin, "owe-no", "es");

    expect(settings[0]).toMatchObject({
      key: "owe_no.default_visibility",
      label: "Visibilidad por defecto",
      help: "Hogar o privado.",
      value: "household",
      control: "select",
      options: [
        { value: "household", label: "Hogar" },
        { value: "private", label: "Privado" },
      ],
    });
  });

  it("rejects a select setting value outside its declared options", async () => {
    await expect(
      updateModuleSetting(
        {} as ModulesDeps,
        admin,
        "owe-no",
        { key: "default_visibility", value: "shared" },
        { type: "string", options: [{ value: "household" }, { value: "private" }] },
      ),
    ).rejects.toMatchObject({ code: "validation_failed" });
  });

  it("asks the catalog once for every label and help", async () => {
    const queries: string[] = [];
    const deps: ModulesDeps = {
      db: {
        async query(sql: string) {
          queries.push(sql);
          if (sql.includes("from public.module_registry")) return { rows: [ROW] };
          if (sql.includes("from public.settings")) return { rows: [SETTING] };
          return { rows: [] };
        },
      },
    };

    await getModuleSettings(deps, admin, "owe-no", "es");

    expect(queries.filter((sql) => sql.includes("from public.translations"))).toHaveLength(1);
  });
});

const UNINSTALL_MANIFEST = {
  key: "inventory",
  name: "Inventory",
  branding: { description: "Stock", icon: "assets/icon.svg", color: "teal" },
  version: "1.0.0",
  contract: 1,
  is_public: false,
  migrations: [],
  settings: [],
  i18n: ["en"],
  scopes: [],
  mcp_tools: [],
  channels: [],
  events: [],
  hooks: {},
  admin_pages: [],
  docs: { readme: "README.md" },
};

function uninstallDeps(input: { grants?: number; applied?: string[] }): ModulesDeps {
  const db: QueryClient = {
    async query(sql: string) {
      // "Who requires this module" is a different query than the registry row:
      // the fake must answer it with an empty set, not with the module itself.
      if (sql.includes("jsonb_array_elements(r.requires)")) return { rows: [] };
      if (sql.includes("from public.module_registry")) {
        return {
          rows: [
            {
              key: "inventory",
              name: "Inventory",
              version: "1.0.0",
              state: "active",
              is_public: false,
              mcp_exposed: "read",
              manifest_digest: "sha256:abc",
              installed_at: "2026-01-01T00:00:00.000Z",
              updated_at: "2026-01-01T00:00:00.000Z",
            },
          ],
        };
      }
      if (sql.includes("as grants")) {
        return { rows: [{ grants: input.grants ?? 0, category_grants: 0 }] };
      }
      if (sql.includes("from public.module_migrations")) {
        return { rows: (input.applied ?? []).map((version) => ({ version })) };
      }
      return { rows: [] };
    },
  };
  return {
    db,
    withTransaction: async (fn) => fn(db),
    readFile: async (path) =>
      path.endsWith(".svg")
        ? '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor"></svg>'
        : "# Inventory",
    moduleRoot: () => "/modules/inventory",
  };
}

async function captureFailure(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => null,
    (error: unknown) => error,
  );
}

describe("uninstallModule", () => {
  it("tags the active-grants conflict so the panel can confirm a second time", async () => {
    const deps = uninstallDeps({ grants: 2 });

    await expect(
      uninstallModule(deps, root, "inventory", UNINSTALL_MANIFEST, false),
    ).rejects.toMatchObject({
      code: "conflict",
      details: { code: "grants_active" },
    });
  });

  it("leaves the migration conflict untagged: a retry cannot fix it", async () => {
    const deps = uninstallDeps({ applied: ["2.0.0"] });

    const error = await captureFailure(
      uninstallModule(deps, root, "inventory", UNINSTALL_MANIFEST, false),
    );

    expect(error).toMatchObject({ code: "conflict" });
    expect((error as { details?: unknown }).details).toBeUndefined();
  });
});

function registryRow(key: string): Record<string, unknown> {
  return {
    key,
    name: key,
    version: "1.0.0",
    state: "active",
    is_public: true,
    delegable: false,
    mcp_exposed: "read",
    manifest_digest: "sha256:abc",
    installed_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    app_actions: [],
    demo: null,
  };
}

function reorderDeps(registry: string[]): { deps: ModulesDeps; queries: RecordedQuery[] } {
  const queries: RecordedQuery[] = [];
  const db: QueryClient = {
    async query(sql: string, params: unknown[] = []) {
      queries.push({ sql, params });
      if (sql.startsWith("select key from public.module_registry")) {
        return { rows: registry.map((key) => ({ key })) };
      }
      if (sql.includes("update public.module_registry")) {
        // Deliberately reversed: the service must return the submitted order,
        // not whatever RETURNING happens to hand over.
        const submitted = params[0] as string[];
        return { rows: [...submitted].reverse().map(registryRow) };
      }
      return { rows: [] };
    },
  };
  return { deps: { db, withTransaction: async (fn) => fn(db) }, queries };
}

describe("reorderModules", () => {
  it("writes 0..n-1 in the submitted order and returns the modules reordered", async () => {
    const { deps, queries } = reorderDeps(["a", "b", "c"]);

    const modules = await reorderModules(deps, admin, ["c", "a", "b"]);

    expect(modules.map((module) => module.key)).toEqual(["c", "a", "b"]);
    const update = queries.find((query) => query.sql.includes("update public.module_registry"));
    expect(update?.sql).toContain("ordinality - 1 as position");
    expect(update?.sql).toContain("set sort_order = ordered.position");
    expect(update?.params).toEqual([["c", "a", "b"]]);
  });

  it("keeps the API view unchanged: sort_order is implicit in the list", async () => {
    const { deps } = reorderDeps(["a", "b"]);

    const [first] = await reorderModules(deps, admin, ["a", "b"]);

    expect(first).not.toHaveProperty("sort_order");
    expect(Object.keys(first!).sort()).toEqual(
      [
        "app_actions",
        "branding",
        "default_name",
        "delegable",
        "demo",
        "installed_at",
        "is_public",
        "key",
        "manifest_digest",
        "mcp_exposed",
        "mcp_tools_optional_enabled",
        "name",
        "public_names",
        "state",
        "updated_at",
        "version",
      ].sort(),
    );
  });

  it("rejects a list that leaves a module out", async () => {
    const { deps, queries } = reorderDeps(["a", "b", "c"]);

    await expect(reorderModules(deps, admin, ["a", "b"])).rejects.toMatchObject({
      code: "validation_failed",
      message: "the list must name every module",
    });
    expect(queries.some((query) => query.sql.includes("update public.module_registry"))).toBe(false);
  });

  it("rejects a list with a module that is not in the registry", async () => {
    const { deps } = reorderDeps(["a", "b"]);

    await expect(reorderModules(deps, admin, ["a", "b", "ghost"])).rejects.toMatchObject({
      code: "validation_failed",
    });
  });

  it("rejects duplicate keys before touching the database", async () => {
    const { deps, queries } = reorderDeps(["a", "b"]);

    await expect(reorderModules(deps, admin, ["a", "a", "b"])).rejects.toMatchObject({
      code: "validation_failed",
    });
    expect(queries).toHaveLength(0);
  });

  it("requires an administrator, not just modules:manage", async () => {
    const { deps, queries } = reorderDeps(["a", "b"]);

    await expect(reorderModules(deps, plainUser, ["a", "b"])).rejects.toMatchObject({
      code: "insufficient_scope",
    });
    await expect(reorderModules(deps, delegatedRead, ["a", "b"])).rejects.toMatchObject({
      code: "insufficient_scope",
    });
    expect(queries).toHaveLength(0);
  });
});

describe("listModules order", () => {
  function listDeps(): { deps: ModulesDeps; queries: RecordedQuery[] } {
    const queries: RecordedQuery[] = [];
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        return { rows: [{ ...registryRow("expenses"), total: 1 }] };
      },
    };
    return { deps: { db }, queries };
  }

  it("orders the admin catalogue by sort_order, then install date and key", async () => {
    const { deps, queries } = listDeps();

    await listModules(deps, admin, { limit: 20, offset: 0 });

    expect(queries[0]!.sql).toContain("order by sort_order asc, installed_at desc, key desc");
  });

  it("orders /me/modules with the same rule, so the app's home matches the panel", async () => {
    const { deps, queries } = listDeps();

    await listModules(deps, plainUser, { limit: 20, offset: 0 });

    expect(queries[0]!.sql).toContain("order by sort_order asc, installed_at desc, key desc");
  });
});

describe("installModule sort_order", () => {
  const INSTALL_MANIFEST = {
    key: "inventory",
    name: "Inventory",
    branding: { description: "Stock", icon: "assets/icon.svg", color: "teal" },
    version: "1.0.0",
    contract: 1,
    is_public: false,
    migrations: [],
    settings: [],
    i18n: ["en"],
    scopes: [],
    mcp_tools: [],
    channels: [],
    events: [],
    hooks: {},
    admin_pages: [],
    docs: { readme: "README.md" },
  };

  function installDeps(): { deps: ModulesDeps; queries: RecordedQuery[] } {
    const queries: RecordedQuery[] = [];
    const db: QueryClient = {
      async query(sql: string, params: unknown[] = []) {
        queries.push({ sql, params });
        if (sql.startsWith("select state from public.module_registry")) return { rows: [] };
        if (sql.startsWith("select key,")) return { rows: [registryRow("inventory")] };
        return { rows: [] };
      },
    };
    return {
      deps: {
        db,
        withTransaction: async (fn) => fn(db),
        moduleRoot: () => "/modules/inventory",
        readFile: async (path: string) => {
          if (path.endsWith(".svg")) {
            return '<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor"></svg>';
          }
          if (path.endsWith("README.md")) return "# Inventory";
          throw new Error(`missing ${path}`);
        },
      },
      queries,
    };
  }

  it("lands last: the insert takes max(sort_order) + 1, or 0 on an empty registry", async () => {
    const { deps, queries } = installDeps();

    await installModule(deps, admin, INSTALL_MANIFEST);

    const insert = queries.find((query) => query.sql.includes("insert into public.module_registry"));
    expect(insert?.sql).toContain("sort_order");
    expect(insert?.sql).toContain(
      "coalesce((select max(sort_order) + 1 from public.module_registry), 0)",
    );
  });
});
