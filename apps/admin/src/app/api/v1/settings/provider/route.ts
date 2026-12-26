import { providerStatusRoute } from "@027apps/core/provider/api.js";
import { providerRouteDeps } from "@/lib/provider-route-deps";

/** GET /api/v1/settings/provider — super_admin cached consumption view. */
export async function GET(req: Request) {
  return providerStatusRoute(await providerRouteDeps())(req);
}
