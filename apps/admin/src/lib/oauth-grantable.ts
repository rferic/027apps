import { moduleMcpAccessForCaller } from "@027apps/core/modules/service.js";
import type { Caller } from "@027apps/core/api/types.js";
import type { Locale } from "@027apps/i18n/types.js";
import { getInfra } from "@/lib/api/door";
import { mcpModuleInfos, type McpModuleInfo } from "@/lib/mcp/module-info";
import type { PanelUser } from "@/lib/panel-guard";

/**
 * One module the consent screen can offer this account, with the ceiling the
 * instance sets for MCP. `read` or `read_write`: a module hidden from MCP or
 * one the user cannot reach is never offered.
 */
export type GrantableModule = McpModuleInfo & { max: "read" | "read_write" };

/**
 * The modules this account can actually use over MCP, named for `locale`.
 * Server-only (reads the module registry, the user's grants and the package
 * manifests).
 *
 * The consent screen renders exactly this list and its Server Action validates
 * the submitted scopes against it, so the two never tell different stories.
 */
export async function loadGrantableModules(
  user: Pick<PanelUser, "id" | "role">,
  locale: Locale = "en",
): Promise<GrantableModule[]> {
  const { settingsDeps } = await getInfra();
  const caller: Caller = { kind: "session", userId: user.id, role: user.role };
  const infos = await mcpModuleInfos(locale);
  const modules: GrantableModule[] = [];
  for (const info of infos) {
    const access = await moduleMcpAccessForCaller({ db: settingsDeps.db }, caller, info.key);
    if (!access || access.mcp_exposed === "none") continue;
    modules.push({ ...info, max: access.mcp_exposed });
  }
  return modules;
}
