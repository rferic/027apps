import { testAiConnectorRoute } from "@027apps/core/ai/api.js";
import { aiConnectorRouteDeps } from "@/lib/ai-connector-route-deps";

/** POST /api/v1/settings/ai/connectors/{id}/test — Probar with a minimal call. */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return testAiConnectorRoute(await aiConnectorRouteDeps())(req, id);
}
