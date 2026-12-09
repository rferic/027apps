import { loadModuleManifest } from "@/lib/module-manifests";
import { MCP_MODULES } from "./modules";

/** What the consent and Connections screens show about one MCP module. */
export interface McpModuleInfo {
  key: string;
  slug: string;
  /** The package's public name (NotNow, OweNo). */
  name: string;
  /** `manifest.mcp.description`, the module's own sentence. */
  description: string;
}

/**
 * The modules this instance serves over MCP, with the description they declare.
 * Server-only (reads the package manifests); the manifest is the source of
 * truth, so a new module needs no screen change.
 */
export async function mcpModuleInfos(): Promise<McpModuleInfo[]> {
  return Promise.all(
    MCP_MODULES.map(async (definition) => {
      const manifest = await loadModuleManifest(definition.key);
      return {
        key: definition.key,
        slug: definition.slug,
        name: manifest?.name ?? definition.slug,
        description: manifest?.mcp?.description ?? "",
      };
    }),
  );
}
