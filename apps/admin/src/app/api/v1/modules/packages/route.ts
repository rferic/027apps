import { modulePackagesRoute } from "@027apps/core/modules/api.js";
import { modulesRouteDeps } from "@/lib/modules-route-deps";

/**
 * GET /api/v1/modules/packages — the packages present on the server, with their
 * branding and install state, for the app's module picker (admins).
 *
 * `packages` is a static segment, so Next.js resolves this route before the
 * dynamic `/modules/{key}` one: a GET to `/modules/packages` never reaches
 * `moduleRoute` and can never be read as a module called "packages".
 */
export async function GET(req: Request) {
  return modulePackagesRoute(await modulesRouteDeps())(req);
}
