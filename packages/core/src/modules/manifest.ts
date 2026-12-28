import { createHash } from "node:crypto";
import { z } from "zod";
import { isWriteScope } from "../mcp/catalog";
import { isValidCron } from "./cron";
import { DomainError } from "../errors";

/**
 * Module manifest contract (module-system spec §3). This is the mechanical
 * gate: the installer and CI validate the same schema. Scopes live in code;
 * the manifest only declares them so the guard and CI can check consistency.
 */

export const MODULE_KEY = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/**
 * Keys a module cannot take: the panel serves each active module at
 * `/panel/<key>` (D27), so a key that matches a fixed panel route would make
 * the module unreachable or shadow a platform page.
 */
export const RESERVED_MODULE_KEYS = new Set([
  "admin",
  "api",
  "categories",
  "core",
  "docs",
  "help",
  "invitations",
  "keys",
  "mcp",
  "members",
  "modules",
  "settings",
]);
export const MODULE_COLORS = [
  "teal",
  "indigo",
  "violet",
  "amber",
  "rose",
  "emerald",
  "sky",
  "slate",
  "graphite",
  "fuchsia",
  "cyan",
] as const;
export const MODULE_LOCALES = ["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"] as const;
/** MCP audiences: `user` is served by the module endpoint, `admin` requires a role. */
export const MCP_TOOL_AUDIENCES = ["user", "admin"] as const;
/** `default` is curated; `optional` is declared but discovered on demand. */
export const MCP_TOOL_EXPOSURES = ["default", "optional"] as const;
export type McpToolAudience = (typeof MCP_TOOL_AUDIENCES)[number];
export type McpToolExposure = (typeof MCP_TOOL_EXPOSURES)[number];

/**
 * Read tools allowed to require a write scope, keyed `<module_key>/<tool>`,
 * with the reason each exception was audited. The invariant is the opposite:
 * a `read` tool may only name read scopes, so a caller holding a read key can
 * see every read it is allowed to run and hides none of them.
 *
 * The three entries are OweNo's import flow. Its only product surface is
 * importing, behind `expenses:read_write`; the REST routes behind them demand
 * the same scope; and they reveal nothing `expenses:read` does not already
 * hand out (the caller's own CSV, the group's member names, movements the
 * caller can list). Lowering the tool scope would open the REST route, so they
 * stay `read` and are listed here. A new offender fails the coherence check in
 * the manifest schema and the declaration test; adding one is a reviewed
 * decision, never a quiet way to pass.
 */
export const WRITE_SCOPED_READ_EXCEPTIONS: Readonly<Record<string, string>> = {
  "owe-no/oweno_preview_import":
    "import flow: only a writer can import; returns the caller's own CSV, parsed",
  "owe-no/oweno_list_imports": "import flow: history of the imports a writer made",
  "owe-no/oweno_list_import_mapping":
    "import flow: the member mapping a writer uses to commit",
};

const SEMVER = /^\d+\.\d+\.\d+$/;
const SNAKE = /^[a-z][a-z0-9_]*$/;
const SCOPE = /^[a-z0-9][a-z0-9_-]{0,63}:[a-z0-9_]{1,32}$/;
const ROUTE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const RESERVED_ROUTES = new Set(["admin", "mcp", "api", "settings", "users", "modules"]);
const RELATIVE_FILE = /^(?!\/)(?!.*\.\.)[A-Za-z0-9._/-]+$/;
const DIGEST = /^sha256:[0-9a-f]{64}$/;
const FUNCTION_NAME = /^[a-z][a-z0-9_]{0,62}$/;
const CHANNEL_PATTERN = /^[a-z0-9][a-z0-9-]*(\{[a-z_]+\})?$/;

const sqlOrPath = z
  .string()
  .min(1)
  .refine((value) => !value.startsWith("./") || RELATIVE_FILE.test(value.slice(2)), {
    message: "invalid module file path",
  });

const migrationSchema = z
  .object({
    version: z.string().regex(SEMVER),
    up: sqlOrPath,
    down: sqlOrPath,
    digest: z.string().regex(DIGEST),
    down_digest: z.string().regex(DIGEST),
  })
  .strict();

/** One choice of a `select` setting: the stored value and its English label. */
const settingOptionSchema = z
  .object({
    value: z.string().trim().min(1),
    label: z.string().trim().min(1),
  })
  .strict();

const settingSchema = z
  .object({
    key: z.string().regex(SNAKE),
    type: z.enum(["string", "int", "bool", "currency", "locale", "url", "json"]),
    default: z.unknown().optional(),
    label: z.string().trim().min(1),
    help: z.string().trim().min(1).optional(),
    /** Numeric range, only meaningful for `int` (D3.7). */
    min: z.number().int().optional(),
    max: z.number().int().optional(),
    step: z.number().positive().optional(),
    /**
     * How the panel renders it: `number`/`slider` are for `int` (`slider`
     * requires `min` and `max`); `select` is for `string` and needs `options`.
     */
    control: z.enum(["number", "slider", "select"]).optional(),
    /** Choices of a `select` setting; `default` must match one of their values. */
    options: z.array(settingOptionSchema).min(1).optional(),
    is_public: z.boolean(),
    is_secret: z.boolean(),
    mcp_access: z.enum(["none", "read", "write"]),
    sort_order: z.number().int().min(0),
  })
  .strict()
  .refine((setting) => !(setting.is_secret && setting.default !== undefined), {
    message: "a secret setting cannot declare a default in the public manifest",
  })
  .refine((setting) => !(setting.is_secret && setting.is_public), {
    message: "a secret setting cannot be public",
  })
  .superRefine((setting, ctx) => {
    const numeric =
      setting.min !== undefined ||
      setting.max !== undefined ||
      setting.step !== undefined ||
      setting.control === "number" ||
      setting.control === "slider";
    if (numeric && setting.type !== "int") {
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "only an int setting declares min, max, step or a number/slider control",
      });
    } else if (setting.type === "int") {
      if (setting.min !== undefined && setting.max !== undefined && setting.min > setting.max) {
        ctx.addIssue({ code: "custom", path: ["min"], message: "min cannot be greater than max" });
      }
      if (setting.control === "slider" && (setting.min === undefined || setting.max === undefined)) {
        ctx.addIssue({
          code: "custom",
          path: ["control"],
          message: "a slider needs min and max",
        });
      }
      if (setting.default !== undefined && setting.default !== null) {
        if (!Number.isInteger(setting.default)) {
          ctx.addIssue({ code: "custom", path: ["default"], message: "default is not an integer" });
        } else {
          const value = setting.default as number;
          if (setting.min !== undefined && value < setting.min) {
            ctx.addIssue({ code: "custom", path: ["default"], message: "default is below min" });
          }
          if (setting.max !== undefined && value > setting.max) {
            ctx.addIssue({ code: "custom", path: ["default"], message: "default is above max" });
          }
          if (setting.step !== undefined && (value - (setting.min ?? 0)) % setting.step !== 0) {
            ctx.addIssue({ code: "custom", path: ["default"], message: "default is off the step" });
          }
        }
      }
    }
    if (setting.control === "select" && setting.type !== "string") {
      ctx.addIssue({
        code: "custom",
        path: ["type"],
        message: "only a string setting supports a select control",
      });
    }
    if (setting.control === "select" && setting.options === undefined) {
      ctx.addIssue({ code: "custom", path: ["control"], message: "a select needs options" });
    }
    if (setting.options !== undefined && setting.control !== "select") {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: "options are only allowed on a select control",
      });
    }
    if (setting.options !== undefined) {
      const values = setting.options.map((option) => option.value);
      if (new Set(values).size !== values.length) {
        ctx.addIssue({
          code: "custom",
          path: ["options"],
          message: "duplicate option value",
        });
      }
      if (
        setting.control === "select" &&
        setting.type === "string" &&
        setting.default !== undefined &&
        (typeof setting.default !== "string" || !values.includes(setting.default))
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["default"],
          message: "default must match an option value",
        });
      }
    }
  });

const settingsCategorySchema = z
  .object({
    category: z.string().regex(SNAKE),
    label: z.string().trim().min(1),
    icon: z.string().trim().min(1).optional(),
    sort_order: z.number().int().min(0),
    settings: z.array(settingSchema),
  })
  .strict();

const mcpToolSchema = z
  .object({
    name: z.string().regex(FUNCTION_NAME),
    kind: z.enum(["read", "write"]),
    description: z.string().trim().min(1),
    scopes: z.array(z.string().regex(SCOPE)).min(1),
    /**
     * Who the tool is for (module-system §7.1). The admin plane is served apart
     * and requires a role; a module tool is `user` until it says otherwise.
     */
    audience: z.enum(MCP_TOOL_AUDIENCES).default("user"),
    /**
     * `default` is part of the module's curated catalogue; `optional` stays
     * declared but is discovered with its schema instead of filling the
     * model's context.
     */
    exposure: z.enum(MCP_TOOL_EXPOSURES).default("default"),
    /**
     * Real questions the tool answers: documentation for `tools/list` and a
     * corpus for tests. An absent list and `[]` both mean "none declared"; a
     * declared example cannot be blank. `[]` stays valid on purpose: a parsed
     * manifest carries the default, and revalidating it must not fail, because
     * the installer, the upgrade and the catalogue generator validate again
     * what they stored.
     */
    examples: z.array(z.string().trim()).default([]),
  })
  .strict()
  .superRefine((tool, ctx) => {
    if (tool.examples.some((example) => example.trim().length === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["examples"],
        message: "an example cannot be blank",
      });
    }
  });

/** The module-level MCP block: what `list_modules` shows to pick a module. */
const mcpModuleSchema = z
  .object({
    description: z.string().trim().min(1),
    questions: z.array(z.string().trim().min(1)).min(1),
  })
  .strict();

const channelSchema = z
  .object({
    pattern: z.string().regex(CHANNEL_PATTERN),
    members_fn: z.string().regex(FUNCTION_NAME),
  })
  .strict();

const eventSchema = z
  .object({
    type: z.string().regex(/^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/),
    target: z.string().min(1),
    notify: z.array(z.enum(["push"])).optional(),
  })
  .strict();

const adminPageSchema = z
  .object({
    route: z.string().regex(ROUTE),
    label: z.string().trim().min(1),
    icon: z.string().trim().min(1),
    group: z.literal("module"),
    role: z.enum(["admin", "super_admin"]),
  })
  .strict();

/**
 * A screen the module offers inside the app's Administration section (D1 of the
 * sprint 21 spec). `title` is the English source text, translated by the
 * module's own `locales/<locale>.json`; `api_route` is the endpoint behind the
 * screen, relative to this instance (never an absolute URL).
 */
export const adminScreenSchema = z
  .object({
    key: z.string().regex(SNAKE),
    title: z.string().trim().min(1),
    api_route: z
      .string()
      .regex(/^\/api\/v1\/[a-z0-9][a-z0-9/_-]*$/)
      .optional(),
  })
  .strict();

const dashboardWidgetSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_]*$/),
    type: z.enum(["summary", "metric", "list"]),
    surface: z.enum(["app", "panel"]),
    title: z.string().trim().min(1),
    icon: z.string().trim().min(1),
    order: z.number().int().min(0),
    /** Function in the module schema: `(user_id uuid) returns jsonb`. */
    data_fn: z.string().regex(FUNCTION_NAME),
  })
  .strict();

const demoHooksSchema = z
  .object({
    seed_fn: z.string().regex(FUNCTION_NAME),
    clear_fn: z.string().regex(FUNCTION_NAME),
  })
  .strict();

const appActionSchema = z
  .object({
    key: z.string().regex(SNAKE),
    label: z.string().trim().min(1),
    icon: z.string().trim().min(1),
    screen: z.string().regex(/^[a-z][a-z0-9_]*$/),
  })
  .strict();

const moduleJobSchema = z
  .object({
    key: z.string().regex(SNAKE),
    schedule: z
      .string()
      .trim()
      .refine(isValidCron, { message: "schedule must be a 5-field cron expression" }),
    fn: z.string().regex(FUNCTION_NAME),
    timeout_seconds: z.number().int().min(1).max(300).default(30),
  })
  .strict();

const moduleRequirementSchema = z
  .object({
    key: z.string().regex(MODULE_KEY),
    version: z.string().regex(/^[0-9]+\.[0-9]+\.[0-9]+$/),
  })
  .strict();

const docsSchema = z
  .object({
    readme: z.string().regex(RELATIVE_FILE),
    api: z.string().regex(RELATIVE_FILE).optional(),
    mcp: z.string().regex(RELATIVE_FILE).optional(),
    settings: z.string().regex(RELATIVE_FILE).optional(),
    events: z.string().regex(RELATIVE_FILE).optional(),
  })
  .strict();

export const manifestSchema = z
  .object({
    key: z.string().regex(MODULE_KEY),
    name: z.string().trim().min(1),
    branding: z
      .object({
        description: z.string().trim().min(1),
        icon: z.string().regex(/^assets\/.+\.svg$/),
        color: z.enum(MODULE_COLORS),
      })
      .strict(),
    version: z.string().regex(SEMVER),
    contract: z.number().int().min(1),
    is_public: z.boolean(),
    migrations: z.array(migrationSchema).default([]),
    settings: z.array(settingsCategorySchema).default([]),
    i18n: z.array(z.enum(MODULE_LOCALES)),
    scopes: z.array(z.string().regex(SCOPE)).default([]),
    mcp: mcpModuleSchema.optional(),
    mcp_tools: z.array(mcpToolSchema).default([]),
    channels: z.array(channelSchema).default([]),
    events: z.array(eventSchema).default([]),
    hooks: z.record(z.string(), z.string().regex(FUNCTION_NAME)).default({}),
    admin_pages: z.array(adminPageSchema).default([]),
    admin_screens: z.array(adminScreenSchema).default([]),
    dashboard_widgets: z.array(dashboardWidgetSchema).default([]),
    demo: demoHooksSchema.optional(),
    app: z
      .object({ visible: z.boolean() })
      .strict()
      .default({ visible: true }),
    requires: z.array(moduleRequirementSchema).default([]),
    jobs: z.array(moduleJobSchema).default([]),
    app_actions: z.array(appActionSchema).default([]),
    docs: docsSchema,
  })
  .strict()
  .superRefine((manifest, ctx) => {
    if (RESERVED_MODULE_KEYS.has(manifest.key)) {
      ctx.addIssue({ code: "custom", path: ["key"], message: "reserved module key" });
    }
    const versions = manifest.migrations.map((migration) => migration.version);
    if (new Set(versions).size !== versions.length) {
      ctx.addIssue({ code: "custom", path: ["migrations"], message: "duplicate migration version" });
    }
    for (const category of manifest.settings) {
      const expected = manifest.key.replace(/-/g, "_");
      if (category.category !== expected) {
        ctx.addIssue({
          code: "custom",
          path: ["settings", category.category],
          message: "settings category must be snake_case(key)",
        });
      }
      const keys = category.settings.map((setting) => setting.key);
      if (new Set(keys).size !== keys.length) {
        ctx.addIssue({
          code: "custom",
          path: ["settings", category.category],
          message: "duplicate setting key",
        });
      }
    }
    const scopes = new Set(manifest.scopes);
    for (const tool of manifest.mcp_tools) {
      for (const scope of tool.scopes) {
        if (!scopes.has(scope)) {
          ctx.addIssue({
            code: "custom",
            path: ["mcp_tools", tool.name],
            message: `tool scope ${scope} is not declared in scopes`,
          });
        }
      }
      // A read tool that demands a write scope hides a read from a read-only
      // caller. The audited exceptions live in one exported list with their
      // reason, so a new one is a reviewed decision instead of a quiet pass.
      if (
        tool.kind === "read" &&
        tool.scopes.some((scope) => isWriteScope(scope)) &&
        !WRITE_SCOPED_READ_EXCEPTIONS[`${manifest.key}/${tool.name}`]
      ) {
        ctx.addIssue({
          code: "custom",
          path: ["mcp_tools", tool.name],
          message:
            "a read tool cannot require a write scope; lower its scope or document the exception in WRITE_SCOPED_READ_EXCEPTIONS",
        });
      }
    }
    const toolNames = manifest.mcp_tools.map((tool) => tool.name);
    if (new Set(toolNames).size !== toolNames.length) {
      ctx.addIssue({ code: "custom", path: ["mcp_tools"], message: "duplicate tool name" });
    }
    const channelPatterns = new Set(manifest.channels.map((channel) => channel.pattern));
    for (const event of manifest.events) {
      if (event.target.startsWith("channel:")) {
        const pattern = event.target.slice("channel:".length);
        if (!channelPatterns.has(pattern)) {
          ctx.addIssue({
            code: "custom",
            path: ["events", event.type],
            message: "channel target has no declared channel pattern",
          });
        }
      }
    }
    for (const requirement of manifest.requires) {
      if (requirement.key === manifest.key) {
        ctx.addIssue({
          code: "custom",
          path: ["requires", requirement.key],
          message: "a module cannot require itself",
        });
      }
    }
    const requiredKeys = manifest.requires.map((requirement) => requirement.key);
    if (new Set(requiredKeys).size !== requiredKeys.length) {
      ctx.addIssue({ code: "custom", path: ["requires"], message: "duplicate requirement" });
    }
    if (manifest.app_actions.length > 0 && !manifest.app.visible) {
      ctx.addIssue({
        code: "custom",
        path: ["app_actions"],
        message: "a background module (app.visible: false) cannot declare app actions",
      });
    }
    const actionKeys = manifest.app_actions.map((action) => action.key);
    if (new Set(actionKeys).size !== actionKeys.length) {
      ctx.addIssue({ code: "custom", path: ["app_actions"], message: "duplicate app action key" });
    }
    const jobKeys = manifest.jobs.map((job) => job.key);
    if (new Set(jobKeys).size !== jobKeys.length) {
      ctx.addIssue({ code: "custom", path: ["jobs"], message: "duplicate job key" });
    }
    const widgetKeys = manifest.dashboard_widgets.map((widget) => widget.key);
    if (new Set(widgetKeys).size !== widgetKeys.length) {
      ctx.addIssue({
        code: "custom",
        path: ["dashboard_widgets"],
        message: "duplicate widget key",
      });
    }
    const routes = manifest.admin_pages.map((page) => page.route);
    if (new Set(routes).size !== routes.length) {
      ctx.addIssue({ code: "custom", path: ["admin_pages"], message: "duplicate admin route" });
    }
    const screenKeys = manifest.admin_screens.map((screen) => screen.key);
    if (new Set(screenKeys).size !== screenKeys.length) {
      ctx.addIssue({
        code: "custom",
        path: ["admin_screens"],
        message: "duplicate admin screen key",
      });
    }
    for (const page of manifest.admin_pages) {
      if (RESERVED_ROUTES.has(page.route)) {
        ctx.addIssue({
          code: "custom",
          path: ["admin_pages", page.route],
          message: "reserved admin route",
        });
      }
    }
    if (!manifest.i18n.includes("en")) {
      ctx.addIssue({ code: "custom", path: ["i18n"], message: "i18n must include en" });
    }
    // Documentation is mandatory by capability (module-system spec §3/§6).
    if (!manifest.docs.readme) {
      ctx.addIssue({ code: "custom", path: ["docs", "readme"], message: "readme is required" });
    }
    if (manifest.scopes.length > 0 && !manifest.docs.api) {
      ctx.addIssue({ code: "custom", path: ["docs", "api"], message: "api docs are required" });
    }
    if (manifest.mcp_tools.length > 0 && !manifest.docs.mcp) {
      ctx.addIssue({ code: "custom", path: ["docs", "mcp"], message: "mcp docs are required" });
    }
    if (manifest.settings.length > 0 && !manifest.docs.settings) {
      ctx.addIssue({ code: "custom", path: ["docs", "settings"], message: "settings docs are required" });
    }
    if (
      (manifest.events.length > 0 || manifest.channels.length > 0) &&
      !manifest.docs.events
    ) {
      ctx.addIssue({ code: "custom", path: ["docs", "events"], message: "events docs are required" });
    }
  });

export type ModuleManifest = z.infer<typeof manifestSchema>;

/** One administration screen a module offers to the app (manifest 1.1.0). */
export type ModuleAdminScreen = z.infer<typeof adminScreenSchema>;

export function sha256(value: string): string {
  return `sha256:${createHash("sha256").update(value).digest("hex")}`;
}

export function manifestDigest(manifest: ModuleManifest): string {
  return sha256(JSON.stringify(manifest));
}

/**
 * Defence in depth for module DDL (module-system spec §5). The installer runs
 * it as a restricted, non-superuser role scoped to `module_<key>`; this check
 * rejects obvious escapes before the engine sees them.
 */
export function assertSafeModuleSql(sql: string, moduleKey: string): void {
  const schema = `module_${moduleKey.replace(/-/g, "_")}`;
  // Two audited public references are allowed: the identity helper the Core
  // exposes for RLS, and `profiles` as a foreign-key target (never as a read).
  // Everything else in `public` stays forbidden.
  const audited = sql
    .replace(/public\s*\.\s*core_current_user_id\s*\(/gi, "core_current_user_id(")
    .replace(/references\s+public\s*\.\s*profiles\s*\(/gi, "references profiles(");
  const forbiddenSchema = /\b(auth|storage|realtime|extensions|vault|pg_catalog|information_schema|supabase_migrations)\s*\./i;
  if (forbiddenSchema.test(audited)) throw new Error(`module SQL may not reference reserved schemas (${schema})`);
  if (/\bpublic\s*\./i.test(audited)) throw new Error("module SQL may not reference the public schema");
  // A module may only touch its own schema, never another module's.
  for (const match of sql.matchAll(/\bmodule_([a-z0-9_]+)\s*\./gi)) {
    if (`module_${match[1]}` !== schema) throw new Error("module SQL may not reference another module schema");
  }

  const forbiddenKeywords = [
    /\bcreate\s+(or\s+replace\s+)?(role|database|extension|schema)\b/i,
    /\balter\s+(role|database|system)\b/i,
    /\bdrop\s+schema\b/i,
    /\bgrant\b/i,
    /\brevoke\b/i,
    /\b(set|reset)\s+(local\s+|session\s+)?role\b/i,
    /\bset\s+(local\s+|session\s+)?search_path\b/i,
    /\bcopy\b/i,
    /\btruncate\s+public\b/i,
    // A bare `DO` block is forbidden; `ON CONFLICT ... DO NOTHING/UPDATE` is plain SQL.
    /\bdo\b(?!\s+(?:nothing|update)\b)/i,
    /\bexecute\b/i,
    /\bsecurity\s+definer\b/i,
  ];
  for (const pattern of forbiddenKeywords) {
    if (pattern.test(sql)) throw new Error("module SQL contains a forbidden statement");
  }
}

export function validateManifest(value: unknown): ModuleManifest {
  const parsed = manifestSchema.safeParse(value);
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Invalid module manifest", parsed.error.flatten());
  }
  return parsed.data;
}
