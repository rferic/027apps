import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { manifestDigest, validateManifest } from "./manifest";

/** Why a package cannot be offered: the Core would reject it anyway. */
export type ModulePackageReason = "invalid_manifest" | "key_mismatch";

/**
 * Listing metadata for one package folder: no absolute path and no manifest
 * content leaves this module. The folder is the identity; the manifest key is
 * only a claim until it matches. `digest` exists only on valid packages, so an
 * installer can compare it against the installed row without trusting the rest.
 */
export interface ModulePackage {
  /** First-level folder name, the package's identity and the install key. */
  id: string;
  /** Manifest key, or the best-effort field when the manifest cannot be trusted. */
  key: string;
  name: string;
  version: string;
  description: string;
  /** `true` when the manifest is valid and its key matches the folder. */
  valid: boolean;
  reason?: ModulePackageReason;
  branding: { color: string; icon: string | null };
  /** `manifestDigest(validateManifest(...))`, only for valid packages. */
  digest?: string;
}

interface PackageFields {
  key: string;
  name: string;
  version: string;
  description: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

/**
 * Best-effort fields for a manifest that may fail validation: every missing
 * field falls back to the folder name, never to a path.
 */
function readFields(value: unknown, fallback: string): PackageFields {
  if (!isRecord(value)) {
    return { key: fallback, name: fallback, version: fallback, description: fallback };
  }
  const branding = isRecord(value.branding) ? value.branding : {};
  return {
    key: readString(value.key) ?? fallback,
    name: readString(value.name) ?? fallback,
    version: readString(value.version) ?? fallback,
    description: readString(branding.description) ?? fallback,
  };
}

/** A package folder we cannot trust, with best-effort fields and default branding. */
function untrusted(
  directory: string,
  fields: PackageFields,
  reason: ModulePackageReason,
): ModulePackage {
  return {
    id: directory,
    ...fields,
    valid: false,
    reason,
    branding: { color: "emerald", icon: null },
  };
}

/** `ENOENT` means the folder is not a package; every other error is a broken one. */
function isMissingFile(error: unknown): boolean {
  return error instanceof Error && (error as NodeJS.ErrnoException).code === "ENOENT";
}

/** A package marked `027apps.devOnly` never reaches a production catalog. */
async function isDevOnly(root: string, directory: string): Promise<boolean> {
  try {
    const raw = JSON.parse(
      await readFile(join(root, directory, "package.json"), "utf8"),
    ) as { "027apps"?: { devOnly?: unknown } };
    return raw?.["027apps"]?.devOnly === true;
  } catch {
    return false;
  }
}

async function readPackage(root: string, directory: string): Promise<ModulePackage | null> {
  if (process.env.NODE_ENV === "production" && (await isDevOnly(root, directory))) return null;
  const folderFallback: PackageFields = {
    key: directory,
    name: directory,
    version: directory,
    description: directory,
  };
  let text: string;
  try {
    text = await readFile(join(root, directory, "manifest.json"), "utf8");
  } catch (error) {
    return isMissingFile(error) ? null : untrusted(directory, folderFallback, "invalid_manifest");
  }

  let raw: unknown;
  try {
    raw = JSON.parse(text) as unknown;
  } catch {
    return untrusted(directory, folderFallback, "invalid_manifest");
  }

  const fields = readFields(raw, directory);
  try {
    const manifest = validateManifest(raw);
    if (manifest.key !== directory) {
      return untrusted(directory, fields, "key_mismatch");
    }
    return {
      id: directory,
      key: manifest.key,
      name: manifest.name,
      version: manifest.version,
      description: manifest.branding.description,
      valid: true,
      branding: { color: manifest.branding.color, icon: manifest.branding.icon },
      digest: manifestDigest(manifest),
    };
  } catch {
    return untrusted(directory, fields, "invalid_manifest");
  }
}

/**
 * Trusted packages present under `root`: the first-level directories that ship
 * a `manifest.json`, validated with the Core schema so the panel, the installer
 * and the app cannot disagree about what is installable. A missing or unreadable
 * root is an empty list, not an error.
 */
export async function discoverModulePackages(root: string): Promise<ModulePackage[]> {
  let entries;
  try {
    entries = await readdir(root, { withFileTypes: true });
  } catch {
    return [];
  }

  const directories = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const packages = await Promise.all(directories.map((directory) => readPackage(root, directory)));

  return packages.filter((pkg): pkg is ModulePackage => pkg !== null);
}
