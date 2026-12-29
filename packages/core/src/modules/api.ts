import { z } from "zod";
import { withDoor } from "../api/door";
import { pageParams } from "../api/pagination";
import { DEFAULT_READ_LIMIT, DEFAULT_WRITE_LIMIT } from "../api/rate-limits";
import { DomainError } from "../errors";
import type { Caller, CorsOptions, DoorDeps } from "../api/types";
import {
  activateModule,
  callerLocale,
  deactivateModule,
  getModule,
  getModuleSettings,
  grantUserModule,
  installModule,
  isModuleLocale,
  listModuleGrants,
  listModulePackages,
  listModules,
  MODULE_LOCALES,
  MCP_TOOL_NAME,
  readModuleIcon,
  revokeUserModule,
  reorderModules,
  syncModuleManifest,
  uninstallModule,
  updateModule,
  upgradeModule,
  updateModuleSetting,
  type ModuleLocale,
  type ModulesDeps,
} from "./service";
import { validateManifest } from "./manifest";
import type { ModulePackage } from "./packages";
import { listModuleJobRuns, runModuleJobNow } from "./jobs";
import { getDashboardWidgets } from "./widgets";

/**
 * Modules API (core-api spec §3.4). The manifest is loaded server-side from the
 * trusted package: the install/uninstall bodies never carry DDL.
 */
export interface ModulesRouteDeps {
  door: DoorDeps;
  auth: (req: Request) => Promise<Caller>;
  modules: ModulesDeps;
  /** Loads the packaged manifest by module key, or null when it does not exist. */
  manifest: (key: string) => Promise<unknown | null>;
  /** Packages present on the server, with branding and digest, for the install picker. */
  packages?: () => Promise<ModulePackage[]>;
  cors?: CorsOptions;
  rateLimits?: { read?: number; write?: number };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MODULE_KEY = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/**
 * The public names of the nine supported languages, each optional: a partial
 * map changes only the languages it names, and a blank or `null` value returns
 * that language to the manifest's name.
 */
const modulePublicNamesSchema = z
  .partialRecord(z.enum(MODULE_LOCALES), z.string().trim().max(60).nullable())
  .optional();

export const moduleEmptySchema = z.object({}).strict().optional();
export const moduleUninstallSchema = z.object({ confirm: z.boolean().optional() }).strict().optional();
export const moduleUpdateSchema = z
  .object({
    is_public: z.boolean().optional(),
    mcp_exposed: z.enum(["none", "read", "read_write"]).optional(),
    /** A private module is inherited by member invitees only when this is set. */
    delegable: z.boolean().optional(),
    public_names: modulePublicNamesSchema,
    /** Optional MCP tools the instance switches on; superadmin only, like read_write. */
    mcp_tools_optional_enabled: z
      .array(z.string().trim().regex(MCP_TOOL_NAME))
      .max(200)
      .optional(),
  })
  .strict();
export const moduleSettingSchema = z.object({ key: z.string().trim().min(1).max(200), value: z.unknown() }).strict();

/**
 * The full catalogue order, as keys. It must name every module exactly once:
 * a stale panel (a module installed meanwhile, or a lost row) is a 400 instead
 * of a reorder that silently drops the missing module to the end.
 */
export const reorderModulesSchema = z
  .object({ keys: z.array(z.string().regex(MODULE_KEY)).min(1).max(100) })
  .strict()
  .refine((value) => new Set(value.keys).size === value.keys.length, {
    message: "duplicate module keys",
    path: ["keys"],
  });

/**
 * `GET /modules` filters. Validated at the edge like every other filter, so an
 * unknown value is a 400 instead of a silently unfiltered list. The filter is
 * applied in SQL together with the count; omitting it means `all`.
 */
export const moduleListFiltersSchema = z
  .object({
    state: z.enum(["all", "installed", "active", "disabled"]).optional(),
    public: z.enum(["all", "yes", "no"]).optional(),
  })
  .strict();

function jobKey(value: string): string {
  if (!/^[a-z][a-z0-9_]{0,62}$/.test(value)) {
    throw new DomainError("validation_failed", "invalid job key");
  }
  return value;
}

function moduleKey(value: string): string {
  if (!MODULE_KEY.test(value)) throw new DomainError("validation_failed", "invalid module key");
  return value;
}

function uuid(value: string, field: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", `invalid ${field}`);
  return value;
}

function options(deps: ModulesRouteDeps, scopes: string[], schema?: z.ZodType) {
  return {
    scopes,
    auth: deps.auth,
    cors: deps.cors,
    ...(schema ? { schema } : {}),
    rateLimit: { identity: "user" as const, limit: deps.rateLimits?.write ?? DEFAULT_WRITE_LIMIT },
  };
}

function readOptions(deps: ModulesRouteDeps, scopes: string[]) {
  return {
    scopes,
    auth: deps.auth,
    cors: deps.cors,
    rateLimit: { identity: "user" as const, limit: deps.rateLimits?.read ?? DEFAULT_READ_LIMIT },
  };
}

async function loadManifest(deps: ModulesRouteDeps, key: string): Promise<unknown> {
  const manifest = await deps.manifest(key);
  if (!manifest) throw new DomainError("not_found");
  return manifest;
}

/**
 * The language a module name is resolved for. `?locale=` wins when it names one
 * of the nine, and an unknown value falls back (never a 400: the language is
 * presentational). Without it, the caller's profile decides.
 */
async function requestLocale(
  deps: ModulesRouteDeps,
  ctx: { caller: Caller; searchParams: URLSearchParams },
): Promise<ModuleLocale> {
  const requested = ctx.searchParams.get("locale");
  if (isModuleLocale(requested)) return requested;
  return callerLocale(deps.modules, ctx.caller);
}

export function modulesRoute(deps: ModulesRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, readOptions(deps, ["modules:read"]), deps.door, async (ctx) => {
      const filters = moduleListFiltersSchema.safeParse({
        state: ctx.searchParams.get("state") || undefined,
        public: ctx.searchParams.get("public") || undefined,
      });
      if (!filters.success) {
        throw new DomainError("validation_failed", "invalid state or public filter");
      }
      const page = pageParams(ctx.searchParams);
      const result = await listModules(
        deps.modules,
        ctx.caller,
        page,
        filters.data,
        await requestLocale(deps, ctx),
      );
      return { ...result, limit: page.limit, offset: page.offset };
    });
}

export function moduleRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(req, readOptions(deps, ["modules:read"]), deps.door, async (ctx) => ({
      module: await getModule(
        deps.modules,
        ctx.caller,
        moduleKey(rawKey),
        await requestLocale(deps, ctx),
      ),
    }));
}

/** GET /api/v1/modules/packages — the server packages with install state (admins). */
export function modulePackagesRoute(deps: ModulesRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, readOptions(deps, ["modules:manage"]), deps.door, async (ctx) => {
      if (!deps.packages) throw new DomainError("internal", "module packages are not available");
      return {
        packages: await listModulePackages(deps.modules, ctx.caller, await deps.packages()),
      };
    });
}

export function updateModuleRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(
      req,
      options(deps, ["modules:manage"], moduleUpdateSchema),
      deps.door,
      async (ctx) => ({
        module: await updateModule(
          deps.modules,
          ctx.caller,
          moduleKey(rawKey),
          ctx.body as {
            is_public?: boolean;
            mcp_exposed?: "none" | "read" | "read_write";
            delegable?: boolean;
            public_names?: Record<string, string | null>;
            mcp_tools_optional_enabled?: string[];
          },
          await requestLocale(deps, ctx),
        ),
      }),
    );
}

export function installModuleRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(
      req,
      options(deps, ["modules:manage"], moduleEmptySchema),
      deps.door,
      async (ctx) => ({
        status: 201,
        body: {
          module: await installModule(
            deps.modules,
            ctx.caller,
            await loadManifest(deps, moduleKey(rawKey)),
          ),
        },
      }),
    );
}

/** POST /api/v1/modules/{key}/jobs/{job}/run — run one job now (admin). */
export function moduleJobRunRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string, rawJob: string): Promise<Response> =>
    withDoor(req, options(deps, ["modules:manage"], moduleEmptySchema), deps.door, async () => ({
      run: await runModuleJobNow(deps.modules, moduleKey(rawKey), jobKey(rawJob)),
    }));
}

/**
 * GET /api/v1/me/modules — the modules this caller can open. Derived from the
 * same query as the catalogue: admins see every module, a user sees the active
 * public ones plus the active grants. `profile:read` is the closest thing to
 * "signed in": anon gets 401 and a service key 403. Names resolve with `?locale=`
 * when the client paints in one (the app sends its request language); without
 * it, with the caller's profile language, so a mobile caller needs no change.
 */
export function myModulesRoute(deps: ModulesRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, readOptions(deps, ["profile:read"]), deps.door, async (ctx) => {
      const page = pageParams(ctx.searchParams);
      const result = await listModules(
        deps.modules,
        ctx.caller,
        page,
        {},
        await requestLocale(deps, ctx),
      );
      return { ...result, limit: page.limit, offset: page.offset };
    });
}

/** GET /api/v1/me/dashboard — widgets of the active modules the caller can use. */
export function dashboardRoute(deps: ModulesRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, readOptions(deps, ["profile:read"]), deps.door, async (ctx) => {
      const surface = ctx.searchParams.get("surface");
      return {
        widgets: await getDashboardWidgets(
          deps.modules,
          ctx.caller,
          surface === "app" || surface === "panel" ? surface : undefined,
        ),
      };
    });
}

/**
 * GET /api/v1/modules/{key}/icon — the module's own monochrome SVG. Branding is
 * public on purpose: the panel and the landing show it too, and it carries no data.
 */
export function moduleIconRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(
      req,
      { scopes: [], auth: deps.auth, cors: deps.cors, rateLimit: { identity: "ip" as const, limit: 240 } },
      deps.door,
      async () => {
        const key = moduleKey(rawKey);
        const icon = await readModuleIcon(deps.modules, key);
        if (!icon.svg) throw new DomainError("not_found");
        return new Response(icon.svg, {
          status: 200,
          headers: {
            "content-type": "image/svg+xml",
            "cache-control": "public, max-age=86400",
          },
        });
      },
    );
}

/** GET /api/v1/modules/{key}/jobs — last runs of the module's scheduled jobs. */
export function moduleJobRunsRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(req, readOptions(deps, ["modules:manage"]), deps.door, async () => ({
      runs: await listModuleJobRuns(deps.modules, moduleKey(rawKey)),
    }));
}

/** POST /api/v1/modules/{key}/upgrade — apply a newer package over the installed one. */
export function upgradeModuleRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(req, options(deps, ["modules:manage"], moduleEmptySchema), deps.door, async (ctx) => {
      const key = moduleKey(rawKey);
      return {
        module: await upgradeModule(
          deps.modules,
          ctx.caller,
          key,
          await loadManifest(deps, key),
        ),
      };
    });
}

/** PATCH /api/v1/modules/order — rewrite the instance catalogue order (admins). */
export function reorderModulesRoute(deps: ModulesRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(
      req,
      {
        ...options(deps, ["modules:manage"], reorderModulesSchema),
        // One bucket of its own: moving a module must not spend the write
        // budget of the surrounding screens, and vice versa.
        rateLimit: { identity: "user" as const, limit: 30, bucket: "modules-order" },
      },
      deps.door,
      async (ctx) => ({
        modules: await reorderModules(
          deps.modules,
          ctx.caller,
          (ctx.body as { keys: string[] }).keys,
          await requestLocale(deps, ctx),
        ),
      }),
    );
}

export function activateModuleRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(req, options(deps, ["modules:manage"], moduleEmptySchema), deps.door, async (ctx) => ({
      module: await activateModule(
        deps.modules,
        ctx.caller,
        moduleKey(rawKey),
        await requestLocale(deps, ctx),
      ),
    }));
}

export function deactivateModuleRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(req, options(deps, ["modules:manage"], moduleEmptySchema), deps.door, async (ctx) => ({
      module: await deactivateModule(
        deps.modules,
        ctx.caller,
        moduleKey(rawKey),
        await requestLocale(deps, ctx),
      ),
    }));
}

export function uninstallModuleRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(
      req,
      options(deps, ["modules:manage"], moduleUninstallSchema),
      deps.door,
      async (ctx) => {
        const key = moduleKey(rawKey);
        const body = (ctx.body ?? {}) as { confirm?: boolean };
        await uninstallModule(
          deps.modules,
          ctx.caller,
          key,
          await loadManifest(deps, key),
          body.confirm === true,
        );
        return new Response(null, { status: 204 });
      },
    );
}

export function moduleGrantsRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(req, readOptions(deps, ["modules:manage"]), deps.door, async (ctx) =>
      listModuleGrants(deps.modules, ctx.caller, moduleKey(rawKey)),
    );
}

export function moduleSettingsRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(
      req,
      readOptions(deps, ["modules:read", "settings:read"]),
      deps.door,
      async (ctx) => {
        const key = moduleKey(rawKey);
        // Reading the settings page reconciles a package whose manifest changed
        // without a version bump, so a newly declared setting is not missing
        // from the database until someone reinstalls or upgrades.
        const manifest = await deps.manifest(key);
        if (manifest) await syncModuleManifest(deps.modules, ctx.caller, key, manifest);
        return {
          settings: await getModuleSettings(
            deps.modules,
            ctx.caller,
            key,
            await requestLocale(deps, ctx),
          ),
        };
      },
    );
}

export function updateModuleSettingRoute(deps: ModulesRouteDeps) {
  return (req: Request, rawKey: string): Promise<Response> =>
    withDoor(
      req,
      options(deps, ["modules:manage", "settings:write"], moduleSettingSchema),
      deps.door,
      async (ctx) => {
        const key = moduleKey(rawKey);
        const manifest = validateManifest(await loadManifest(deps, key));
        await syncModuleManifest(deps.modules, ctx.caller, key, manifest);
        const body = ctx.body as { key: string; value: unknown };
        const category = key.replace(/-/g, "_");
        const fullKey = body.key.includes(".") ? body.key : `${category}.${body.key}`;
        const setting = manifest.settings
          .flatMap((group) => group.settings)
          .find((candidate) => `${category}.${candidate.key}` === fullKey);
        if (!setting) throw new DomainError("not_found");
        return {
          setting: await updateModuleSetting(
            deps.modules,
            ctx.caller,
            key,
            body,
            setting,
            await requestLocale(deps, ctx),
          ),
        };
      },
    );
}

export function grantUserModuleRoute(deps: ModulesRouteDeps) {
  return (req: Request, userId: string, rawKey: string): Promise<Response> =>
    withDoor(req, options(deps, ["modules:grant"], moduleEmptySchema), deps.door, async (ctx) => {
      const key = moduleKey(rawKey);
      await grantUserModule(deps.modules, ctx.caller, uuid(userId, "user id"), key);
      return new Response(null, { status: 204 });
    });
}

export function revokeUserModuleRoute(deps: ModulesRouteDeps) {
  return (req: Request, userId: string, rawKey: string): Promise<Response> =>
    withDoor(req, options(deps, ["modules:grant"]), deps.door, async (ctx) => {
      const key = moduleKey(rawKey);
      await revokeUserModule(deps.modules, ctx.caller, uuid(userId, "user id"), key);
      return new Response(null, { status: 204 });
    });
}
