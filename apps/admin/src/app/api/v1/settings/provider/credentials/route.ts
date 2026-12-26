import { clearProviderTokenRoute, saveProviderTokenRoute } from "@027apps/core/provider/api.js";
import { providerRouteDeps } from "@/lib/provider-route-deps";

/** PUT /api/v1/settings/provider/credentials — verify, encrypt and save the token. */
export async function PUT(req: Request) {
  return saveProviderTokenRoute(await providerRouteDeps())(req);
}

/** DELETE /api/v1/settings/provider/credentials — clear the token and cache. */
export async function DELETE(req: Request) {
  return clearProviderTokenRoute(await providerRouteDeps())(req);
}
