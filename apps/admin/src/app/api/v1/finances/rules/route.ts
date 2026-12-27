import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { createRule, listRules } from "@027apps/finances/rules-admin.js";
import { financesDeps, json, routeOf } from "@/lib/finances";

const listQuerySchema = z.object({ account_id: z.uuid().optional() }).strict();

const createRuleSchema = z
  .object({
    account_id: z.uuid(),
    pattern: z.string().trim().min(1).max(300),
    category_key: z.string().trim().min(1).max(64),
    match: z.enum(["exact", "prefix", "contains"]).optional(),
    nature: z.enum(["one_off", "subscription", "refund", "fee", "transfer"]).optional(),
    recurring: z.enum(["yes", "no"]).optional(),
    cost_type: z.enum(["fixed", "variable"]).optional(),
    beneficiary: z.enum(["me", "partner", "children", "household", "others"]).optional(),
    reimbursable: z.enum(["yes", "no", "pending"]).optional(),
    envelope_id: z.uuid().nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict();

function requireIdempotencyKey(req: Request): string {
  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  if (key === "") throw new DomainError("validation_failed", "Idempotency-Key header is required");
  return key;
}

/** GET /api/v1/finances/rules — rules visible to the caller, optional account filter. */
export async function GET(req: Request) {
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read"],
      moduleKey: "finances",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const raw = Object.fromEntries(ctx.searchParams);
      const parsed = listQuerySchema.safeParse(raw);
      if (!parsed.success) {
        throw new DomainError("validation_failed", "Validation failed", parsed.error.flatten());
      }
      const rules = await listRules(finances, callerId(ctx.caller), {
        accountId: parsed.data.account_id ?? null,
      });
      return json({ rules });
    },
  );
}

/** POST /api/v1/finances/rules — create a manual rule (owner or member). */
export async function POST(req: Request) {
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: createRuleSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = requireIdempotencyKey(req);
      const body = ctx.body as z.output<typeof createRuleSchema>;
      const rule = await createRule(finances, callerId(ctx.caller), body, {
        idempotencyKey,
      });
      return { status: 201, body: json({ rule }) };
    },
  );
}
