import {
  readProviderConsumption,
  type ProviderConsumptionView,
} from "@027apps/core/provider/usage.js";
import { providerRouteDeps } from "@/lib/provider-route-deps";

export type ProviderConsumptionResult =
  | { ok: true; view: ProviderConsumptionView }
  | { ok: false; code?: string; requestId?: string };

/**
 * Server-side loader for Settings → Provider usage. The page has already run
 * `requirePanel("super_admin")`; the service reads the cache or calls the
 * provider once when it is stale. A missing `PROVIDER_TOKEN_KEY` is not an
 * error here: the view reports `writable: false` and the section explains it.
 */
export async function loadProviderConsumption(): Promise<ProviderConsumptionResult> {
  try {
    const deps = await providerRouteDeps();
    const view = await readProviderConsumption(deps.provider);
    return { ok: true, view };
  } catch {
    return { ok: false, code: "internal" };
  }
}
