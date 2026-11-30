import { reorderModulesRoute } from "@027apps/core/modules/api.js";
import { modulesRouteDeps } from "@/lib/modules-route-deps";

/**
 * PATCH /api/v1/modules/order — rewrite the instance catalogue order.
 *
 * `order` is a static segment, so Next.js resolves this route before the
 * dynamic `/modules/{key}` one: a PATCH to `/modules/order` never reaches
 * `moduleRoute` and can never be read as a module called "order"
 * (`route.test.ts` pins the precedence).
 */
export async function PATCH(req: Request) {
  return reorderModulesRoute(await modulesRouteDeps())(req);
}
