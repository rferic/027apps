/**
 * The administration catalogue `/mcp/admin` publishes.
 *
 * One entry per tool, in one file, because administration is not a module: it
 * ships with Core, so it is declared here instead of in a package manifest. The
 * rule each entry follows (ADR 0011 §4.1) is "one tool, one use case, zero new
 * rules":
 *
 * 1. it requires the same scope its `/api/v1` operation requires, checked with
 *    the same `effectiveScopes` the door's guard uses;
 * 2. it validates with the same zod the API layer exports (`moduleUpdateSchema`,
 *    `createInvitationSchema`, …), composed with the tool's target argument;
 * 3. it calls the same domain function the route calls (`updateModule`,
 *    `createInvitation`, …), never SQL of its own;
 * 4. it is published only to a caller that may run it (`adminToolsFor`).
 *
 * `reuses` is documentation the contract test holds to the generated OpenAPI
 * document, so a tool cannot ask for another scope than the operation it claims
 * to reuse. The dispatcher (`../server.ts`) audits every call and makes every
 * write idempotent; nothing of that lives here.
 */

import { z, type ZodType } from "zod";
import type { AdminActionStore } from "../../api/admin-actions";
import { pageParams } from "../../api/pagination";
import type { Caller } from "../../api/types";
import { effectiveScopes } from "../../auth/guard";
import { DomainError } from "../../errors";
import {
  approveInvitationRequest,
  listInvitationRequests,
  rejectInvitationRequest,
} from "../../invitations/requests";
import {
  createInvitationSchema,
  deliverInvitation,
  invitationListFiltersSchema,
  invitationRequestListFiltersSchema,
  type InvitationsMailer,
} from "../../invitations/api";
import {
  createInvitation,
  listInvitations,
  revokeInvitation,
  type InvitationsDeps,
} from "../../invitations/service";
import { instanceStatus } from "../../instance/api";
import { maintenanceStatus, type MaintenanceDeps } from "../../maintenance/service";
import { moduleListFiltersSchema, moduleUpdateSchema, reorderModulesSchema } from "../../modules/api";
import {
  activateModule,
  callerLocale,
  deactivateModule,
  getModule,
  grantUserModule,
  installModule,
  isModuleLocale,
  listModules,
  revokeUserModule,
  reorderModules,
  updateModule,
  type ModuleLocale,
  type ModulesDeps,
} from "../../modules/service";
import { readAllSettings, type SettingsDeps } from "../../settings/service";
import { getUser, listUsers, type UsersDeps } from "../../users/service";

/** The role a tool needs. `admin` is the default; `super_admin` is the exception. */
export type AdminToolRole = "admin" | "super_admin";

/** Everything a tool's `run` may reach: the same ports its route uses. */
export interface AdminToolDeps {
  readonly modules: ModulesDeps;
  /** Loads the packaged manifest by module key, or `null` when it does not exist. */
  readonly manifest: (key: string) => Promise<unknown | null>;
  readonly invitations: InvitationsDeps;
  /** Sends the invitation email; the admin tool never returns the token. */
  readonly mailer?: InvitationsMailer;
  readonly users: UsersDeps;
  readonly settings: SettingsDeps;
  readonly maintenance: MaintenanceDeps;
  /** Deployed Core version, for `admin_instance_status`. */
  readonly version: string;
  /** The audit trail every call claims a row in. */
  readonly actions: AdminActionStore;
}

/** What one `run` receives: who called, the correlation id and the ports. */
export interface AdminToolContext {
  readonly caller: Caller;
  readonly requestId: string;
  readonly deps: AdminToolDeps;
}

/** One tool of the administration plane. */
export interface AdminToolSpec {
  /** `<subject>_<verb>`; the name the agent calls and `tools/list` publishes. */
  readonly name: string;
  readonly kind: "read" | "write";
  /** English: it is what the agent reads before deciding. */
  readonly description: string;
  /** The `/api/v1` operation it reuses; held to the OpenAPI document by a test. */
  readonly reuses: { readonly method: "get" | "post" | "patch" | "delete"; readonly path: string };
  /** The scope the operation requires; `null` when the operation requires none. */
  readonly scope: string | null;
  readonly role: AdminToolRole;
  /** Stable `<resource>.<verb>` code the audit row carries. */
  readonly action: string;
  /** `target_kind` of the audit row, when the tool acts on a named thing. */
  readonly targetKind?: string;
  /** Ids the audit row records; `null` when the call names no target. */
  readonly targetOf?: (args: Record<string, unknown>) => string | null;
  /** The target an id-less call creates, read from its answer at completion. */
  readonly resultTarget?: (result: Record<string, unknown>) => string | null;
  /** The protocol's `destructiveHint`. */
  readonly destructive?: boolean;
  /** The zod the agent's arguments are validated with, published in `tools/list`. */
  readonly schema: ZodType;
  run(args: Record<string, unknown>, context: AdminToolContext): Promise<Record<string, unknown>>;
}

const MODULE_KEY = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** A module key, validated before any use case sees it. */
const moduleKeySchema = z.string().regex(MODULE_KEY, "not a module key");

/** `limit`/`offset`, clamped by the same `pageParams` every list route uses. */
const limitSchema = z.number().int().optional();
const offsetSchema = z.number().int().optional();

function pageOf(args: { limit?: number; offset?: number }): { limit: number; offset: number } {
  const search = new URLSearchParams();
  if (args.limit !== undefined) search.set("limit", String(args.limit));
  if (args.offset !== undefined) search.set("offset", String(args.offset));
  return pageParams(search);
}

/**
 * The language a name is resolved for: the argument when it names one of the
 * nine, otherwise the caller's profile language (a service key has none, so
 * `en`). Same rule as `?locale=` on the REST route.
 */
async function localeOf(
  deps: AdminToolDeps,
  caller: Caller,
  requested: unknown,
): Promise<ModuleLocale> {
  if (isModuleLocale(requested)) return requested;
  return callerLocale(deps.modules, caller);
}

/** The packaged manifest of one module, never a manifest the caller sent. */
async function packagedManifest(deps: AdminToolDeps, key: string): Promise<unknown> {
  const manifest = await deps.manifest(key);
  if (!manifest) throw new DomainError("not_found");
  return manifest;
}

function targetId(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

/**
 * The list reads share one answer shape: the page plus `limit`/`offset` echoing
 * the page that was served, exactly like the REST route appends them.
 */
function pageResult(
  result: Record<string, unknown>,
  page: { limit: number; offset: number },
): Record<string, unknown> {
  return { ...result, limit: page.limit, offset: page.offset };
}

/** Every tool of the administration plane. `/mcp/admin` publishes a filtered view. */
export const ADMIN_TOOLS: readonly AdminToolSpec[] = [
  // ── Reads ────────────────────────────────────────────────────────────────
  {
    name: "admin_instance_status",
    kind: "read",
    description:
      "Read this instance's public status: version, whether it still needs setup, the public settings and the native auth coordinates.",
    reuses: { method: "get", path: "/instance" },
    scope: null,
    role: "admin",
    action: "instance.read",
    schema: z.object({}).strict(),
    async run(_args, { deps }) {
      return instanceStatus(deps.settings, { version: deps.version });
    },
  },
  {
    name: "admin_list_users",
    kind: "read",
    description:
      "List people: filter by free text, role, activation state, category or who invited them. Returns names and roles, never a credential.",
    reuses: { method: "get", path: "/users" },
    scope: "users:read",
    role: "admin",
    action: "user.list",
    schema: z
      .object({
        q: z.string().trim().max(100).optional(),
        role: z.enum(["super_admin", "admin", "user"]).optional(),
        state: z.enum(["active", "deactivated", "all"]).optional(),
        category: z.uuid().optional(),
        invited_by: z.uuid().optional(),
        limit: limitSchema,
        offset: offsetSchema,
      })
      .strict(),
    async run(args, { caller, deps }) {
      const page = pageOf(args as { limit?: number; offset?: number });
      const result = await listUsers(deps.users, caller, {
        ...(args.q ? { q: String(args.q) } : {}),
        ...(args.role ? { role: args.role as "super_admin" | "admin" | "user" } : {}),
        ...(args.state ? { state: args.state as "active" | "deactivated" | "all" } : {}),
        ...(args.category ? { category: String(args.category) } : {}),
        ...(args.invited_by ? { invited_by: String(args.invited_by) } : {}),
        ...page,
      });
      return pageResult(result as unknown as Record<string, unknown>, page);
    },
  },
  {
    name: "admin_get_user",
    kind: "read",
    description: "Read one person by id: display name, role, language, timezone and categories.",
    reuses: { method: "get", path: "/users/{id}" },
    scope: "users:read",
    role: "admin",
    action: "user.read",
    targetKind: "user",
    targetOf: (args) => targetId(args.user_id),
    schema: z.object({ user_id: z.uuid() }).strict(),
    async run(args, { deps }) {
      return { user: await getUser(deps.users, String(args.user_id)) };
    },
  },
  {
    name: "admin_list_modules",
    kind: "read",
    description:
      "List the instance's modules with their lifecycle state, visibility and MCP exposure, filterable by state and visibility.",
    reuses: { method: "get", path: "/modules" },
    scope: "modules:read",
    role: "admin",
    action: "module.list",
    schema: z
      .object({
        ...moduleListFiltersSchema.shape,
        locale: z.string().optional(),
        limit: limitSchema,
        offset: offsetSchema,
      })
      .strict(),
    async run(args, { caller, deps }) {
      const page = pageOf(args as { limit?: number; offset?: number });
      const result = await listModules(
        deps.modules,
        caller,
        page,
        {
          ...(args.state ? { state: args.state as "all" | "installed" | "active" | "disabled" } : {}),
          ...(args.public ? { public: args.public as "all" | "yes" | "no" } : {}),
        },
        await localeOf(deps, caller, args.locale),
      );
      return pageResult(result as unknown as Record<string, unknown>, page);
    },
  },
  {
    name: "admin_get_module",
    kind: "read",
    description:
      "Read one module by key: its state, visibility, MCP exposure and the settings it publishes.",
    reuses: { method: "get", path: "/modules/{key}" },
    scope: "modules:read",
    role: "admin",
    action: "module.read",
    targetKind: "module",
    targetOf: (args) => targetId(args.key),
    schema: z.object({ key: moduleKeySchema, locale: z.string().optional() }).strict(),
    async run(args, { caller, deps }) {
      return {
        module: await getModule(
          deps.modules,
          caller,
          String(args.key),
          await localeOf(deps, caller, args.locale),
        ),
      };
    },
  },
  {
    name: "admin_list_invitations",
    kind: "read",
    description:
      "List invitations with their status and origin. The link token is never part of an invitation: it is only delivered by email.",
    reuses: { method: "get", path: "/invitations" },
    scope: "invitations:read",
    role: "admin",
    action: "invitation.list",
    schema: z
      .object({
        ...invitationListFiltersSchema.shape,
        limit: limitSchema,
        offset: offsetSchema,
      })
      .strict(),
    async run(args, { deps }) {
      const page = pageOf(args as { limit?: number; offset?: number });
      const result = await listInvitations(deps.invitations, {
        ...page,
        ...(args.status ? { status: args.status as "pending" | "used" | "expired" | "revoked" | "all" } : {}),
        ...(args.source && args.source !== "all"
          ? { source: args.source as "admin" | "member" | "qr" }
          : {}),
      });
      return pageResult(result as unknown as Record<string, unknown>, page);
    },
  },
  {
    name: "admin_list_invitation_requests",
    kind: "read",
    description: "List the seat requests people sent, filterable by state.",
    reuses: { method: "get", path: "/invitation-requests" },
    scope: "invitations:read",
    role: "admin",
    action: "invitation_request.list",
    schema: z
      .object({
        ...invitationRequestListFiltersSchema.shape,
        limit: limitSchema,
        offset: offsetSchema,
      })
      .strict(),
    async run(args, { deps }) {
      const page = pageOf(args as { limit?: number; offset?: number });
      const result = await listInvitationRequests(deps.invitations, {
        ...page,
        ...(args.state
          ? { state: args.state as "pending" | "approved" | "rejected" | "cancelled" | "all" }
          : {}),
      });
      return pageResult(result as unknown as Record<string, unknown>, page);
    },
  },
  {
    name: "admin_list_settings",
    kind: "read",
    description:
      "Read the instance settings an agent may see: only the keys declared readable over MCP. A secret reports `configured`, never its value.",
    reuses: { method: "get", path: "/settings" },
    scope: "settings:read",
    role: "admin",
    action: "setting.list",
    schema: z.object({ category: z.string().trim().optional() }).strict(),
    async run(args, { caller, deps }) {
      const all = await readAllSettings(deps.settings, caller);
      const settings = all.filter(
        (setting) =>
          setting.mcpAccess !== "none" &&
          (args.category === undefined || setting.category === String(args.category)),
      );
      return { settings };
    },
  },
  {
    name: "admin_maintenance_status",
    kind: "read",
    description: "Read the last run of each maintenance job and the outbox counters.",
    reuses: { method: "get", path: "/maintenance/status" },
    scope: null,
    role: "super_admin",
    action: "maintenance.status",
    schema: z.object({}).strict(),
    async run(_args, { deps }) {
      return maintenanceStatus(deps.maintenance);
    },
  },

  // ── Writes ───────────────────────────────────────────────────────────────
  {
    name: "admin_update_module",
    kind: "write",
    description:
      "Change a module's visibility, MCP exposure, delegability or public names. Raising MCP exposure to read_write needs a super-admin key.",
    reuses: { method: "patch", path: "/modules/{key}" },
    scope: "modules:manage",
    role: "admin",
    action: "module.update",
    targetKind: "module",
    targetOf: (args) => targetId(args.key),
    schema: z.object({ key: moduleKeySchema, ...moduleUpdateSchema.shape }).strict(),
    async run(args, { caller, deps }) {
      const { key, ...input } = args;
      const module = await updateModule(
        deps.modules,
        caller,
        String(key),
        input as Parameters<typeof updateModule>[3],
        await localeOf(deps, caller, undefined),
      );
      return { module };
    },
  },
  {
    name: "admin_reorder_modules",
    kind: "write",
    description: "Rewrite the catalogue order; the app's home follows it. It must name every module once.",
    reuses: { method: "patch", path: "/modules/order" },
    scope: "modules:manage",
    role: "admin",
    action: "module.reorder",
    schema: reorderModulesSchema,
    async run(args, { caller, deps }) {
      return {
        modules: await reorderModules(
          deps.modules,
          caller,
          args.keys as string[],
          await localeOf(deps, caller, undefined),
        ),
      };
    },
  },
  {
    name: "admin_activate_module",
    kind: "write",
    description: "Activate an installed module so its users can open it.",
    reuses: { method: "post", path: "/modules/{key}/activate" },
    scope: "modules:manage",
    role: "admin",
    action: "module.activate",
    targetKind: "module",
    targetOf: (args) => targetId(args.key),
    schema: z.object({ key: moduleKeySchema }).strict(),
    async run(args, { caller, deps }) {
      return {
        module: await activateModule(
          deps.modules,
          caller,
          String(args.key),
          await localeOf(deps, caller, undefined),
        ),
      };
    },
  },
  {
    name: "admin_deactivate_module",
    kind: "write",
    description: "Deactivate a module: it stops appearing for its users until it is activated again.",
    reuses: { method: "post", path: "/modules/{key}/deactivate" },
    scope: "modules:manage",
    role: "admin",
    action: "module.deactivate",
    targetKind: "module",
    targetOf: (args) => targetId(args.key),
    schema: z.object({ key: moduleKeySchema }).strict(),
    async run(args, { caller, deps }) {
      return {
        module: await deactivateModule(
          deps.modules,
          caller,
          String(args.key),
          await localeOf(deps, caller, undefined),
        ),
      };
    },
  },
  {
    name: "admin_install_module",
    kind: "write",
    description:
      "Install the module package already shipped with this instance, by key. The manifest is loaded and verified server-side; a caller never sends one.",
    reuses: { method: "post", path: "/modules/{key}/install" },
    scope: "modules:manage",
    role: "admin",
    action: "module.install",
    targetKind: "module",
    targetOf: (args) => targetId(args.key),
    schema: z.object({ key: moduleKeySchema }).strict(),
    async run(args, { caller, deps }) {
      const key = String(args.key);
      return { module: await installModule(deps.modules, caller, await packagedManifest(deps, key)) };
    },
  },
  {
    name: "admin_grant_module",
    kind: "write",
    description: "Grant one person access to one module.",
    reuses: { method: "post", path: "/users/{id}/modules/{key}" },
    scope: "modules:grant",
    role: "admin",
    action: "module.grant",
    targetKind: "user",
    targetOf: (args) => targetId(args.user_id),
    schema: z.object({ user_id: z.uuid(), key: moduleKeySchema }).strict(),
    async run(args, { caller, deps }) {
      await grantUserModule(deps.modules, caller, String(args.user_id), String(args.key));
      return { user_id: args.user_id, key: args.key, granted: true };
    },
  },
  {
    name: "admin_revoke_module",
    kind: "write",
    description: "Remove one person's access to one module.",
    reuses: { method: "delete", path: "/users/{id}/modules/{key}" },
    scope: "modules:grant",
    role: "admin",
    action: "module.revoke",
    targetKind: "user",
    targetOf: (args) => targetId(args.user_id),
    schema: z.object({ user_id: z.uuid(), key: moduleKeySchema }).strict(),
    async run(args, { caller, deps }) {
      await revokeUserModule(deps.modules, caller, String(args.user_id), String(args.key));
      return { user_id: args.user_id, key: args.key, revoked: true };
    },
  },
  {
    name: "admin_create_invitation",
    kind: "write",
    description:
      "Invite a person by email. The invitation link is delivered by email only: this tool never returns the token. Inviting an admin needs a super-admin key.",
    reuses: { method: "post", path: "/invitations" },
    scope: "invitations:write",
    role: "admin",
    action: "invitation.create",
    targetKind: "invitation",
    resultTarget: (result) => {
      const invitation = result.invitation as { id?: unknown } | undefined;
      return typeof invitation?.id === "string" ? invitation.id : null;
    },
    schema: createInvitationSchema.omit({ delivery: true }),
    async run(args, { caller, deps }) {
      const created = await createInvitation(
        deps.invitations,
        caller,
        args as unknown as Parameters<typeof createInvitation>[2],
      );
      const email = await deliverInvitation(
        deps.invitations,
        deps.mailer,
        created.invitation,
        created.token,
        "email",
      );
      // The token is dropped here, before the answer exists and therefore
      // before idempotency stores it: an agent context never holds a link.
      return { invitation: created.invitation, email, account_exists: created.account_exists };
    },
  },
  {
    name: "admin_revoke_invitation",
    kind: "write",
    description: "Revoke a pending invitation; the link stops working at once.",
    reuses: { method: "delete", path: "/invitations/{id}" },
    scope: "invitations:write",
    role: "admin",
    action: "invitation.revoke",
    targetKind: "invitation",
    targetOf: (args) => targetId(args.invitation_id),
    schema: z.object({ invitation_id: z.uuid() }).strict(),
    async run(args, { deps }) {
      await revokeInvitation(deps.invitations, String(args.invitation_id));
      return { invitation_id: args.invitation_id, revoked: true };
    },
  },
  {
    name: "admin_approve_invitation_request",
    kind: "write",
    description: "Approve a person's seat request with the number of seats granted.",
    reuses: { method: "post", path: "/invitation-requests/{id}/approve" },
    scope: "invitations:write",
    role: "admin",
    action: "invitation_request.approve",
    targetKind: "invitation_request",
    targetOf: (args) => targetId(args.request_id),
    schema: z.object({ request_id: z.uuid(), amount: z.number().int().min(1).max(100) }).strict(),
    async run(args, { caller, deps }) {
      return {
        request: await approveInvitationRequest(
          deps.invitations,
          caller,
          String(args.request_id),
          Number(args.amount),
        ),
      };
    },
  },
  {
    name: "admin_reject_invitation_request",
    kind: "write",
    description: "Reject a person's seat request, with an optional reason.",
    reuses: { method: "post", path: "/invitation-requests/{id}/reject" },
    scope: "invitations:write",
    role: "admin",
    action: "invitation_request.reject",
    targetKind: "invitation_request",
    targetOf: (args) => targetId(args.request_id),
    schema: z.object({ request_id: z.uuid(), reason: z.string().trim().max(280).optional() }).strict(),
    async run(args, { caller, deps }) {
      return {
        request: await rejectInvitationRequest(
          deps.invitations,
          caller,
          String(args.request_id),
          args.reason === undefined ? undefined : String(args.reason),
        ),
      };
    },
  },
];

/** The tools one caller may run: its role, then its effective scopes. */
export function adminToolsFor(caller: Caller): readonly AdminToolSpec[] {
  // The plane is instance administration: a service key with a role, never a
  // delegated key or an OAuth token, whatever scopes or role cap it carries.
  if (caller.kind !== "service") return [];
  const scopes = effectiveScopes(caller);
  const superAdmin = caller.roleCap === "super_admin";
  return ADMIN_TOOLS.filter(
    (tool) =>
      (tool.role === "admin" || superAdmin) && (tool.scope === null || scopes.includes(tool.scope)),
  );
}

/**
 * The spec of one published tool, or `undefined` when this caller may not run
 * it. `undefined` answers exactly like an unknown tool: the plane never
 * confirms that a tool it hides exists.
 */
export function adminTool(caller: Caller, name: string): AdminToolSpec | undefined {
  return adminToolsFor(caller).find((tool) => tool.name === name);
}

/** Every declared tool by name, whatever the caller's scopes: the audit door. */
export function adminSpec(name: string): AdminToolSpec | undefined {
  return ADMIN_TOOLS.find((tool) => tool.name === name);
}

/**
 * The catalogue as committed to the repository: the memory that makes renaming
 * or removing a published tool a deliberate act instead of an accident. The
 * test compares it to `docs/mcp/admin-catalogue.snapshot.json`.
 */
export interface AdminCatalogueSnapshot {
  version: 1;
  tools: Array<{
    name: string;
    kind: "read" | "write";
    scope: string | null;
    role: AdminToolRole;
    destructive: boolean;
    action: string;
  }>;
}

export function adminCatalogueSnapshot(): AdminCatalogueSnapshot {
  return {
    version: 1,
    tools: [...ADMIN_TOOLS]
      .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      .map((tool) => ({
        name: tool.name,
        kind: tool.kind,
        scope: tool.scope,
        role: tool.role,
        destructive: tool.destructive === true,
        action: tool.action,
      })),
  };
}

export function serializeAdminCatalogue(
  snapshot: AdminCatalogueSnapshot = adminCatalogueSnapshot(),
): string {
  return `${JSON.stringify(snapshot, null, 2)}\n`;
}
