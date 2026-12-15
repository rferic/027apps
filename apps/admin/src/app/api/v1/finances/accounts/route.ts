import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { createAccount, listAccountsForPanel } from "@027apps/finanzas/accounts.js";
import { finanzasDeps, isPanelAdmin, json, routeOf } from "@/lib/finanzas";

const createAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    base_currency: z.string().trim().regex(/^[A-Za-z]{3}$/),
  })
  .strict();

function requireIdempotencyKey(req: Request): string {
  const key = req.headers.get("idempotency-key")?.trim() ?? "";
  if (key === "") throw new DomainError("validation_failed", "Idempotency-Key header is required");
  return key;
}

/** GET /api/v1/finances/accounts — accounts and role visible to the caller. */
export async function GET(req: Request) {
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read"],
      moduleKey: "finanzas",
      auth,
      rateLimit: { identity: "user", limit: 120, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const accounts = await listAccountsForPanel(finanzas, callerId(ctx.caller), {
        includeAll: isPanelAdmin(ctx.caller),
      });
      return json({ accounts });
    },
  );
}

/** POST /api/v1/finances/accounts — create a shared account; caller is owner. */
export async function POST(req: Request) {
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read_write"],
      moduleKey: "finanzas",
      auth,
      schema: createAccountSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = requireIdempotencyKey(req);
      const body = ctx.body as { name: string; base_currency: string };
      const account = await createAccount(finanzas, callerId(ctx.caller), body, {
        idempotencyKey,
      });
      return { status: 201, body: json({ account }) };
    },
  );
}
