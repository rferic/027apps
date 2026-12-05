import { createSettingsEncryption } from "@027apps/core/crypto.js";

/** AAD slot that binds the ciphertext to "this is a restore target, nothing else". */
export const RESTORE_TARGET_SLOT = "backup_restore.target_url";

/**
 * Postgres URL without credentials, normalised for comparison:
 * `host:port/database`. Returns null for anything that is not a Postgres URL,
 * so a malformed value never reaches the dispatcher.
 */
export function normalizeTargetUrl(raw: string): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "postgres:" && url.protocol !== "postgresql:") return null;
    const database = url.pathname.replace(/^\//, "");
    if (!url.hostname || !database) return null;
    // A trailing dot is the DNS root and must not turn production into a
    // "different" database.
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    return `${host}:${url.port || "5432"}/${database}`;
  } catch {
    return null;
  }
}

/** True when both URLs point at the same database, regardless of credentials/params. */
export function isSameDatabase(left: string, right: string): boolean {
  const a = normalizeTargetUrl(left);
  return a !== null && a === normalizeTargetUrl(right);
}

function encryption() {
  return createSettingsEncryption(process.env.SETTINGS_ENCRYPTION_KEY ?? "");
}

/** Encrypts for storage. Null means the master key is missing: the action fails closed. */
export async function encryptTargetUrl(target: string): Promise<string | null> {
  return encryption().encrypt(target, RESTORE_TARGET_SLOT);
}

export async function decryptTargetUrl(value: string): Promise<string | null> {
  return encryption().decrypt(value, RESTORE_TARGET_SLOT);
}
