import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { confirmImport, confirmImportSchema } from "@027apps/finanzas/confirm.js";
import { listImports } from "@027apps/finanzas/imports.js";
import { finanzasDeps, json, routeOf } from "@/lib/finanzas";

const listQuerySchema = z.object({ account_id: z.uuid().optional() }).strict();

/** GET /api/v1/finances/imports — confirmed import history visible to the caller. */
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
      const raw = Object.fromEntries(ctx.searchParams);
      const parsed = listQuerySchema.safeParse(raw);
      if (!parsed.success) {
        throw new DomainError("validation_failed", "Validation failed", parsed.error.flatten());
      }
      const imports = await listImports(finanzas, callerId(ctx.caller), {
        ...(parsed.data.account_id ? { accountId: parsed.data.account_id } : {}),
      });
      return json({ imports });
    },
  );
}

/** POST /api/v1/finances/imports — confirm the reviewed statement in one transaction. */
export async function POST(req: Request) {
  const { door, auth, finanzas, settingsEncryptionKey, callerId } = await finanzasDeps();
  return withDoor(
    req,
    {
      scopes: ["finanzas:read_write"],
      moduleKey: "finanzas",
      auth,
      schema: confirmImportSchema,
      rateLimit: { identity: "user", limit: 30, route: routeOf(req) },
    },
    door,
    async (ctx) => {
      const idempotencyKey = req.headers.get("idempotency-key")?.trim() ?? "";
      if (idempotencyKey === "") {
        throw new DomainError("validation_failed", "Idempotency-Key header is required");
      }
      const body = ctx.body as Parameters<typeof confirmImport>[2];
      const result = await confirmImport(
        { ...finanzas, settingsEncryptionKey },
        callerId(ctx.caller),
        { ...body, idempotency_key: idempotencyKey },
      );
      return { status: 201, body: json(result) };
    },
  );
}
