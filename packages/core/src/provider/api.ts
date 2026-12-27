/**
 * Provider consumption administration API:
 * - `GET /settings/provider` — cached view for a `super_admin` session.
 * - `PUT /settings/provider/credentials` — verify, encrypt and save the token.
 * - `DELETE /settings/provider/credentials` — clear token and cache.
 *
 * Every route requires a human `super_admin` session (never a service key or a
 * lower role): the token is billing-level infrastructure, not module data. Writes
 * are audited in `admin_actions` with a payload fingerprint that never includes
 * the token. No response ever carries the token or its ciphertext.
 */

import { z } from "zod";
import { withDoor } from "../api/door";
import { DEFAULT_READ_LIMIT, DEFAULT_WRITE_LIMIT } from "../api/rate-limits";
import { fingerprintOf } from "../api/idempotency";
import {
  type AdminActionResolution,
  type AdminActionStore,
} from "../api/admin-actions";
import { DomainError } from "../errors";
import type { Caller, CorsOptions, DoorDeps, JsonValue, RequestContext } from "../api/types";
import {
  clearProviderToken,
  readProviderConsumption,
  saveProviderToken,
  type ProviderConsumptionView,
  type ProviderUsageDeps,
} from "./usage";

export interface ProviderRouteDeps {
  door: DoorDeps;
  auth: (req: Request) => Promise<Caller>;
  provider: ProviderUsageDeps;
  actions: AdminActionStore;
  cors?: CorsOptions;
  rateLimits?: { read?: number; write?: number };
}

export const saveProviderTokenSchema = z
  .object({
    token: z
      .string()
      .trim()
      .min(8, "Token is too short")
      .max(512, "Token is too long")
      .regex(/^\S+$/, "Token must not contain spaces"),
  })
  .strict();

type SuperAdminSession = Extract<Caller, { kind: "session" }>;

function assertSuperAdminSession(caller: Caller): asserts caller is SuperAdminSession {
  if (caller.kind !== "session" || caller.role !== "super_admin") {
    throw new DomainError("insufficient_scope");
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
  action: "provider_credential.save" | "provider_credential.clear";
  payload: unknown;
}

async function audited<T>(
  deps: ProviderRouteDeps,
  ctx: RequestContext,
  meta: AuditedMeta,
  run: () => Promise<T>,
): Promise<T> {
  const claim = await deps.actions.claim({
    actorKind: "session",
    actorId: (ctx.caller as SuperAdminSession).userId,
    actorRole: "super_admin",
    action: meta.action,
    moduleKey: null,
    targetKind: "provider_credential",
    targetId: "vercel",
    payloadHash: fingerprintOf(meta.payload),
    requestId: ctx.requestId,
    via: "panel",
  });

  try {
    const value = await run();
    await deps.actions.complete(claim.id, "succeeded", { targetId: "vercel" });
    return value;
  } catch (error) {
    await deps.actions.complete(claim.id, refusalOutcome(error), {
      errorCode: errorCodeOf(error),
    });
    throw error;
  }
}

function readOptions(deps: ProviderRouteDeps) {
  return {
    scopes: ["settings:read"],
    auth: deps.auth,
    cors: deps.cors,
    rateLimit: { identity: "user" as const, limit: deps.rateLimits?.read ?? DEFAULT_READ_LIMIT },
  };
}

function writeOptions(deps: ProviderRouteDeps, schema?: z.ZodType) {
  return {
    scopes: ["settings:write"],
    auth: deps.auth,
    cors: deps.cors,
    ...(schema ? { schema } : {}),
    rateLimit: { identity: "user" as const, limit: deps.rateLimits?.write ?? DEFAULT_WRITE_LIMIT },
  };
}

/** GET /settings/provider — super_admin view with the cached read and its age. */
export function providerStatusRoute(deps: ProviderRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, readOptions(deps), deps.door, async (ctx) => {
      assertSuperAdminSession(ctx.caller);
      const view = await readProviderConsumption(deps.provider);
      return { provider: view } as unknown as JsonValue;
    });
}

/** PUT /settings/provider/credentials — verify, encrypt and store the token. */
export function saveProviderTokenRoute(deps: ProviderRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, writeOptions(deps, saveProviderTokenSchema), deps.door, async (ctx) => {
      assertSuperAdminSession(ctx.caller);
      const caller = ctx.caller;
      const input = ctx.body as z.infer<typeof saveProviderTokenSchema>;
      return audited(
        deps,
        ctx,
        { action: "provider_credential.save", payload: { provider: "vercel" } },
        async () => {
          const view: ProviderConsumptionView = await saveProviderToken(deps.provider, {
            token: input.token,
            updatedBy: caller.userId,
          });
          return { provider: view } as unknown as JsonValue;
        },
      );
    });
}

/** DELETE /settings/provider/credentials — clear the token and its cache. */
export function clearProviderTokenRoute(deps: ProviderRouteDeps) {
  return (req: Request): Promise<Response> =>
    withDoor(req, writeOptions(deps), deps.door, async (ctx) => {
      assertSuperAdminSession(ctx.caller);
      return audited(
        deps,
        ctx,
        { action: "provider_credential.clear", payload: { provider: "vercel" } },
        async () => {
          const view = await clearProviderToken(deps.provider);
          return { provider: view } as unknown as JsonValue;
        },
      );
    });
}
