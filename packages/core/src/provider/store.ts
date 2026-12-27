/**
 * Storage port for the provider credential and its last-read cache
 * (`provider_credentials` + `provider_usage_cache`, migration 0057).
 *
 * - `provider_credentials` holds the AES-256-GCM ciphertext (`crypto.ts`, AAD
 *   bound to `provider_tokens.<provider>`) and the suffix every view may show;
 *   the plaintext token is write-only and never returned by any API.
 * - `provider_usage_cache` keeps the normalized last read (bounded charge and
 *   metric summaries, never the raw provider body) with `read_at` so the panel
 *   shows its age instead of hitting the provider on every visit.
 * - Both tables are server-internal: RLS enabled with no policies and all
 *   privileges revoked from anon/authenticated.
 */

import type { QueryClient } from "../api/rate-limit-storage";
import type { DailyCharge, ProviderId, ProviderMetric, ProviderOutcomeState } from "./adapter";

export interface ProviderCredentialRecord {
  provider: ProviderId;
  /** `v1:<iv>:<tag>:<ciphertext>`; never returned to a client. */
  tokenEncrypted: string;
  /** Last four characters of the token: the only fragment a view shows. */
  tokenSuffix: string;
  updatedAt: string;
  updatedBy: string | null;
  /** Display name of the profile that saved it, when still present. */
  updatedByName: string | null;
}

export interface ProviderSnapshotRecord {
  state: ProviderOutcomeState;
  readAt: string;
  currency: string | null;
  charges: DailyCharge[];
  metrics: ProviderMetric[];
  errorCode: string | null;
}

export interface ProviderStore {
  getCredential(provider: ProviderId): Promise<ProviderCredentialRecord | null>;
  saveCredential(
    record: Pick<ProviderCredentialRecord, "provider" | "tokenEncrypted" | "tokenSuffix" | "updatedAt" | "updatedBy"> & {
      updatedByName?: string | null;
    },
  ): Promise<void>;
  deleteCredential(provider: ProviderId): Promise<void>;
  getCache(provider: ProviderId): Promise<ProviderSnapshotRecord | null>;
  saveCache(provider: ProviderId, snapshot: ProviderSnapshotRecord): Promise<void>;
  deleteCache(provider: ProviderId): Promise<void>;
}

const GET_CREDENTIAL_SQL = `
  SELECT c.provider, c.token_encrypted, c.token_suffix, c.updated_at,
         c.updated_by, p.display_name AS updated_by_name
    FROM public.provider_credentials c
    LEFT JOIN public.profiles p ON p.id = c.updated_by
   WHERE c.provider = $1
`;

const SAVE_CREDENTIAL_SQL = `
  INSERT INTO public.provider_credentials
    (provider, token_encrypted, token_suffix, updated_at, updated_by)
  VALUES ($1, $2, $3, $4, $5)
  ON CONFLICT (provider) DO UPDATE
     SET token_encrypted = excluded.token_encrypted,
         token_suffix = excluded.token_suffix,
         updated_at = excluded.updated_at,
         updated_by = excluded.updated_by
`;

const DELETE_CREDENTIAL_SQL = `DELETE FROM public.provider_credentials WHERE provider = $1`;

const GET_CACHE_SQL = `
  SELECT outcome, read_at, currency, charges, metrics, error_code
    FROM public.provider_usage_cache
   WHERE provider = $1
`;

const SAVE_CACHE_SQL = `
  INSERT INTO public.provider_usage_cache
    (provider, outcome, read_at, currency, charges, metrics, error_code)
  VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7)
  ON CONFLICT (provider) DO UPDATE
     SET outcome = excluded.outcome,
         read_at = excluded.read_at,
         currency = excluded.currency,
         charges = excluded.charges,
         metrics = excluded.metrics,
         error_code = excluded.error_code
`;

const DELETE_CACHE_SQL = `DELETE FROM public.provider_usage_cache WHERE provider = $1`;

const OUTCOMES: readonly ProviderOutcomeState[] = [
  "ok",
  "no_billing",
  "no_data",
  "invalid_credentials",
  "provider_error",
];

function isoString(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return typeof value === "string" ? value : new Date(0).toISOString();
}

function asOutcome(value: unknown): ProviderOutcomeState {
  return typeof value === "string" && (OUTCOMES as readonly string[]).includes(value)
    ? (value as ProviderOutcomeState)
    : "provider_error";
}

function readCharges(value: unknown): DailyCharge[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return [];
    const row = entry as Record<string, unknown>;
    if (typeof row.date !== "string" || typeof row.amountMicros !== "number") return [];
    return [{ date: row.date, amountMicros: row.amountMicros }];
  });
}

function readMetrics(value: unknown): ProviderMetric[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (typeof entry !== "object" || entry === null) return [];
    const row = entry as Record<string, unknown>;
    if (typeof row.key !== "string" || typeof row.value !== "number") return [];
    return [{ key: row.key, value: row.value, unit: typeof row.unit === "string" ? row.unit : "" }];
  });
}

function cacheFromRow(row: Record<string, unknown>): ProviderSnapshotRecord {
  return {
    state: asOutcome(row.outcome),
    readAt: isoString(row.read_at),
    currency: typeof row.currency === "string" ? row.currency : null,
    charges: readCharges(row.charges),
    metrics: readMetrics(row.metrics),
    errorCode: typeof row.error_code === "string" ? row.error_code : null,
  };
}

/** Postgres adapter over the two provider tables. */
export function createPostgresProviderStore(client: QueryClient): ProviderStore {
  return {
    async getCredential(provider) {
      const { rows } = await client.query(GET_CREDENTIAL_SQL, [provider]);
      const row = rows[0];
      if (!row) return null;
      return {
        provider: String(row.provider) as ProviderId,
        tokenEncrypted: String(row.token_encrypted),
        tokenSuffix: String(row.token_suffix),
        updatedAt: isoString(row.updated_at),
        updatedBy: typeof row.updated_by === "string" ? row.updated_by : null,
        updatedByName: typeof row.updated_by_name === "string" ? row.updated_by_name : null,
      };
    },

    async saveCredential(record) {
      await client.query(SAVE_CREDENTIAL_SQL, [
        record.provider,
        record.tokenEncrypted,
        record.tokenSuffix,
        record.updatedAt,
        record.updatedBy,
      ]);
    },

    async deleteCredential(provider) {
      await client.query(DELETE_CREDENTIAL_SQL, [provider]);
    },

    async getCache(provider) {
      const { rows } = await client.query(GET_CACHE_SQL, [provider]);
      return rows[0] ? cacheFromRow(rows[0]) : null;
    },

    async saveCache(provider, snapshot) {
      await client.query(SAVE_CACHE_SQL, [
        provider,
        snapshot.state,
        snapshot.readAt,
        snapshot.currency,
        JSON.stringify(snapshot.charges),
        JSON.stringify(snapshot.metrics),
        snapshot.errorCode,
      ]);
    },

    async deleteCache(provider) {
      await client.query(DELETE_CACHE_SQL, [provider]);
    },
  };
}

export interface InMemoryProviderStore extends ProviderStore {
  /** Test read side: the stored credential, ciphertext included. */
  rawCredential(provider: ProviderId): ProviderCredentialRecord | null;
  /** Test read side: the cached snapshot. */
  rawCache(provider: ProviderId): ProviderSnapshotRecord | null;
}

/** In-memory implementation for tests and hosts without Postgres. */
export function createInMemoryProviderStore(): InMemoryProviderStore {
  const credentials = new Map<ProviderId, ProviderCredentialRecord>();
  const caches = new Map<ProviderId, ProviderSnapshotRecord>();

  return {
    async getCredential(provider) {
      const row = credentials.get(provider);
      return row ? { ...row } : null;
    },

    async saveCredential(record) {
      const previous = credentials.get(record.provider);
      const supplied = (record as Partial<ProviderCredentialRecord>).updatedByName;
      credentials.set(record.provider, {
        ...record,
        updatedByName: supplied !== undefined ? supplied : (previous?.updatedByName ?? null),
      });
    },

    async deleteCredential(provider) {
      credentials.delete(provider);
    },

    async getCache(provider) {
      const row = caches.get(provider);
      return row ? { ...row, charges: [...row.charges], metrics: [...row.metrics] } : null;
    },

    async saveCache(provider, snapshot) {
      caches.set(provider, {
        ...snapshot,
        charges: [...snapshot.charges],
        metrics: [...snapshot.metrics],
      });
    },

    async deleteCache(provider) {
      caches.delete(provider);
    },

    rawCredential(provider) {
      const row = credentials.get(provider);
      return row ? { ...row } : null;
    },

    rawCache(provider) {
      const row = caches.get(provider);
      return row ? { ...row } : null;
    },
  };
}
