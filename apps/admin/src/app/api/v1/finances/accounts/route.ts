import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { createAccount, listAccountsForPanel } from "@027apps/finances/accounts.js";
import { financesDeps, isPanelAdmin, json, routeOf } from "@/lib/finances";

const createAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    base_currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
    owner_email: z
      .string()
      .trim()
      .max(320)
      .regex(/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/)
      .optional(),
  })
  .strict();

function requireIdempotencyKey(req: Request): string {
  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  if (key === "") throw new DomainError("validation_failed", "Idempotency-Key header is required");
  return key;
}

/** GET /api/v1/finances/accounts — accounts and role visible to the caller. */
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
      // Public API contract for the panel, PWA and app: only the caller's
      // active memberships. Panel server pages that need the instance-wide
      // list (orphaned-account rescue) call the loader with `includeAll`.
      const accounts = await listAccountsForPanel(finances, callerId(ctx.caller));
      return json({ accounts });
    },
  );
}

/** POST /api/v1/finances/accounts — create a shared account; caller (or a panel admin's named user) is owner. */
export async function POST(req: Request) {
  const { door, auth, finances, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
      auth,
      schema: createAccountSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = requireIdempotencyKey(req);
      const body = ctx.body as {
        name: string;
        base_currency: string;
        owner_email?: string;
      };
      const role = isPanelAdmin(ctx.caller) ? ctx.caller.role : "user";
      const account = await createAccount(
        finances,
        { userId: callerId(ctx.caller), role },
        body,
        { idempotencyKey },
      );
      return { status: 201, body: json({ account }) };
    },
  );
}
