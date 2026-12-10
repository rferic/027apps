import { withDoor } from "@027apps/core/api/door.js";
import { createMovementSchema } from "@027apps/owe-no/domain/requests.js";
import type { CreateMovementBody } from "@027apps/owe-no/domain/requests.js";
import { canonicalOweRoute, json, oweDeps } from "@/lib/owe-no";
import { createMovementView, listMovementsView } from "@/lib/owe-no-operations";

/** GET /api/v1/oweno/groups/{id}/movements — history without deleted rows. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    { scopes: ["expenses:read"], moduleKey: "owe-no", auth, rateLimit: { identity: "user", limit: 120, route: canonicalOweRoute(req) } },
    door,
    async (ctx) => {
      // `limit`/`offset` keep the app's list light: the newest slice first.
      const limit = Number(ctx.searchParams.get("limit") ?? "");
      const offset = Number(ctx.searchParams.get("offset") ?? "");
      return json(
        await listMovementsView({ owe, userId: callerId(ctx.caller) }, id, {
          ...(Number.isFinite(limit) && limit > 0 ? { limit } : {}),
          ...(Number.isFinite(offset) && offset > 0 ? { offset } : {}),
        }),
      );
    },
  );
}

/** POST /api/v1/oweno/groups/{id}/movements — an expense or a settlement. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: createMovementSchema,
      rateLimit: { identity: "user", limit: 120, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as CreateMovementBody;
      // A retry after a lost reply carries the same key and must not create a
      // second expense (spec §7). The header is optional for older clients.
      const idempotencyKey = req.headers.get("idempotency-key")?.slice(0, 200) || undefined;
      return {
        status: 201,
        body: json(
          await createMovementView({ owe, userId: callerId(ctx.caller) }, id, body, idempotencyKey),
        ),
      };
    },
  );
}
