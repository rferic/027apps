import { getInfra } from "@/lib/api/door";
import { createPostgresAdminActionStore } from "@027apps/core/api/admin-actions.js";
import {
  connectorReferencesFromSettings,
  createPostgresAiConnectorStore,
} from "@027apps/core/ai/connectors.js";
import { createPostgresAiUsageStore } from "@027apps/core/ai/usage.js";
import { createPostgresAiUsageReportReader } from "@027apps/core/ai/usage-report.js";
import { createAiGateway } from "@027apps/core/ai/gateway.js";
import type { AiConnectorRouteDeps } from "@027apps/core/ai/api.js";

/**
 * Connector administration dependencies: the same Postgres pool, encryption
 * port and audit store the other admin routes use. No second database and no
 * second key. `references` reads the modules' AI selection settings so
 * archiving can report a connector that is still chosen as primary or fallback.
 */
export async function aiConnectorRouteDeps(): Promise<AiConnectorRouteDeps> {
  const { deps, auth, settingsDeps } = await getInfra();
  const db = settingsDeps.db;
  const usage = createPostgresAiUsageStore(db, {
    withTransaction: settingsDeps.withTransaction,
  });
  const connectors = {
    store: createPostgresAiConnectorStore(db),
    encryption: settingsDeps.encryption,
    references: connectorReferencesFromSettings(db),
    usage,
  };
  const gateway = createAiGateway({ connectors, usage });
  return {
    door: deps,
    auth,
    connectors,
    actions: createPostgresAdminActionStore(db),
    probe: gateway.probe,
    usageReport: createPostgresAiUsageReportReader(db),
  };
}
