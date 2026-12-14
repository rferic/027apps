import { createAiConnectorRoute, listAiConnectorsRoute } from "@027apps/core/ai/api.js";
import { aiConnectorRouteDeps } from "@/lib/ai-connector-route-deps";

/** GET/POST /api/v1/settings/ai/connectors — admin list and create. */
export async function GET(req: Request) {
  return listAiConnectorsRoute(await aiConnectorRouteDeps())(req);
}

export async function POST(req: Request) {
  return createAiConnectorRoute(await aiConnectorRouteDeps())(req);
}
