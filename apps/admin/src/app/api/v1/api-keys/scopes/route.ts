import { apiKeyScopesRoute } from "@027apps/core/api-keys/api.js";
import { apiKeysRouteDeps } from "@/lib/api-keys-route-deps";

/** GET /api/v1/api-keys/scopes — the allowlist the Core enforces, read-only. */
export async function GET(req: Request) {
  return apiKeyScopesRoute(await apiKeysRouteDeps())(req);
}
