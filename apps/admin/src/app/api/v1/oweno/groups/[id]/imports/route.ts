import { withDoor } from "@027apps/core/api/door.js";
import { importCommitSchema } from "@027apps/owe-no/domain/requests.js";
import type { ImportCommitBody } from "@027apps/owe-no/domain/requests.js";
import { canonicalOweRoute, json, oweDeps } from "@/lib/owe-no";
import { commitImportView, importsView } from "@/lib/owe-no-operations";

/** GET /api/v1/oweno/groups/{id}/imports — batches of this group. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      rateLimit: { identity: "user", limit: 60, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => json(await importsView({ owe, userId: callerId(ctx.caller) }, id)),
  );
}

/** POST /api/v1/oweno/groups/{id}/imports — commit the file in one transaction. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: importCommitSchema,
      rateLimit: { identity: "user", limit: 10, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as ImportCommitBody;
      // A retry after a lost reply carries the same key: the domain answers it
      // with the stored result instead of running the file again.
      const idempotencyKey = req.headers.get("idempotency-key")?.slice(0, 200) || undefined;
      return {
        status: 201,
        body: json(
          await commitImportView({ owe, userId: callerId(ctx.caller) }, id, body, idempotencyKey),
        ),
      };
    },
  );
}
