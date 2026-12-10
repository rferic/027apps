import { createPostgresAdminActionStore } from "@027apps/core/api/admin-actions.js";
import type { QueryClient } from "@027apps/core/api/rate-limit-storage.js";
import { createInvitationMailer } from "@/lib/email/invitation-mailer";
import type { AdminToolDeps } from "@027apps/core/mcp/admin/catalogue.js";
import { CORE_VERSION } from "@027apps/core/version.js";
import { getInfra, runInTransaction, withTransactionClient } from "@/lib/api/door";
import { invitationServiceDeps } from "@/lib/invitation-service-deps";
import { maintenanceRouteDeps } from "@/lib/maintenance-route-deps";
import { loadModuleManifest, moduleRoot, readModuleFile } from "@/lib/modules";

/**
 * The administration plane's ports, assembled from the same adapters the
 * `/api/v1` routes use: no MCP-only database, no second mailer, no second
 * manifest loader. `actions` is the audit trail the merged `admin_actions`
 * table backs; a tool call claims a row there before its use case runs.
 */
export async function adminMcpDeps(db: QueryClient): Promise<AdminToolDeps> {
  const { settingsDeps } = await getInfra();
  const maintenance = await maintenanceRouteDeps();
  return {
    modules: {
      db: settingsDeps.db,
      withTransaction: runInTransaction,
      readFile: readModuleFile,
      moduleRoot,
      ...(settingsDeps.encryption ? { encryption: settingsDeps.encryption } : {}),
    },
    manifest: loadModuleManifest,
    invitations: await invitationServiceDeps(),
    mailer: createInvitationMailer(),
    users: { db: settingsDeps.db, withTransaction: withTransactionClient },
    settings: settingsDeps,
    maintenance: maintenance.maintenance,
    version: CORE_VERSION,
    actions: createPostgresAdminActionStore(db),
  };
}
