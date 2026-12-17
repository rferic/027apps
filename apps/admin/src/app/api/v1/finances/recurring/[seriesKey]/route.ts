import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import {
  clearRecurringStatus,
  setRecurringStatus,
} from "@027apps/finances/recurring.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";

const accountQuerySchema = z.object({ account_id: z.uuid() }).strict();
const bodySchema = z.object({ status: z.enum(["confirmed", "muted"]) }).strict();

function accountIdOf(searchParams: URLSearchParams): string {
  const parsed = accountQuerySchema.safeParse({
    account_id: searchParams.get("account_id") ?? "",
  });
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Validation failed", parsed.error.flatten());
  }
  return parsed.data.account_id;
}

function seriesKeyOf(raw: string): string {
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

/**
 * PUT /api/v1/finances/recurring/{seriesKey}?account_id=… — confirm or mute a
 * recurring series (owner or member). Idempotent upsert; the status survives
 * reloads and devices until muted is restored or confirmed again.
 */
export async function PUT(req: Request, { params }: { params: Promise<{ seriesKey: string }> }) {
  const { seriesKey } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: bodySchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const accountId = accountIdOf(ctx.searchParams);
      const body = ctx.body as { status: "confirmed" | "muted" };
      const override = await setRecurringStatus(
        finances,
        callerId(ctx.caller),
        accountId,
        seriesKeyOf(seriesKey),
        { status: body.status },
      );
      return noStoreJson({ override });
    },
  );
}

/**
 * DELETE /api/v1/finances/recurring/{seriesKey}?account_id=… — restore a series
 * to `detected` by removing its override (owner or member). Idempotent: a
 * missing override is 204.
 */
export async function DELETE(req: Request, { params }: { params: Promise<{ seriesKey: string }> }) {
  const { seriesKey } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const accountId = accountIdOf(ctx.searchParams);
      await clearRecurringStatus(
        finances,
        callerId(ctx.caller),
        accountId,
        seriesKeyOf(seriesKey),
      );
      return new Response(null, { status: 204 });
    },
  );
}
