import { z, type ZodType } from "zod";
import { DOMAIN_ERROR_CODES, type ErrorEnvelope } from "../errors";
import type { UserView } from "../users/service";
import type { CategoryDetail, CategoryMember, CategoryView } from "../user-categories/service";
import type { InvitationDetail, InvitationView, RedeemResult } from "../invitations/service";
import { EMAIL_LOCALES } from "../email/types";
import type { ApiKeyView } from "../api-keys/service";
import type { DeviceView } from "../devices/service";
import type {
  ModuleDetail,
  ModuleGrants,
  ModulePackageView,
  ModuleSettingView,
  ModuleView,
} from "../modules/service";
import type { ModuleAdminScreen } from "../modules/manifest";
import type { JobRunResult } from "../modules/jobs";
import type { DashboardWidget } from "../modules/widgets";
import type { DemoStatus } from "../demo/service";
import type { SettingView } from "../settings/service";
import { AI_PROVIDER_IDS, type AiConnectorView } from "../ai/connectors";
import type { DailyCharge, ProviderMetric } from "../provider/adapter";
import type { ProviderConsumptionView } from "../provider/usage";
import type { AiModelCatalog, AiModelOption } from "../ai/models";
import type { AiUsageReport } from "../ai/usage-report";
import type { SettingCategoryMeta } from "../settings/catalog";
import type { CurrencyView } from "../currencies/service";
import type { MaintenanceResult } from "../maintenance/service";
import type { EnvironmentReport } from "../setup/environment";

/**
 * Named JSON Schemas for the OpenAPI document. Each one is tied to the service
 * view type with `satisfies`, so a response field that changes in the service
 * breaks the typecheck instead of drifting out of the published contract.
 */

const componentNames = new WeakMap<ZodType, string>();
const components: Array<{ name: string; schema: ZodType }> = [];
const componentOverrides = new Map<string, Record<string, unknown>>();

/** Registers `schema` under `name` for `components.schemas` and returns it unchanged. */
export function component<T extends ZodType>(name: string, schema: T): T {
  const existing = componentNames.get(schema);
  if (existing && existing !== name) {
    throw new Error(`Schema already registered as ${existing}`);
  }
  componentNames.set(schema, name);
  if (!existing) components.push({ name, schema });
  return schema;
}

/** Component name for `schema`, or `null` when it is used inline only. */
export function componentName(schema: ZodType): string | null {
  return componentNames.get(schema) ?? null;
}

/** Every registered component, in name order (deterministic output). */
export function namedComponents(): ReadonlyArray<{ name: string; schema: ZodType }> {
  return [...components].sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Adds JSON Schema keywords that zod cannot express after a refinement (for
 * example `minProperties` for a "not empty" object). The patch is merged into
 * the emitted component, so the published contract keeps the runtime rule.
 */
export function overrideComponent(name: string, patch: Record<string, unknown>): void {
  componentOverrides.set(name, { ...(componentOverrides.get(name) ?? {}), ...patch });
}

/** JSON Schema patch for a component, or `undefined` when there is none. */
export function componentOverride(name: string): Record<string, unknown> | undefined {
  return componentOverrides.get(name);
}

const isoDate = z.iso.datetime();
const nullableDate = isoDate.nullable();
const role = z.enum(["super_admin", "admin", "user"]);

export const userCategoryRefSchema = component(
  "UserCategoryRef",
  z
    .object({
      id: z.uuid(),
      name: z.string(),
    })
    .strict(),
);

export const userSchema = component(
  "User",
  z
    .object({
      id: z.uuid(),
      display_name: z.string(),
      locale: z.string(),
      timezone: z.string(),
      theme: z.enum(["system", "light", "dark"]),
      role,
      invitation_level: z.number().int().nullable(),
      created_at: isoDate,
      deactivated_at: nullableDate,
      categories: z.array(userCategoryRefSchema),
    })
    .strict() satisfies z.ZodType<UserView>,
);

export const userListSchema = component(
  "UserList",
  z
    .object({
      users: z.array(userSchema),
      total: z.number().int(),
      active_total: z.number().int(),
      limit: z.number().int(),
      offset: z.number().int(),
    })
    .strict(),
);

/** Query contract shared by every paginated list endpoint. */
export const paginationQuerySchema = z.object({
  limit: z.number().int().min(1).max(100).optional().describe("Page size (1..100, default 20)."),
  offset: z.number().int().min(0).optional().describe("Rows to skip (default 0)."),
});

export const usersQuerySchema = paginationQuerySchema.extend({
  q: z.string().max(100).optional().describe("Filter by name or email."),
  role: z
    .enum(["super_admin", "admin", "user"])
    .optional()
    .describe("Filter by role."),
  state: z
    .enum(["active", "deactivated", "all"])
    .optional()
    .describe("Filter by activation state; omitted means active, all removes the filter."),
  category: z
    .uuid()
    .optional()
    .describe("Only members of this category id; the total reflects the filter."),
  invited_by: z
    .uuid()
    .optional()
    .describe("Only the direct invitees of this profile; the total reflects the filter."),
});

/**
 * Language the module `name` is resolved for. An unknown value falls back to
 * the caller's profile language instead of failing: the language is
 * presentational, not part of the contract.
 */
export const moduleLocaleQuery = z.object({
  locale: z
    .enum(["en", "es", "ca", "it", "fr", "de", "pt", "gl", "eu"])
    .optional()
    .describe("Language the module names are resolved for; omitted uses the caller's profile."),
});

export const modulesQuerySchema = paginationQuerySchema.extend({
  state: z
    .enum(["all", "installed", "active", "disabled"])
    .optional()
    .describe("Filter by lifecycle state; omitted or all removes the filter. total reflects it."),
  public: z
    .enum(["all", "yes", "no"])
    .optional()
    .describe("Filter by public visibility; omitted or all removes the filter. total reflects it."),
  ...moduleLocaleQuery.shape,
});

export const invitationsQuerySchema = paginationQuerySchema.extend({
  status: z
    .enum(["pending", "used", "expired", "revoked", "all"])
    .optional()
    .describe("Filter by derived status; omitted or all removes the filter. total reflects it."),
  source: z
    .enum(["admin", "member", "qr"])
    .optional()
    .describe("Filter by origin; omitted removes the filter. total reflects it."),
});

export const invitationRequestsQuerySchema = paginationQuerySchema.extend({
  state: z
    .enum(["pending", "approved", "rejected", "cancelled", "all"])
    .optional()
    .describe("Filter by request state; omitted or all removes the filter. total reflects it."),
});

export const apiKeysQuerySchema = paginationQuerySchema.extend({
  kind: z
    .enum(["all", "service", "delegated"])
    .optional()
    .describe("Filter by key kind; omitted or all removes the filter. total reflects it."),
  user: z
    .uuid()
    .optional()
    .describe(
      "Owner of delegated keys (super_admin only); rejected together with kind=service.",
    ),
  state: z
    .enum(["all", "active", "revoked", "expired"])
    .optional()
    .describe(
      "Filter by derived state; omitted or all removes the filter. A revoked key never counts as expired. total reflects it.",
    ),
});

export const userResponseSchema = component(
  "UserResponse",
  z.object({ user: userSchema }).strict(),
);

export const userModuleSchema = component(
  "UserModule",
  z.object({ key: z.string(), name: z.string() }).strict(),
);

export const userModulesResponseSchema = component(
  "UserModulesResponse",
  z.object({ modules: z.array(userModuleSchema) }).strict(),
);

export const categoryMemberSchema = component(
  "CategoryMember",
  z
    .object({ id: z.uuid(), display_name: z.string(), role: z.string() })
    .strict() satisfies z.ZodType<CategoryMember>,
);

export const categorySchema = component(
  "Category",
  z
    .object({
      id: z.uuid(),
      name: z.string(),
      slug: z.string(),
      created_at: isoDate,
      member_count: z.number().int(),
      modules: z.array(z.string()),
    })
    .strict() satisfies z.ZodType<CategoryView>,
);

export const categoryDetailSchema = component(
  "CategoryDetail",
  categorySchema
    .extend({ members: z.array(categoryMemberSchema) })
    .strict() satisfies z.ZodType<CategoryDetail>,
);

export const categoryListSchema = component(
  "CategoryList",
  z
    .object({
      categories: z.array(categorySchema),
      total: z.number().int(),
      limit: z.number().int(),
      offset: z.number().int(),
    })
    .strict(),
);

export const categoryResponseSchema = component(
  "CategoryResponse",
  z.object({ category: categorySchema }).strict(),
);

export const categoryDetailResponseSchema = component(
  "CategoryDetailResponse",
  z.object({ category: categoryDetailSchema }).strict(),
);

export const categoryModulesResponseSchema = component(
  "CategoryModulesResponse",
  z.object({ modules: z.array(z.string()) }).strict(),
);

const invitationPersonSchema = z
  .object({ id: z.uuid(), display_name: z.string() })
  .strict();

export const invitationSchema = component(
  "Invitation",
  z
    .object({
      id: z.uuid(),
      email: z.email().nullable(),
      name: z.string().nullable(),
      role: z.enum(["user", "admin"]),
      source: z.enum(["admin", "member", "qr"]),
      depth: z.number().int().nullable(),
      anonymous: z.boolean(),
      expires_in_days: z.number().int().nullable(),
      user_category_id: z.uuid().nullable(),
      modules: z.array(z.string()),
      status: z.enum(["pending", "used", "expired", "revoked"]),
      locale: z.enum(EMAIL_LOCALES),
      mode: z.enum(["sent", "failed", "not_sent"]),
      expires_at: isoDate,
      used_at: nullableDate,
      revoked_at: nullableDate,
      email_sent_at: nullableDate,
      email_failed_at: nullableDate,
      email_error: z.string().nullable(),
      created_by: invitationPersonSchema.nullable(),
      redeemed_by: invitationPersonSchema.nullable(),
      created_at: isoDate,
    })
    .strict() satisfies z.ZodType<InvitationView>,
);

export const invitationListSchema = component(
  "InvitationList",
  z
    .object({
      invitations: z.array(invitationSchema),
      total: z.number().int(),
      limit: z.number().int(),
      offset: z.number().int(),
    })
    .strict(),
);

export const invitationEmailSchema = component(
  "InvitationEmail",
  z
    .object({
      status: z.enum(["sent", "failed", "skipped"]),
      code: z.string().optional(),
    })
    .strict(),
);

export const invitationCreatedSchema = component(
  "InvitationCreated",
  z
    .object({
      invitation: invitationSchema,
      token: z.string(),
      /** The address already has an account: the email asks it to sign in. */
      account_exists: z.boolean(),
      email: invitationEmailSchema,
    })
    .strict(),
);

export const invitationDetailSchema = component(
  "InvitationDetail",
  invitationSchema
    .extend({
      created_by: invitationPersonSchema.nullable(),
    })
    .strict() satisfies z.ZodType<InvitationDetail>,
);

export const invitationDetailResponseSchema = component(
  "InvitationDetailResponse",
  z.object({ invitation: invitationDetailSchema }).strict(),
);

export const invitationResendResponseSchema = component(
  "InvitationResendResponse",
  z.object({ token: z.string(), email: invitationEmailSchema }).strict(),
);

export const invitationLinkResponseSchema = component(
  "InvitationLinkResponse",
  z.object({ token: z.string(), invitation: invitationSchema }).strict(),
);

export const redeemResultSchema = component(
  "RedeemResult",
  z
    .object({
      user: z
        .object({
          id: z.uuid(),
          email: z.email(),
          display_name: z.string(),
          role: z.enum(["super_admin", "admin", "user"]),
        })
        .strict(),
      invitation_id: z.uuid(),
    })
    .strict() satisfies z.ZodType<RedeemResult>,
);

/** Public preview of an invitation (spec §6.2). */
export const invitationPreviewSchema = component(
  "InvitationPreview",
  z
    .object({
      state: z.enum(["pending", "expired", "used"]),
      email: z.email().nullable(),
      name: z.string().nullable(),
      role: z.enum(["user", "admin"]),
      requires_identity: z.boolean(),
      role_applies: z.boolean(),
      account_exists: z.boolean(),
      locale: z.enum(EMAIL_LOCALES),
      expires_at: isoDate,
      inviter_name: z.string().nullable(),
      instance_name: z.string(),
      timezone: z.string(),
    })
    .strict(),
);

export const invitationPreviewResponseSchema = component(
  "InvitationPreviewResponse",
  z.object({ invitation: invitationPreviewSchema }).strict(),
);

export const invitationRenewResponseSchema = component(
  "InvitationRenewResponse",
  z
    .object({
      invitation: invitationSchema,
      token: z.string(),
      email: invitationEmailSchema,
    })
    .strict(),
);

export const invitationQuotaSchema = component(
  "InvitationQuota",
  z
    .object({
      level: z.number().int().nullable(),
      base: z.number().int(),
      granted: z.number().int(),
      used: z.number().int(),
      reserved: z.number().int(),
      remaining: z.number().int(),
      unlimited: z.boolean(),
    })
    .strict(),
);

export const ownInvitationSchema = component(
  "OwnInvitation",
  z
    .object({
      id: z.uuid(),
      state: z.enum(["pending", "used", "expired", "revoked"]),
      source: z.enum(["admin", "member", "qr"]),
      expires_at: isoDate,
      path: z.null(),
      redeemed_by: invitationPersonSchema.nullable(),
      created_at: isoDate,
    })
    .strict(),
);

export const ownInviteeSchema = component(
  "OwnInvitee",
  z
    .object({
      id: z.uuid(),
      display_name: z.string(),
      level: z.number().int().nullable(),
      state: z.enum(["active", "deactivated"]),
      joined_at: isoDate,
    })
    .strict(),
);

export const invitationRequesterSchema = component(
  "InvitationRequester",
  z
    .object({
      id: z.uuid(),
      display_name: z.string(),
      level: z.number().int().nullable(),
    })
    .strict(),
);

/** A quota request as the member reads it (and the admin list row's base). */
export const invitationRequestSchema = component(
  "InvitationRequest",
  z
    .object({
      id: z.uuid(),
      requester: invitationRequesterSchema,
      amount: z.number().int(),
      reason: z.string().nullable(),
      state: z.enum(["pending", "approved", "rejected", "cancelled"]),
      granted_amount: z.number().int().nullable(),
      resolution_reason: z.string().nullable(),
      resolved_by: invitationPersonSchema.nullable(),
      resolved_at: nullableDate,
      created_at: isoDate,
    })
    .strict(),
);

/** One admin-list row: the request plus the requester's live quota. */
export const invitationRequestListRowSchema = component(
  "InvitationRequestListRow",
  invitationRequestSchema.extend({ quota: invitationQuotaSchema }).strict(),
);

export const invitationRequestResponseSchema = component(
  "InvitationRequestResponse",
  z.object({ request: invitationRequestSchema }).strict(),
);

export const invitationRequestListSchema = component(
  "InvitationRequestList",
  z
    .object({
      requests: z.array(invitationRequestListRowSchema),
      total: z.number().int(),
      limit: z.number().int(),
      offset: z.number().int(),
    })
    .strict(),
);

export const invitationGrantSchema = component(
  "InvitationGrant",
  z
    .object({
      id: z.uuid(),
      user_id: z.uuid(),
      amount: z.number().int(),
      granted_by: invitationPersonSchema.nullable(),
      request_id: z.uuid().nullable(),
      reason: z.string().nullable(),
      revoked_at: nullableDate,
      created_at: isoDate,
    })
    .strict(),
);

export const invitationGrantListSchema = component(
  "InvitationGrantList",
  z.object({ grants: z.array(invitationGrantSchema) }).strict(),
);

export const invitationGrantResponseSchema = component(
  "InvitationGrantResponse",
  z.object({ grant: invitationGrantSchema }).strict(),
);

export const memberInvitationListSchema = component(
  "MemberInvitationList",
  z
    .object({
      quota: invitationQuotaSchema
        .extend({
          pending_request: z
            .object({
              id: z.uuid(),
              amount: z.number().int(),
              created_at: isoDate,
            })
            .strict()
            .nullable(),
        })
        .strict(),
      invitations: z.array(ownInvitationSchema),
      invitees: z.array(ownInviteeSchema),
      requests: z.array(invitationRequestSchema),
    })
    .strict(),
);

export const memberInvitationCreatedSchema = component(
  "MemberInvitationCreated",
  z
    .object({
      invitation: invitationSchema,
      token: z.string(),
      path: z.string(),
    })
    .strict(),
);

export const joinCodeCreatedSchema = component(
  "JoinCodeCreated",
  z
    .object({
      id: z.uuid(),
      code: z.string(),
      expires_at: isoDate,
      path: z.string(),
    })
    .strict(),
);

export const joinCodePreviewSchema = component(
  "JoinCodePreview",
  z
    .object({
      join: z
        .object({
          state: z.enum(["pending", "expired", "used"]),
          inviter_name: z.string().nullable(),
          instance_name: z.string(),
        })
        .strict(),
    })
    .strict(),
);

export const joinCodeExchangeSchema = component(
  "JoinCodeExchange",
  z
    .object({
      token: z.string(),
      path: z.string(),
    })
    .strict(),
);

export const apiKeySchema = component(
  "ApiKey",
  z
    .object({
      id: z.uuid(),
      kind: z.enum(["service", "delegated"]),
      name: z.string(),
      scopes: z.array(z.string()),
      user_id: z.uuid().nullable(),
      role_cap: z.enum(["admin", "super_admin"]).nullable(),
      prefix: z.string(),
      expires_at: nullableDate,
      revoked_at: nullableDate,
      last_used_at: nullableDate,
      created_at: isoDate,
    })
    .strict() satisfies z.ZodType<ApiKeyView>,
);

export const apiKeyListSchema = component(
  "ApiKeyList",
  z
    .object({
      api_keys: z.array(apiKeySchema),
      total: z.number().int(),
      limit: z.number().int(),
      offset: z.number().int(),
    })
    .strict(),
);

export const apiKeyResponseSchema = component(
  "ApiKeyResponse",
  z.object({ api_key: apiKeySchema }).strict(),
);

export const apiKeyCreatedSchema = component(
  "ApiKeyCreated",
  z.object({ api_key: apiKeySchema, secret: z.string() }).strict(),
);

export const deviceSchema = component(
  "Device",
  z
    .object({
      id: z.uuid(),
      user_id: z.uuid(),
      platform: z.enum(["android", "ios", "web"]),
      push_token: z.string().nullable(),
      push_enabled: z.boolean(),
      last_seen_at: isoDate,
      revoked_at: nullableDate,
      created_at: isoDate,
    })
    .strict() satisfies z.ZodType<DeviceView>,
);

/** One device's notification preferences, grouped for the app's screen. */
export const notificationPreferencesResponseSchema = component(
  "NotificationPreferences",
  z
    .object({
      device: z.object({ id: z.uuid(), push_enabled: z.boolean() }).strict(),
      groups: z.array(
        z
          .object({
            module: z.object({ key: z.string(), name: z.string() }).strict().nullable(),
            types: z.array(z.object({ key: z.string(), enabled: z.boolean() }).strict()),
          })
          .strict(),
      ),
    })
    .strict(),
);

export const deviceListSchema = component(
  "DeviceList",
  z.object({ devices: z.array(deviceSchema) }).strict(),
);

/** The caller's MCP connections: who, since when, and the modules it reaches. */
export const mcpConnectionListSchema = component(
  "McpConnectionList",
  z
    .object({
      grants: z.array(
        z
          .object({
            client_id: z.string(),
            client_name: z.string(),
            created_at: isoDate,
            modules: z.array(
              z
                .object({
                  key: z.string(),
                  name: z.string(),
                  access: z.enum(["read", "read_write"]),
                })
                .strict(),
            ),
          })
          .strict(),
      ),
    })
    .strict(),
);

export const deviceResponseSchema = component(
  "DeviceResponse",
  z.object({ device: deviceSchema }).strict(),
);

export const moduleSettingSchema = component(
  "ModuleSetting",
  z
    .object({
      category_key: z.string(),
      key: z.string(),
      label: z.string(),
      help: z.string().nullable(),
      value: z.json().nullable(),
      is_secret: z.boolean(),
      configured: z.boolean(),
      is_public: z.boolean(),
      mcp_access: z.enum(["none", "read", "write"]),
      sort_order: z.number().int(),
      updated_at: isoDate,
      control: z.literal("select").optional(),
      options: z
        .array(z.object({ value: z.string(), label: z.string() }).strict())
        .optional(),
    })
    .strict() satisfies z.ZodType<ModuleSettingView>,
);

export const moduleAdminScreenSchema = component(
  "ModuleAdminScreen",
  z
    .object({
      key: z.string(),
      title: z.string(),
      api_route: z.string().optional(),
    })
    .strict() satisfies z.ZodType<ModuleAdminScreen>,
);

export const moduleAppActionSchema = component(  "ModuleAppAction",
  z
    .object({
      key: z.string(),
      label: z.string(),
      icon: z.string(),
      screen: z.string(),
    })
    .strict(),
);

export const moduleDemoSchema = component(
  "ModuleDemo",
  z
    .object({ seed_fn: z.string(), clear_fn: z.string() })
    .strict(),
);

export const moduleSchema = component(
  "Module",
  z
    .object({
      key: z.string(),
      name: z.string(),
      default_name: z.string(),
      public_names: z.record(z.string(), z.string()),
      version: z.string(),
      state: z.enum(["installed", "active", "disabled"]),
      is_public: z.boolean(),
      delegable: z.boolean(),
      mcp_exposed: z.enum(["none", "read", "read_write"]),
      mcp_tools_optional_enabled: z.array(z.string()),
      manifest_digest: z.string(),
      installed_at: isoDate,
      updated_at: isoDate,
      app_actions: z.array(moduleAppActionSchema),
      demo: moduleDemoSchema.nullable(),
      branding: z
        .object({
          color: z.string(),
          icon: z.string().nullable(),
        })
        .strict(),
    })
    .strict() satisfies z.ZodType<ModuleView>,
);

export const moduleDetailSchema = component(
  "ModuleDetail",
  moduleSchema
    .extend({
      settings_public: z.array(moduleSettingSchema),
      admin_screens: z.array(moduleAdminScreenSchema),
    })
    .strict() satisfies z.ZodType<ModuleDetail>,
);

export const moduleListSchema = component(
  "ModuleList",
  z
    .object({
      modules: z.array(moduleSchema),
      total: z.number().int(),
      limit: z.number().int(),
      offset: z.number().int(),
    })
    .strict(),
);

export const moduleResponseSchema = component(
  "ModuleResponse",
  z.object({ module: moduleSchema }).strict(),
);

/** The catalogue in its new order, so the panel repaints without a second read. */
export const moduleReorderResponseSchema = component(
  "ModuleReorderResponse",
  z.object({ modules: z.array(moduleSchema) }).strict(),
);

/** One installable package on the server, crossed with its install state. */
export const modulePackageSchema = component(
  "ModulePackage",
  z
    .object({
      key: z.string(),
      name: z.string(),
      version: z.string(),
      description: z.string(),
      branding: z
        .object({
          color: z.string(),
          icon: z.string().nullable(),
        })
        .strict(),
      valid: z.boolean(),
      reason: z.enum(["invalid_manifest", "key_mismatch"]).nullable(),
      installed: z.boolean(),
      state: z.enum(["installed", "active", "disabled"]).nullable(),
      update_available: z.boolean(),
    })
    .strict() satisfies z.ZodType<ModulePackageView>,
);

export const modulePackageListSchema = component(
  "ModulePackageList",
  z.object({ packages: z.array(modulePackageSchema) }).strict(),
);

export const moduleDetailResponseSchema = component(
  "ModuleDetailResponse",
  z.object({ module: moduleDetailSchema }).strict(),
);

export const moduleSettingListSchema = component(
  "ModuleSettingList",
  z.object({ settings: z.array(moduleSettingSchema) }).strict(),
);

export const moduleSettingResponseSchema = component(
  "ModuleSettingResponse",
  z.object({ setting: moduleSettingSchema }).strict(),
);

export const moduleGrantUserSchema = component(
  "ModuleGrantUser",
  z.object({ id: z.uuid(), display_name: z.string() }).strict(),
);

export const moduleGrantCategorySchema = component(
  "ModuleGrantCategory",
  z.object({ id: z.uuid(), name: z.string() }).strict(),
);

export const moduleGrantsSchema = component(
  "ModuleGrants",
  z
    .object({
      users: z.array(moduleGrantUserSchema),
      categories: z.array(moduleGrantCategorySchema),
    })
    .strict() satisfies z.ZodType<ModuleGrants>,
);

export const settingSchema = component(
  "Setting",
  z
    .object({
      key: z.string(),
      category: z.string(),
      label: z.string(),
      help: z.string(),
      isSecret: z.boolean(),
      isPublic: z.boolean(),
      mcpAccess: z.enum(["none", "read", "write"]),
      sortOrder: z.number().int(),
      updatedBy: z.uuid().nullable(),
      updatedAt: isoDate,
      value: z.json().optional(),
      configured: z.boolean().optional(),
    })
    .strict() satisfies z.ZodType<SettingView>,
);

export const settingListSchema = component(
  "SettingList",
  z.object({ settings: z.array(settingSchema) }).strict(),
);

export const settingResponseSchema = component(
  "SettingResponse",
  z.object({ setting: settingSchema }).strict(),
);

/**
 * One AI connector as every read returns it: the masked key fragment, never the
 * ciphertext. `monthly_spent_micros` is present when the list wired the ledger.
 */
export const aiConnectorSchema = component(
  "AiConnector",
  z
    .object({
      id: z.uuid(),
      name: z.string(),
      provider: z.enum(AI_PROVIDER_IDS),
      apiKeyLast4: z.string(),
      keyStatus: z.enum(["ok", "unreadable"]),
      status: z.enum(["active", "no_balance", "error"]),
      statusChangedAt: nullableDate,
      lastTestAt: nullableDate,
      lastTestOk: z.boolean().nullable(),
      lastTestError: z.string().nullable(),
      monthlyCapMicros: z.number().int().nullable(),
      billingCurrency: z.string(),
      zeroRetentionConfirmedAt: nullableDate,
      zeroRetentionConfirmedBy: z.uuid().nullable(),
      sortOrder: z.number().int(),
      archivedAt: nullableDate,
      createdBy: z.uuid().nullable(),
      createdAt: isoDate,
      updatedAt: isoDate,
      monthlySpentMicros: z.number().int().optional(),
    })
    .strict() satisfies z.ZodType<AiConnectorView>,
);

export const aiConnectorListSchema = component(
  "AiConnectorList",
  z.object({ connectors: z.array(aiConnectorSchema) }).strict(),
);

export const aiConnectorResponseSchema = component(
  "AiConnectorResponse",
  z.object({ connector: aiConnectorSchema }).strict(),
);

export const aiModelOptionSchema = component(
  "AiModelOption",
  z
    .object({
      model: z.string(),
      label: z.string().optional(),
      input_price_micros_per_mtok: z.number().int().optional(),
      output_price_micros_per_mtok: z.number().int().optional(),
      max_input_tokens: z.number().int().optional(),
      max_output_tokens: z.number().int().optional(),
      recommended: z.boolean().optional(),
    })
    .strict() satisfies z.ZodType<AiModelOption>,
);

export const aiModelCatalogSchema = component(
  "AiModelCatalog",
  z
    .object({
      provider: z.enum(AI_PROVIDER_IDS),
      source: z.enum(["provider", "curated"]),
      models: z.array(aiModelOptionSchema),
    })
    .strict() satisfies z.ZodType<AiModelCatalog>,
);

export const aiConnectorTestSchema = component(
  "AiConnectorTest",
  z
    .object({
      connector: aiConnectorSchema,
      test: z
        .object({
          ok: z.boolean(),
          error: z.string().nullable(),
          latencyMs: z.number().int().nonnegative().optional(),
        })
        .strict(),
    })
    .strict(),
);

export const aiConnectorArchiveSchema = component(
  "AiConnectorArchive",
  z
    .object({
      connector: aiConnectorSchema,
      archived: z.literal(true),
      inUse: z.boolean(),
      references: z
        .object({ primary: z.boolean(), fallbacks: z.array(z.string()) })
        .strict(),
    })
    .strict(),
);

/** One row of the read-only AI usage ledger; metadata only, never content. */
export const aiUsageRowSchema = z
  .object({
    id: z.uuid(),
    connectorId: z.uuid(),
    model: z.string(),
    connectorName: z.string(),
    connectorProvider: z.string(),
    billingCurrency: z.string(),
    moduleKey: z.string(),
    operation: z.string(),
    inputTokens: z.number().int(),
    outputTokens: z.number().int(),
    estimatedMicros: z.number().int(),
    costMicros: z.number().int(),
    outcome: z.enum(["ok", "error", "quota", "rate_limited", "cap_blocked"]),
    createdAt: isoDate,
  })
  .strict();

export const aiUsageConnectorTotalSchema = z
  .object({
    connectorId: z.uuid(),
    connectorName: z.string(),
    connectorProvider: z.string(),
    billingCurrency: z.string(),
    calls: z.number().int(),
    inputTokens: z.number().int(),
    outputTokens: z.number().int(),
    estimatedMicros: z.number().int(),
    costMicros: z.number().int(),
  })
  .strict();

export const aiUsageModuleTotalSchema = z
  .object({
    moduleKey: z.string(),
    calls: z.number().int(),
    inputTokens: z.number().int(),
    outputTokens: z.number().int(),
    estimatedMicros: z.number().int(),
    costMicros: z.number().int(),
  })
  .strict();

export const aiUsageReportSchema = component(
  "AiUsageReport",
  z
    .object({
      rows: z.array(aiUsageRowSchema),
      total: z.number().int(),
      modules: z.array(z.string()),
      connectors: z.array(
        z.object({ id: z.uuid(), name: z.string(), provider: z.string() }).strict(),
      ),
      monthly: z
        .object({
          since: isoDate,
          byConnector: z.array(aiUsageConnectorTotalSchema),
          byModule: z.array(aiUsageModuleTotalSchema),
        })
        .strict(),
      limit: z.number().int().optional(),
      offset: z.number().int().optional(),
    })
    .strict() satisfies z.ZodType<AiUsageReport & { limit?: number; offset?: number }>,
);

export const dailyChargeSchema = component(
  "DailyCharge",
  z
    .object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      amountMicros: z.number().int(),
    })
    .strict() satisfies z.ZodType<DailyCharge>,
);

export const providerMetricSchema = component(
  "ProviderMetric",
  z
    .object({
      key: z.string(),
      value: z.number(),
      unit: z.string(),
    })
    .strict() satisfies z.ZodType<ProviderMetric>,
);

export const providerCredentialSchema = component(
  "ProviderCredential",
  z
    .object({
      suffix: z.string().length(4),
      updatedAt: isoDate,
      updatedByName: z.string().nullable(),
    })
    .strict(),
);

export const providerConsumptionSchema = component(
  "ProviderConsumption",
  z
    .object({
      provider: z.enum(["vercel"]),
      writable: z.boolean(),
      credentials: providerCredentialSchema.nullable(),
      state: z.enum([
        "unconfigured",
        "ok",
        "no_billing",
        "no_data",
        "invalid_credentials",
        "provider_error",
      ]),
      readAt: nullableDate,
      currency: z.string().nullable(),
      charges: z.array(dailyChargeSchema),
      metrics: z.array(providerMetricSchema),
      errorCode: z.string().nullable(),
    })
    .strict() satisfies z.ZodType<ProviderConsumptionView>,
);

export const providerConsumptionResponseSchema = component(
  "ProviderConsumptionResponse",
  z.object({ provider: providerConsumptionSchema }).strict(),
);

const settingCategorySchema = z
  .object({
    categoryKey: z.string(),
    label: z.string(),
    help: z.string(),
    icon: z.string(),
    sortOrder: z.number().int(),
    settings: z.array(settingSchema),
  })
  .strict();
// The catalog type has no `settings` field: the route composes both.
export const moduleJobRunSchema = component(
  "ModuleJobRun",
  z
    .object({
      module_key: z.string(),
      job_key: z.string(),
      status: z.enum(["ok", "error", "skipped"]),
      duration_ms: z.number().int().optional(),
      error: z.string().optional(),
    })
    .strict() satisfies z.ZodType<JobRunResult>,
);

export const moduleJobRunListSchema = component(
  "ModuleJobRunList",
  z.object({ runs: z.array(moduleJobRunSchema) }).strict(),
);

export const moduleJobRunResponseSchema = component(
  "ModuleJobRunResponse",
  z.object({ run: moduleJobRunSchema }).strict(),
);

export const moduleJobDispatchSchema = component(
  "ModuleJobDispatch",
  z
    .object({
      executed: z.number().int(),
      failed: z.number().int(),
      google_sync: z
        .object({
          configured: z.boolean(),
          connections: z.number().int(),
          synced: z.number().int(),
          needs_reauth: z.number().int(),
          errors: z.number().int(),
        })
        .strict()
        .optional(),
    })
    .strict(),
);

export const demoStatusSchema = component(
  "DemoStatus",
  z
    .object({
      enabled: z.boolean(),
      production: z.boolean(),
      seeded: z.boolean(),
      seeded_at: z.string().nullable(),
      members: z.number().int(),
      modules: z.array(
        z.object({ module_key: z.string(), result: z.json().nullable() }).strict(),
      ),
      pending: z.array(z.string()),
    })
    .strict() satisfies z.ZodType<DemoStatus>,
);

export const demoResponseSchema = component(
  "DemoResponse",
  z.object({ demo: demoStatusSchema }).strict(),
);

export const dashboardWidgetSchema = component(
  "DashboardWidget",
  z
    .object({
      key: z.string(),
      type: z.enum(["summary", "metric", "list"]),
      surface: z.enum(["app", "panel"]),
      title: z.string(),
      icon: z.string(),
      order: z.number().int(),
      module_key: z.string(),
      data: z.json(),
    })
    .strict() satisfies z.ZodType<DashboardWidget>,
);

export const dashboardWidgetListSchema = component(
  "DashboardWidgetList",
  z.object({ widgets: z.array(dashboardWidgetSchema) }).strict(),
);

export const settingsCategoriesSchema = component(
  "SettingsCategories",
  z
    .object({ categories: z.array(settingCategorySchema) })
    .strict() satisfies z.ZodType<{ categories: Array<SettingCategoryMeta & { settings: SettingView[] }> }>,
);

export const currencySchema = component(
  "Currency",
  z
    .object({ code: z.string(), enabled: z.boolean(), isDefault: z.boolean() })
    .strict() satisfies z.ZodType<CurrencyView>,
);

export const currencyListSchema = component(
  "CurrencyList",
  z
    .object({ default: z.string().nullable(), currencies: z.array(currencySchema) })
    .strict(),
);

export const currencyResponseSchema = component(
  "CurrencyResponse",
  z.object({ currency: currencySchema }).strict(),
);

export const translationsSchema = component(
  "Translations",
  z
    .object({ locale: z.string(), translations: z.record(z.string(), z.string()) })
    .strict(),
);

export const maintenanceResultSchema = component(
  "MaintenanceResult",
  z
    .object({
      job: z.string(),
      status: z.enum(["ok", "failed", "skipped", "timeout"]),
      summary: z.json().optional(),
    })
    .strict() satisfies z.ZodType<MaintenanceResult>,
);

export const maintenanceRunSchema = component(
  "MaintenanceRun",
  z.object({ runs: z.array(maintenanceResultSchema) }).strict(),
);

export const maintenanceStatusSchema = component(
  "MaintenanceStatus",
  z.object({ runs: z.array(z.json()), outbox: z.array(z.json()) }).strict(),
);

export const environmentSchema = component(
  "Environment",
  z
    .object({
      ready: z.boolean(),
      checks: z.array(
        z
          .object({
            key: z.enum(["database", "migrations", "encryption_key", "sentry"]),
            status: z.enum(["ok", "missing", "failed"]),
            hint: z.string(),
          })
          .strict(),
      ),
    })
    .strict() satisfies z.ZodType<EnvironmentReport>,
);

export const environmentResponseSchema = component(
  "EnvironmentResponse",
  z.object({ environment: environmentSchema }).strict(),
);

export const setupSuperAdminResponseSchema = component(
  "SetupSuperAdminResponse",
  z
    .object({
      user: z.object({ id: z.uuid(), email: z.email() }).strict(),
      jwt_expiry: z.number().nullable(),
      jwt_expiry_ok: z.boolean(),
    })
    .strict(),
);

export const setupTestEmailResponseSchema = component(
  "SetupTestEmailResponse",
  z.object({ sent: z.literal(true) }).strict(),
);

export const healthResponseSchema = component(
  "Health",
  z.union([
    z.object({ status: z.literal("ok") }).strict(),
    z
      .object({ status: z.literal("degraded"), degradedReasons: z.array(z.string()) })
      .strict(),
  ]),
);

const oweGroup = z
  .object({
    id: z.uuid(),
    name: z.string(),
    currency: z.string(),
    archived: z.boolean(),
    created_by: z.uuid().nullable(),
    members: z.number().int(),
    role: z.enum(["invited", "active", "left", "removed"]),
    balance_minor: z.number().int(),
  })
  .strict();

const oweMember = z
  .object({
    id: z.uuid(),
    display_name: z.string(),
    state: z.enum(["invited", "active", "left", "removed"]),
    user_id: z.uuid().nullable(),
    kind: z.enum(["user", "fictitious"]),
    email: z.string().nullable(),
  })
  .strict();

const oweShare = z
  .object({ memberId: z.uuid(), amount_minor: z.number().int() })
  .strict();

const oweMovement = z
  .object({
    id: z.uuid(),
    kind: z.enum(["expense", "settlement"]),
    description: z.string(),
    amount_minor: z.number().int(),
    currency: z.string(),
    paid_by: z.uuid(),
    occurred_on: z.string(),
    category_id: z.uuid().nullable(),
    shares: z.array(oweShare),
  })
  .strict();

export const oweGroupListSchema = component(
  "OweGroupList",
  z.object({ groups: z.array(oweGroup) }).strict(),
);
export const oweGroupResponseSchema = component(
  "OweGroupResponse",
  z.object({ group: oweGroup }).strict(),
);
export const oweGroupDetailSchema = component(
  "OweGroupDetail",
  z.object({ group: oweGroup, members: z.array(oweMember) }).strict(),
);
export const oweMemberListSchema = component(
  "OweMemberList",
  z.object({ members: z.array(oweMember) }).strict(),
);
export const oweMemberResponseSchema = component(
  "OweMemberResponse",
  z.object({ member: oweMember }).strict(),
);
export const oweMovementListSchema = component(
  "OweMovementList",
  z.object({ movements: z.array(oweMovement) }).strict(),
);
export const oweMovementResponseSchema = component(
  "OweMovementResponse",
  z.object({ movement: oweMovement }).strict(),
);
export const oweBalanceListSchema = component(
  "OweBalanceList",
  z
    .object({
      balances: z.array(
        z
          .object({ member_id: z.uuid(), display_name: z.string(), amount_minor: z.number().int() })
          .strict(),
      ),
    })
    .strict(),
);
export const oweSettlementSchema = component(
  "OweSettlement",
  z
    .object({
      exact: z.boolean(),
      transfers: z.array(
        z.object({ from: z.uuid(), to: z.uuid(), amount_minor: z.number().int() }).strict(),
      ),
    })
    .strict(),
);

export const oweImportPreviewSchema = component(
  "OweImportPreview",
  z
    .object({
      movements: z.number().int(),
      payments: z.number().int(),
      derived: z.number().int(),
      skipped: z.number().int(),
      errors: z.array(z.object({ line: z.number().int(), message: z.string() }).strict()),
      currencies: z.array(z.string()),
      unresolved: z.array(z.string()),
      duplicates: z.number().int(),
      sample: z.array(z.json()),
    })
    .strict(),
);

export const oweImportResultSchema = component(
  "OweImportResult",
  z
    .object({
      created: z.number().int(),
      skipped_duplicates: z.number().int(),
      errors: z.number().int(),
      categories: z.number().int(),
    })
    .strict(),
);

export const oweCategorySchema = component(
  "OweCategory",
  z.object({ id: z.uuid(), name: z.string(), archived: z.boolean() }).strict(),
);

export const oweCategoryResponseSchema = component(
  "OweCategoryResponse",
  z.object({ category: oweCategorySchema }).strict(),
);

export const oweCategoryListSchema = component(
  "OweCategoryList",
  z.object({ categories: z.array(oweCategorySchema) }).strict(),
);

export const oweIdentitySchema = component(
  "OweIdentity",
  z.object({ id: z.uuid(), display_name: z.string(), email: z.string().nullable() }).strict(),
);

export const oweIdentityListSchema = component(
  "OweIdentityList",
  z.object({ identities: z.array(oweIdentitySchema) }).strict(),
);

export const oweImportMappingOptionSchema = component(
  "OweImportMappingOption",
  z
    .object({
      id: z.uuid(),
      display_name: z.string(),
      kind: z.enum(["member", "account"]),
      email: z.string().nullable(),
    })
    .strict(),
);

export const oweImportMappingListSchema = component(
  "OweImportMappingList",
  z.object({ options: z.array(oweImportMappingOptionSchema) }).strict(),
);

export const oweImportListSchema = component(
  "OweImportList",
  z
    .object({
      imports: z.array(
        z
          .object({
            id: z.uuid(),
            group_id: z.uuid(),
            group_name: z.string(),
            imported_by: z.uuid().nullable(),
            row_count: z.number().int(),
            created_count: z.number().int(),
            created_at: z.string(),
          })
          .strict(),
      ),
    })
    .strict(),
);

export const oweGroupSummarySchema = component(
  "OweGroupSummary",
  z
    .object({
      month_total: z.number().int(),
      previous_month_total: z.number().int(),
      expenses_total: z.number().int(),
      payments_total: z.number().int(),
      category_totals: z.array(z.object({ name: z.string(), total: z.number().int() }).strict()),
      category_history: z.array(z.object({ name: z.string(), total: z.number().int() }).strict()),
      people_totals: z.array(
        z
          .object({
            member_id: z.uuid(),
            name: z.string(),
            paid: z.number().int(),
            consumed: z.number().int(),
          })
          .strict(),
      ),
      months: z.array(
        z
          .object({
            month: z.string(),
            total: z.number().int(),
            categories: z.array(z.object({ name: z.string(), total: z.number().int() }).strict()),
          })
          .strict(),
      ),
      first_movement_on: z.string().nullable(),
    })
    .strict(),
);

export const oweGroupSummaryResponseSchema = component(
  "OweGroupSummaryResponse",
  z.object({ summary: oweGroupSummarySchema }).strict(),
);

export const androidReleaseSchema = component(
  "AndroidRelease",
  z
    .object({
      version_code: z.number().int(),
      version_name: z.string(),
      tag: z.string(),
      apk_url: z.string(),
      sha256: z.string().optional(),
    })
    .strict(),
);

export const instanceResponseSchema = component(
  "Instance",
  z
    .object({
      version: z.string(),
      requires_setup: z.boolean(),
      setup_incomplete: z.boolean(),
      auth: z
        .object({ supabase_url: z.string(), supabase_anon_key: z.string() })
        .strict()
        .nullable(),
      settings_public: z.record(z.string(), z.json()),
    })
    .strict(),
);

export const openApiDocumentSchema = component(
  "OpenApiDocument",
  z
    .looseObject({
      openapi: z.string(),
      info: z.object({ title: z.string(), version: z.string() }).loose(),
      paths: z.record(z.string(), z.json()),
    })
    .describe("The generated OpenAPI 3.1 document served by this instance."),
);

export const errorResponseSchema = component(
  "ErrorResponse",
  z
    .object({
      error: z
        .object({
          code: z.enum(DOMAIN_ERROR_CODES),
          message: z.string(),
          request_id: z.uuid(),
          // `DomainError.details` is always an object (zod's `flatten()`), never
          // an array. The `satisfies` below keeps the schema tied to the type.
          details: z.record(z.string(), z.json()).optional(),
        })
        .loose(),
    })
    .strict() satisfies z.ZodType<ErrorEnvelope>,
);

export const deviceTransferStatusSchema = component(
  "DeviceTransferStatus",
  z
    .object({
      id: z.uuid(),
      state: z.enum(["pending", "used", "expired"]),
      expires_at: isoDate,
      used_at: nullableDate,
    })
    .strict(),
);

export const deviceTransferStatusResponseSchema = component(
  "DeviceTransferStatusResponse",
  z.object({ transfer: deviceTransferStatusSchema }).strict(),
);

export const deviceTransferCreatedSchema = component(
  "DeviceTransferCreated",
  z
    .object({
      transfer: z.object({ id: z.uuid(), expires_at: isoDate }).strict(),
      token: z.string(),
      path: z.string(),
    })
    .strict(),
);

export const deviceTransferExchangeSchema = component(
  "DeviceTransferExchange",
  z
    .object({
      transfer_id: z.uuid(),
      email: z.email(),
      token_hash: z.string(),
      expires_at: isoDate,
    })
    .strict(),
);

export const revokeOtherDevicesSchema = component(
  "RevokeOtherDevicesRequest",
  z
    .object({
      keep_device_id: z
        .uuid()
        .nullable()
        .describe("Device to keep; null when the new phone could not register push."),
    })
    .strict(),
);

export const revokeOtherSessionsSchema = component(
  "RevokeOtherSessionsRequest",
  z.object({ keep_session_id: z.uuid() }).strict(),
);

export const revokeOtherSessionsResponseSchema = component(
  "RevokeOtherSessionsResponse",
  z.object({ revoked: z.number().int() }).strict(),
);

export const revokeOtherDevicesResponseSchema = component(
  "RevokeOtherDevicesResponse",
  z.object({ revoked: z.number().int() }).strict(),
);
