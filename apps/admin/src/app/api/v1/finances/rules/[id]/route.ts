import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { deleteRule, updateRule } from "@027apps/finances/rules-admin.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

const updateRuleSchema = z
  .object({
    pattern: z.string().trim().min(1).max(300).optional(),
    category_key: z.string().trim().min(1).max(64).optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one rule field is required",
  });

function requireIdempotencyKey(req: Request): string {
  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  if (key === "") throw new DomainError("validation_failed", "Idempotency-Key header is required");
  return key;
}

/** PATCH /api/v1/finances/rules/{id} — edit pattern/category or silence/reactivate a rule. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: updateRuleSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = requireIdempotencyKey(req);
      const body = ctx.body as { pattern?: string; category_key?: string; active?: boolean };
      const rule = await updateRule(finances, callerId(ctx.caller), id, body, {
        idempotencyKey,
      });
      return json({ rule });
    },
  );
}

/** DELETE /api/v1/finances/rules/{id} — delete a manual rule only. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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
      const idempotencyKey = requireIdempotencyKey(req);
      await deleteRule(finances, callerId(ctx.caller), id, { idempotencyKey });
      return new Response(null, { status: 204 });
    },
  );
}
