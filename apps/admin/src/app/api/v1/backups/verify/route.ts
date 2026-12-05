import { withDoor } from "@027apps/core/api/door.js";
import { getInfra } from "@/lib/api/door";
import { dispatchWorkflow } from "@/lib/github-dispatch";
import { requireSessionCaller } from "@/lib/session-caller";

/** POST /api/v1/backups/verify — read-only restic check; no history row. */
export async function POST(req: Request) {
  const { deps, auth } = await getInfra();
  return withDoor(
    req,
    { scopes: ["settings:write"], auth, rateLimit: { identity: "user", limit: 5 } },
    deps,
    async (ctx) => {
      requireSessionCaller(ctx.caller);
      const dispatched = await dispatchWorkflow("backup.yml", { verify: "true" });
      if (!dispatched.ok) {
        return Response.json(
          { error: dispatched.code },
          { status: dispatched.code === "not_configured" ? 503 : 502 },
        );
      }
      return Response.json({ ok: true }, { status: 202 });
    },
  );
}
