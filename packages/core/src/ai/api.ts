/**
 * Administration API for AI connectors (`/api/v1/settings/ai/connectors`, §11.3).
 *
 * The panel's Settings → AI screen is the only door. Every operation requires
 * `settings:read` or `settings:write` (admin/super_admin by the guard), returns
 * the masked connector and audits every write in `admin_actions` with the door
 * it entered (`panel` for a session, `api` for a key). No response ever carries
 * the key: only `api_key_last4`.
 *
 * The real provider call of "Probar" belongs to the gateway: this route accepts
 * an injected probe. Until the gateway is wired, the probe is reported as
 * unavailable, and that failed attempt is recorded and audited like any other.
 */

import { z } from "zod";
import { withDoor } from "../api/door";
import { DEFAULT_READ_LIMIT, DEFAULT_WRITE_LIMIT } from "../api/rate-limits";
import { pageParams } from "../api/pagination";
import { fingerprintOf } from "../api/idempotency";
import {
  type AdminActionResolution,
  type AdminActionStore,
  type AdminActorKind,
  type AdminActorRole,
  type AdminActionVia,
} from "../api/admin-actions";
import { DomainError } from "../errors";
import type { Caller, CorsOptions, DoorDeps, JsonValue, RequestContext } from "../api/types";
import {
  AI_PROVIDER_IDS,
  archiveAiConnector,
  createAiConnector,
  listAiConnectors,
  probeAiConnector,
  recordAiConnectorTest,
  updateAiConnector,
  type AiConnectorDeps,
  type AiConnectorProbe,
} from "./connectors";
import { AI_USAGE_OUTCOMES, type AiUsageOutcome } from "./usage";
import {
  readAiUsageReport,
  type AiUsageReportReader,
} from "./usage-report";

export interface AiConnectorRouteDeps {
  door: DoorDeps;
  auth: (req: Request) => Promise<Caller>;
  connectors: AiConnectorDeps;
  actions: AdminActionStore;
  /** Injected by the gateway (task 02); absent until then. */
  probe?: AiConnectorProbe;
  /** Read side of the usage ledger (Platform → AI usage). */
  usageReport: AiUsageReportReader;
  cors?: CorsOptions;
  rateLimits?: { read?: number; write?: number };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DOMAIN = [1, 80] as const;

export const createAiConnectorSchema = z
  .object({
    name: z.string().trim().min(DOMAIN[0]).max(DOMAIN[1]),
    provider: z.enum(AI_PROVIDER_IDS),
    model: z.string().trim().min(1).max(120),
    api_key: z.string().trim().min(4).max(512),
    input_price_micros_per_mtok: z.number().int().min(0),
    output_price_micros_per_mtok: z.number().int().min(0),
    max_input_tokens: z.number().int().min(1000).optional(),
    max_output_tokens: z.number().int().min(100).optional(),
    monthly_cap_micros: z.number().int().min(0).nullable().optional(),
    billing_currency: z.string().regex(/^[A-Z]{3}$/).optional(),
    zero_retention_confirmed: z.literal(true),
    sort_order: z.number().int().optional(),
  })
  .strict();

export const updateAiConnectorSchema = z
  .object({
    name: z.string().trim().min(DOMAIN[0]).max(DOMAIN[1]).optional(),
    archived: z.boolean().optional(),
    model: z.string().trim().min(1).max(120).optional(),
    api_key: z.string().trim().min(4).max(512).optional(),
    input_price_micros_per_mtok: z.number().int().min(0).optional(),
    output_price_micros_per_mtok: z.number().int().min(0).optional(),
    max_input_tokens: z.number().int().min(1000).optional(),
    max_output_tokens: z.number().int().min(100).optional(),
    monthly_cap_micros: z.number().int().min(0).nullable().optional(),
    billing_currency: z.string().regex(/^[A-Z]{3}$/).optional(),
    sort_order: z.number().int().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "at least one field is required" });

/**
 * `GET /settings/ai/usage` filters. Dates accept a calendar day (`YYYY-MM-DD`,
 * expanded to the UTC day boundaries) or an ISO instant; `limit`/`offset` are
 * clamped by `pageParams` like every paginated list.
 */
export const aiUsageQuerySchema = z
  .object({
    from: z.string().optional().describe("Start of the range: YYYY-MM-DD (UTC day start) or an ISO instant."),
    to: z.string().optional().describe("End of the range: YYYY-MM-DD (UTC day end) or an ISO instant."),
    module_key: z.string().trim().min(1).max(120).optional().describe("Filter by module key."),
    connector_id: z.string().optional().describe("Filter by connector id (uuid)."),
    outcome: z.enum(AI_USAGE_OUTCOMES).optional().describe("Filter by outcome."),
  })
  .strict();

function queryDate(raw: string | null, edge: "start" | "end"): Date | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  const date = day
    ? new Date(`${trimmed}T${edge === "start" ? "00:00:00.000" : "23:59:59.999"}Z`)
    : new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    throw new DomainError("validation_failed", "invalid date filter");
  }
  if (day) {
    // Reject calendar days that roll over (2026-02-31 becomes March).
    const check = new Intl.DateTimeFormat("en-CA", { timeZone: "UTC" }).format(date);
    if (check !== trimmed) throw new DomainError("validation_failed", "invalid date filter");
  }
  return date;
}

function usageFilters(
  searchParams: URLSearchParams,
  page: { limit: number; offset: number },
): {
  from?: Date;
  to?: Date;
  moduleKey?: string;
  connectorId?: string;
  outcome?: AiUsageOutcome;
  limit: number;
  offset: number;
} {
  const parsed = aiUsageQuerySchema.safeParse({
    from: searchParams.get("from") || undefined,
    to: searchParams.get("to") || undefined,
    module_key: searchParams.get("module_key") || undefined,
    connector_id: searchParams.get("connector_id") || undefined,
    outcome: searchParams.get("outcome") || undefined,
  });
  if (!parsed.success) {
    throw new DomainError("validation_failed", "invalid usage filters", parsed.error.flatten());
  }
  const connectorId = parsed.data.connector_id;
  if (connectorId !== undefined && !UUID.test(connectorId)) {
    throw new DomainError("validation_failed", "invalid connector_id");
  }
  const from = queryDate(parsed.data.from ?? null, "start");
  const to = queryDate(parsed.data.to ?? null, "end");
  if (from && to && from.getTime() > to.getTime()) {
    throw new DomainError("validation_failed", "from must not be after to");
  }
  return {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(parsed.data.module_key ? { moduleKey: parsed.data.module_key } : {}),
    ...(connectorId ? { connectorId } : {}),
    ...(parsed.data.outcome ? { outcome: parsed.data.outcome } : {}),
    limit: page.limit,
    offset: page.offset,
  };
}

function uuid(value: string): string {
  if (!UUID.test(value)) throw new DomainError("validation_failed", "invalid connector id");
  return value;
}

function actorOf(caller: Caller): {
  actorKind: AdminActorKind;
  actorId: string;
  actorRole: AdminActorRole | null;
  via: AdminActionVia;
} {
  switch (caller.kind) {
    case "session":
      return {
        actorKind: "session",
        actorId: caller.userId,
        actorRole: caller.role === "user" ? null : caller.role,
        via: "panel",
      };
    case "service":
      return { actorKind: "service", actorId: caller.keyId, actorRole: caller.roleCap, via: "api" };
    case "delegated":
      return { actorKind: "delegated", actorId: caller.keyId, actorRole: null, via: "api" };
    case "oauth":
      return { actorKind: "oauth", actorId: caller.clientId, actorRole: null, via: "api" };
    case "anon":
      throw new DomainError("unauthorized");
  }
}

function refusalOutcome(error: unknown): AdminActionResolution {
  if (!(error instanceof DomainError)) return "failed";
  return error.code === "insufficient_scope" || error.code === "unauthorized" || error.code === "forbidden"
    ? "denied"
    : "failed";
}

function errorCodeOf(error: unknown): string {
  if (error instanceof DomainError) {
    const reason = error.details?.reason;
    return typeof reason === "string" ? reason : error.code;
  }
  return "internal";
}

interface AuditedMeta {
  action: "ai_connector.create" | "ai_connector.update" | "ai_connector.test" | "ai_connector.archive";
  targetId: string | null;
  payload: unknown;
}

/**
 * Claims the audit row before the write, completes it with what happened, and
 * lets the answer through unchanged. A failed audit claim refuses the write:
 * an unrecorded administration change is not allowed to happen.
 */
async function audited<T>(
  deps: AiConnectorRouteDeps,
  ctx: RequestContext,
  meta: AuditedMeta,
  run: () => Promise<{ value: T; outcome?: AdminActionResolution; errorCode?: string | null; targetId?: string | null }>,
): Promise<T> {
  const actor = actorOf(ctx.caller);
  const claim = await deps.actions.claim({
    ...actor,
    action: meta.action,
    moduleKey: null,
    targetKind: "ai_connector",
    targetId: meta.targetId,
    payloadHash: fingerprintOf(meta.payload),
    requestId: ctx.requestId,
  });

  try {
    const result = await run();
    await deps.actions.complete(claim.id, result.outcome ?? "succeeded", {
      targetId: result.targetId ?? meta.targetId,
      errorCode: result.errorCode ?? null,
    });
    return result.value;
  } catch (error) {
    await deps.actions.complete(claim.id, refusalOutcome(error), { errorCode: errorCodeOf(error) });
    throw error;
  }
}

function readOptions(deps: AiConnectorRouteDeps) {
  return {
    scopes: ["settings:read"],
    auth: deps.auth,
    cors: deps.cors,
    rateLimit: { identity: "user" as const, limit: deps.rateLimits?.read ?? DEFAULT_READ_LIMIT },
  };
}

function writeOptions(deps: AiConnectorRouteDeps, schema?: z.ZodType) {
  return {
    scopes: ["settings:write"],
    auth: deps.auth,
    cors: deps.cors,
    ...(schema ? { schema } : {}),
    rateLimit: { identity: "user" as const, limit: deps.rateLimits?.write ?? DEFAULT_WRITE_LIMIT },
  };
}

/** GET /settings/ai/connectors — masked list with provider, model and spend. */
export function listAiConnectorsRoute(deps: AiConnectorRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, readOptions(deps), deps.door, async () => ({
      connectors: await listAiConnectors(deps.connectors),
    }));
}

/** POST /settings/ai/connectors — create; the key is encrypted, never returned. */
export function createAiConnectorRoute(deps: AiConnectorRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, writeOptions(deps, createAiConnectorSchema), deps.door, async (ctx) => {
      const input = ctx.body as z.infer<typeof createAiConnectorSchema>;
      return {
        status: 201,
        body: await audited(deps, ctx, { action: "ai_connector.create", targetId: null, payload: input }, async () => {
          const { record, view } = await createAiConnector(deps.connectors, {
            name: input.name,
            provider: input.provider,
            model: input.model,
            apiKey: input.api_key,
            inputPriceMicrosPerMtok: input.input_price_micros_per_mtok,
            outputPriceMicrosPerMtok: input.output_price_micros_per_mtok,
            ...(input.max_input_tokens !== undefined ? { maxInputTokens: input.max_input_tokens } : {}),
            ...(input.max_output_tokens !== undefined ? { maxOutputTokens: input.max_output_tokens } : {}),
            ...(input.monthly_cap_micros !== undefined ? { monthlyCapMicros: input.monthly_cap_micros } : {}),
            ...(input.billing_currency !== undefined ? { billingCurrency: input.billing_currency } : {}),
            zeroRetentionConfirmed: true,
            ...(input.sort_order !== undefined ? { sortOrder: input.sort_order } : {}),
            createdBy: ctx.caller.kind === "session" ? ctx.caller.userId : null,
          });
          return { value: { connector: view }, targetId: record.id };
        }),
      };
    });
}

/** PATCH /settings/ai/connectors/{id} — edit name, model, prices, cap or key. */
export function updateAiConnectorRoute(deps: AiConnectorRouteDeps) {
  return (req: Request, rawId: string): Promise<Response> =>
    withDoor(req, writeOptions(deps, updateAiConnectorSchema), deps.door, async (ctx) => {
      const id = uuid(rawId);
      const input = ctx.body as z.infer<typeof updateAiConnectorSchema>;
      return audited(deps, ctx, { action: "ai_connector.update", targetId: id, payload: input }, async () => {
        const { view } = await updateAiConnector(deps.connectors, id, {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.archived !== undefined ? { archived: input.archived } : {}),
          ...(input.model !== undefined ? { model: input.model } : {}),
          ...(input.api_key !== undefined ? { apiKey: input.api_key } : {}),
          ...(input.input_price_micros_per_mtok !== undefined
            ? { inputPriceMicrosPerMtok: input.input_price_micros_per_mtok }
            : {}),
          ...(input.output_price_micros_per_mtok !== undefined
            ? { outputPriceMicrosPerMtok: input.output_price_micros_per_mtok }
            : {}),
          ...(input.max_input_tokens !== undefined ? { maxInputTokens: input.max_input_tokens } : {}),
          ...(input.max_output_tokens !== undefined ? { maxOutputTokens: input.max_output_tokens } : {}),
          ...(input.monthly_cap_micros !== undefined ? { monthlyCapMicros: input.monthly_cap_micros } : {}),
          ...(input.billing_currency !== undefined ? { billingCurrency: input.billing_currency } : {}),
          ...(input.sort_order !== undefined ? { sortOrder: input.sort_order } : {}),
        });
        return { value: { connector: view } };
      });
    });
}

/**
 * POST /settings/ai/connectors/{id}/test — a minimal provider call through the
 * injected gateway. The result is stored without the provider's body.
 */
export function testAiConnectorRoute(deps: AiConnectorRouteDeps) {
  return (req: Request, rawId: string): Promise<Response> =>
    withDoor(req, writeOptions(deps), deps.door, async (ctx) => {
      const id = uuid(rawId);
      return audited(deps, ctx, { action: "ai_connector.test", targetId: id, payload: { id } }, async () => {
        if (!deps.probe) {
          // No gateway yet (task 02): record an honest failed test, never a pass.
          const recorded = await recordAiConnectorTest(deps.connectors, id, {
            ok: false,
            error: "probe_unavailable",
          });
          return { value: recorded, outcome: "failed", errorCode: "probe_unavailable" };
        }

        const result = await probeAiConnector(deps.connectors, id, deps.probe);
        return {
          value: result,
          ...(result.test.ok ? {} : { outcome: "failed" as const, errorCode: "test_failed" }),
        };
      });
    });
}

/**
 * DELETE /settings/ai/connectors/{id} — archive, never delete. A connector in
 * use is archived and reported; the only primary without a fallback is refused.
 */
export function archiveAiConnectorRoute(deps: AiConnectorRouteDeps) {
  return (req: Request, rawId: string): Promise<Response> =>
    withDoor(req, writeOptions(deps), deps.door, async (ctx) => {
      const id = uuid(rawId);
      return audited(deps, ctx, { action: "ai_connector.archive", targetId: id, payload: { id } }, async () => {
        const result = await archiveAiConnector(deps.connectors, id);
        return {
          value: {
            connector: result.connector,
            archived: true,
            inUse: result.inUse,
            references: {
              primary: result.references.primary,
              fallbacks: [...result.references.fallbacks],
            },
          },
        };
      });
    });
}

/**
 * GET /settings/ai/usage — read-only usage ledger metadata for the Platform
 * view. Admin/super_admin only (`settings:read`), no keys and no content.
 */
export function aiUsageRoute(deps: AiConnectorRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, readOptions(deps), deps.door, async (ctx) => {
      const page = pageParams(ctx.searchParams, 50);
      const filters = usageFilters(ctx.searchParams, page);
      const report = await readAiUsageReport(deps.usageReport, filters);
      return { ...report, limit: page.limit, offset: page.offset } as unknown as JsonValue;
    });
}
