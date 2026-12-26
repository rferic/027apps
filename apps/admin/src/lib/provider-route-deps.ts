import { getInfra } from "@/lib/api/door";
import { createPostgresAdminActionStore } from "@027apps/core/api/admin-actions.js";
import { createSettingsEncryption } from "@027apps/core/crypto.js";
import { createPostgresProviderStore } from "@027apps/core/provider/store.js";
import { createVercelAdapter } from "@027apps/core/provider/vercel.js";
import type { ProviderRouteDeps } from "@027apps/core/provider/api.js";

/**
 * Provider consumption route dependencies: the shared Postgres pool, the
 * provider token key (`PROVIDER_TOKEN_KEY`, never `SETTINGS_ENCRYPTION_KEY`,
 * which encrypts instance settings) and the Vercel adapter. A missing key
 * yields `null` so the service fails closed and the panel says so.
 */
export async function providerRouteDeps(): Promise<ProviderRouteDeps> {
  const { deps, auth, settingsDeps } = await getInfra();
  const key = process.env.PROVIDER_TOKEN_KEY;
  return {
    door: deps,
    auth,
    provider: {
      store: createPostgresProviderStore(settingsDeps.db),
      encryption: key ? createSettingsEncryption(key) : null,
      adapter: createVercelAdapter(),
    },
    actions: createPostgresAdminActionStore(settingsDeps.db),
  };
}
