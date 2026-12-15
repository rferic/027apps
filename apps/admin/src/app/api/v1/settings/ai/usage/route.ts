import { aiUsageRoute } from "@027apps/core/ai/api.js";
import { aiConnectorRouteDeps } from "@/lib/ai-connector-route-deps";

/** GET /api/v1/settings/ai/usage — admin-only usage ledger metadata. */
export async function GET(req: Request) {
  return aiUsageRoute(await aiConnectorRouteDeps())(req);
}
