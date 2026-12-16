import { z } from "zod";
import { withDoor } from "@027apps/core/api/door.js";
import { DomainError } from "@027apps/core/errors.js";
import { confirmImport, confirmImportSchema } from "@027apps/finances/confirm.js";
import { listImports } from "@027apps/finances/imports.js";
import { financesDeps, noStoreJson, routeOf } from "@/lib/finances";

const listQuerySchema = z.object({ account_id: z.uuid().optional() }).strict();

/** GET /api/v1/finances/imports — confirmed import history visible to the caller. */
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
      const imports = await listImports(finances, callerId(ctx.caller), {
        ...(parsed.data.account_id ? { accountId: parsed.data.account_id } : {}),
      });
      return noStoreJson({ imports });
    },
  );
}

/** POST /api/v1/finances/imports — confirm the reviewed statement in one transaction. */
export async function POST(req: Request) {
  const { door, auth, finances, settingsEncryptionKey, callerId } = await financesDeps();
  return withDoor(
    req,
    {
      scopes: ["finances:read_write"],
      moduleKey: "finances",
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
        { ...finances, settingsEncryptionKey },
        callerId(ctx.caller),
        { ...body, idempotency_key: idempotencyKey },
      );
      return noStoreJson(result, 201);
    },
  );
}
