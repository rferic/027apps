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

/**
 * Supabase project ref, whatever alias the URL uses: the direct host
 * (`db.<ref>.supabase.co`), the API host (`<ref>.supabase.co`) or the pooler
 * user (`postgres.<ref>`). The same database has three different strings, so
 * comparing hosts alone would let production through.
 */
export function supabaseProjectRef(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/\.$/, "");
    const direct = host.match(/^db\.([a-z0-9]+)\.supabase\.co$/);
    if (direct?.[1]) return direct[1];
    const api = host.match(/^([a-z0-9]+)\.supabase\.co$/);
    if (api?.[1]) return api[1];
    const user = decodeURIComponent(url.username);
    return user.match(/^postgres\.([a-z0-9]+)$/)?.[1] ?? null;
  } catch {
    return null;
  }
}

/**
 * Every ref this deployment must never restore into: the current instance's
 * own refs plus `BACKUP_PROTECTED_REFS` (comma-separated). The last one covers
 * previews, whose own `SUPABASE_DB_URL` points at the dev project while the
 * production ref must stay protected.
 */
export function protectedRefsFromEnv(): string[] {
  const refs = new Set<string>();
  for (const url of [process.env.SUPABASE_DB_URL, process.env.NEXT_PUBLIC_SUPABASE_URL]) {
    const ref = supabaseProjectRef(url);
    if (ref) refs.add(ref);
  }
  for (const ref of (process.env.BACKUP_PROTECTED_REFS ?? "").split(",")) {
    const clean = ref.trim().toLowerCase();
    if (clean) refs.add(clean);
  }
  return [...refs];
}

/** Fails closed when there is no production URL or the target's ref is protected. */
export function isProtectedTarget(
  target: string,
  protectedRefs: readonly string[],
  productionUrl: string | null | undefined,
): boolean {
  if (!productionUrl) return true;
  const ref = supabaseProjectRef(target);
  if (ref && protectedRefs.includes(ref)) return true;
  return isSameDatabase(target, productionUrl);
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
