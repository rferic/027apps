import type { ModuleManifest } from "@027apps/core/modules/manifest.js";
import { getInfra } from "@/lib/api/door";
import { loadModuleManifest } from "@/lib/module-manifests";
import { MCP_MODULES, type McpModuleDefinition } from "./modules";

/** What the consent and Connections screens show about one MCP module. */
export interface McpModuleInfo {
  key: string;
  slug: string;
  /**
   * The name resolved for the caller's language: the instance's rename
   * (`module_registry.public_names[locale]`), or the package's own name.
   */
  name: string;
  /**
   * The package's sentence, which the manifest contract declares in English
   * only. Empty for every other language: the screen never hands a reader
   * English text inside their own UI.
   */
  description: string;
}

/** The instance's renames per module, keyed by module key. */
type NamesByModule = ReadonlyMap<string, Record<string, string>>;

/** A stored `public_names` map; a malformed or older value is simply empty. */
function readPublicNames(value: unknown): Record<string, string> {
  let raw: unknown = value;
  if (typeof raw === "string") {
    try {
      raw = JSON.parse(raw);
    } catch {
      return {};
    }
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const names: Record<string, string> = {};
  for (const [locale, entry] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof entry !== "string") continue;
    const text = entry.trim();
    if (text !== "") names[locale] = text;
  }
  return names;
}

/**
 * The instance's renames, read once for every module the screens ask about.
 * A failed read is empty on purpose: the package names still render, and a
 * rename is cosmetic, never a reason to fail the consent request.
 */
async function registryPublicNames(keys: readonly string[]): Promise<NamesByModule> {
  const names = new Map<string, Record<string, string>>();
  try {
    const { settingsDeps } = await getInfra();
    const { rows } = await settingsDeps.db.query(
      "select key, public_names from public.module_registry where key = any($1::text[])",
      [keys],
    );
    for (const row of rows) {
      names.set(String(row.key), readPublicNames(row.public_names));
    }
  } catch {
    return names;
  }
  return names;
}

/**
 * One module as the screens present it. `mcp.description` is declared in
 * English by the manifest contract, so only the English UI shows it; a
 * translated name is the instance's rename for that language and never falls
 * back to another language.
 */
export function mcpModuleInfoFor(
  definition: Pick<McpModuleDefinition, "key" | "slug">,
  manifest: ModuleManifest | null,
  locale: string,
  publicNames: Record<string, string> = {},
): McpModuleInfo {
  const renamed = publicNames[locale]?.trim();
  return {
    key: definition.key,
    slug: definition.slug,
    name: renamed || manifest?.name || definition.slug,
    description: locale === "en" ? (manifest?.mcp?.description ?? "") : "",
  };
}

/**
 * The modules this instance serves over MCP, named for `locale`. Server-only
 * (reads the package manifests and the registry); the manifest is the source of
 * truth for what exists, so a new module needs no screen change.
 */
export async function mcpModuleInfos(locale: string): Promise<McpModuleInfo[]> {
  const names = await registryPublicNames(MCP_MODULES.map((definition) => definition.key));
  return Promise.all(
    MCP_MODULES.map(async (definition) => {
      const manifest = await loadModuleManifest(definition.key);
      return mcpModuleInfoFor(definition, manifest, locale, names.get(definition.key) ?? {});
    }),
  );
}
