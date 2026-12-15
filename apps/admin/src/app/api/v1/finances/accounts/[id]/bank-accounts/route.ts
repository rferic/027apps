import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { addBankAccount, listBankAccounts } from "@027apps/finanzas/accounts.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

const bankAccountSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    institution: z.string().trim().min(1).max(80).nullable().optional(),
    kind: z.enum(["checking", "savings", "card", "cash"]),
    currency: z.string().trim().regex(/^[A-Za-z]{3}$/).optional(),
    iban_last4: z.string().trim().regex(/^[A-Za-z0-9]{4}$/).nullable().optional(),
  })
  .strict();

/** GET /api/v1/finances/accounts/{id}/bank-accounts — bank accounts of an account. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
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
    async (ctx) =>
      json({ bank_accounts: await listBankAccounts(finanzas, callerId(ctx.caller), id) }),
  );
}

/** POST /api/v1/finances/accounts/{id}/bank-accounts — add a bank account (owner/member). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, finanzas, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read_write"],
      moduleKey: "finanzas",
      auth,
      schema: bankAccountSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = req.headers.get("idempotency-key")?.trim() ?? "";
      if (idempotencyKey === "") {
        throw new DomainError("validation_failed", "Idempotency-Key header is required");
      }
      const body = ctx.body as Parameters<typeof addBankAccount>[3];
      const bankAccount = await addBankAccount(finanzas, callerId(ctx.caller), id, body, {
        idempotencyKey,
      });
      return { status: 201, body: json({ bank_account: bankAccount }) };
    },
  );
}
