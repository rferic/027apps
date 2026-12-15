import { listAiConnectorModelsRoute } from "@027apps/core/ai/api.js";
import { aiConnectorRouteDeps } from "@/lib/ai-connector-route-deps";

/** GET /api/v1/settings/ai/connectors/{id}/models — provider model catalogue. */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return listAiConnectorModelsRoute(await aiConnectorRouteDeps())(req, id);
}
