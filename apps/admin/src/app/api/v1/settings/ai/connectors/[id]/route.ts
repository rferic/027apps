import { archiveAiConnectorRoute, updateAiConnectorRoute } from "@027apps/core/ai/api.js";
import { aiConnectorRouteDeps } from "@/lib/ai-connector-route-deps";

/** PATCH/DELETE /api/v1/settings/ai/connectors/{id} — edit and archive. */
export async function PATCH(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return updateAiConnectorRoute(await aiConnectorRouteDeps())(req, id);
}

export async function DELETE(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return archiveAiConnectorRoute(await aiConnectorRouteDeps())(req, id);
}
