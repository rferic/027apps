import { withDoor } from "@027apps/core/api/door.js";
import { importPreviewSchema } from "@027apps/owe-no/domain/requests.js";
import { canonicalOweRoute, json, oweDeps } from "@/lib/owe-no";
import { previewImportView } from "@/lib/owe-no-operations";

/** POST /api/v1/oweno/groups/{id}/imports/preview — dry run, writes nothing. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { door, auth, owe, callerId } = await oweDeps();
  return withDoor(
    req,
    {
      scopes: ["expenses:read_write"],
      moduleKey: "owe-no",
      auth,
      schema: importPreviewSchema,
      rateLimit: { identity: "user", limit: 10, route: canonicalOweRoute(req) },
    },
    door,
    async (ctx) => {
      const body = ctx.body as { csv: string };
      return json(await previewImportView({ owe, userId: callerId(ctx.caller) }, id, body.csv));
    },
  );
}
