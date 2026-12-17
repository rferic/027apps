import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { deleteBudget, upsertBudget } from "@027apps/finances/budgets.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";

const accountQuerySchema = z.object({ account_id: z.uuid() }).strict();
const bodySchema = z.object({ amount_minor: z.number() }).strict();

function accountIdOf(searchParams: URLSearchParams): string {
  const parsed = accountQuerySchema.safeParse({
    account_id: searchParams.get("account_id") ?? "",
  });
  if (!parsed.success) {
    throw new DomainError("validation_failed", "Validation failed", parsed.error.flatten());
  }
  return parsed.data.account_id;
}

/**
 * PUT /api/v1/finances/budgets/{groupKey}?account_id=… — create or replace the
 * monthly budget of a personal-spending category group (owner or member).
 */
export async function PUT(req: Request, { params }: { params: Promise<{ groupKey: string }> }) {
  const { groupKey } = await params;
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
      const body = ctx.body as { amount_minor: number };
      const budget = await upsertBudget(finances, callerId(ctx.caller), accountId, groupKey, {
        amount_minor: body.amount_minor,
      });
      return noStoreJson({ budget });
    },
  );
}

/**
 * DELETE /api/v1/finances/budgets/{groupKey}?account_id=… — remove the monthly
 * budget of a group (owner or member). Idempotent: a missing budget is 204.
 */
export async function DELETE(req: Request, { params }: { params: Promise<{ groupKey: string }> }) {
  const { groupKey } = await params;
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
      await deleteBudget(finances, callerId(ctx.caller), accountId, groupKey);
      return new Response(null, { status: 204 });
    },
  );
}
