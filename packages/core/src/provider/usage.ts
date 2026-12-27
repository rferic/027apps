/**
 * Provider consumption service: token storage, verification, cached reads and
 * the five distinguishable outcomes the panel must show.
 *
 * Decisions (sprint 22, task 15):
 * - The token lives encrypted in `provider_credentials`, never in an env var:
 *   the panel configures it. AES-256-GCM comes from `crypto.ts` with
 *   `PROVIDER_TOKEN_KEY`; without a usable key the section writes nothing and
 *   reports itself non-writable.
 * - Saving verifies the token with a real provider call; a refused or silent
 *   token is never stored.
 * - No view, response, cache row or log line carries the token or its
 *   ciphertext: only the suffix (`tokenSuffix`), `updatedAt` and the profile
 *   that saved it.
 * - Reads are cached with `readAt` so opening the section does not hit the
 *   provider every time; successful reads stay fresh for an hour, failures for
 *   five minutes so a recovered provider is noticed soon.
 */

import { DomainError } from "../errors";
import type { EncryptionKeyPort } from "../crypto";
import type {
  DailyCharge,
  ProviderAdapter,
  ProviderId,
  ProviderMetric,
  ProviderOutcomeState,
} from "./adapter";
import type { ProviderCredentialRecord, ProviderSnapshotRecord, ProviderStore } from "./store";

export const PROVIDER_ID: ProviderId = "vercel";
export const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000;
export const ERROR_CACHE_TTL_MS = 5 * 60 * 1000;
const DEFAULT_RANGE_DAYS = 30;
const MAX_CHARGES = 370;
const MAX_METRICS = 20;
const TOKEN_MIN = 8;
const TOKEN_MAX = 512;

export type ProviderState = "unconfigured" | ProviderOutcomeState;

export interface ProviderCredentialView {
  suffix: string;
  updatedAt: string;
  updatedByName: string | null;
}

export interface ProviderConsumptionView {
  provider: ProviderId;
  /** False when `PROVIDER_TOKEN_KEY` is missing or malformed: nothing is written. */
  writable: boolean;
  credentials: ProviderCredentialView | null;
  state: ProviderState;
  readAt: string | null;
  currency: string | null;
  charges: DailyCharge[];
  metrics: ProviderMetric[];
  errorCode: string | null;
}

export interface ProviderUsageDeps {
  store: ProviderStore;
  /** `null` when `PROVIDER_TOKEN_KEY` is missing: every write fails closed. */
  encryption: EncryptionKeyPort | null;
  adapter: ProviderAdapter;
  now?: () => Date;
  cacheTtlMs?: number;
  errorCacheTtlMs?: number;
}

export interface SaveProviderTokenInput {
  token: string;
  updatedBy?: string | null;
}

export function providerEncryptionSlot(provider: ProviderId): string {
  return `provider_tokens.${provider}`;
}

export const PROVIDER_TOKEN_SLOT = providerEncryptionSlot(PROVIDER_ID);

function currentTime(deps: ProviderUsageDeps): Date {
  return (deps.now ?? (() => new Date()))();
}

/**
 * A missing or malformed key creates a port whose encrypt always returns
 * `null`; a canary write tells the two apart without exposing key material.
 */
async function usableEncryption(
  encryption: EncryptionKeyPort | null,
): Promise<EncryptionKeyPort | null> {
  if (!encryption) return null;
  try {
    const canary = await encryption.encrypt("027apps-provider-canary", "provider.canary");
    return canary ? encryption : null;
  } catch {
    return null;
  }
}

function credentialView(credential: ProviderCredentialRecord): ProviderCredentialView {
  return {
    suffix: credential.tokenSuffix,
    updatedAt: credential.updatedAt,
    updatedByName: credential.updatedByName,
  };
}

function emptyView(
  writable: boolean,
  credentials: ProviderCredentialView | null,
  state: ProviderState,
  errorCode: string | null = null,
  readAt: string | null = null,
): ProviderConsumptionView {
  return {
    provider: PROVIDER_ID,
    writable,
    credentials,
    state,
    readAt,
    currency: null,
    charges: [],
    metrics: [],
    errorCode,
  };
}

function viewFromSnapshot(
  writable: boolean,
  credentials: ProviderCredentialView | null,
  snapshot: ProviderSnapshotRecord,
): ProviderConsumptionView {
  return {
    provider: PROVIDER_ID,
    writable,
    credentials,
    state: snapshot.state,
    readAt: snapshot.readAt,
    currency: snapshot.currency,
    charges: snapshot.charges,
    metrics: snapshot.metrics,
    errorCode: snapshot.errorCode,
  };
}

function isSuccessState(state: ProviderState): boolean {
  return state === "ok" || state === "no_billing" || state === "no_data";
}

function ttlFor(deps: ProviderUsageDeps, state: ProviderState): number {
  return isSuccessState(state) ? (deps.cacheTtlMs ?? DEFAULT_CACHE_TTL_MS) : (deps.errorCacheTtlMs ?? ERROR_CACHE_TTL_MS);
}

function cacheIsFresh(deps: ProviderUsageDeps, cached: ProviderSnapshotRecord, now: Date): boolean {
  const readAt = new Date(cached.readAt).getTime();
  if (Number.isNaN(readAt)) return false;
  const age = now.getTime() - readAt;
  return age >= 0 && age < ttlFor(deps, cached.state);
}

function sanitizeErrorCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^[a-z0-9_:-]{1,60}$/i.test(trimmed)) return null;
  return trimmed.slice(0, 120);
}

function sanitizeCurrency(value: unknown): string | null {
  return typeof value === "string" && /^[A-Z]{3}$/.test(value) ? value : null;
}

function sanitizeCharges(value: readonly DailyCharge[]): DailyCharge[] {
  return value
    .filter(
      (charge) =>
        typeof charge.date === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(charge.date) &&
        Number.isFinite(charge.amountMicros),
    )
    .slice(-MAX_CHARGES)
    .map((charge) => ({ date: charge.date, amountMicros: Math.round(charge.amountMicros) }));
}

function sanitizeMetrics(value: readonly ProviderMetric[]): ProviderMetric[] {
  return value
    .filter(
      (metric) =>
        typeof metric.key === "string" &&
        metric.key.length > 0 &&
        Number.isFinite(metric.value),
    )
    .slice(0, MAX_METRICS)
    .map((metric) => ({
      key: metric.key.slice(0, 80),
      value: metric.value,
      unit: typeof metric.unit === "string" ? metric.unit.slice(0, 40) : "",
    }));
}

async function readFromProvider(
  deps: ProviderUsageDeps,
  token: string,
  now: Date,
  credentials: ProviderCredentialView,
  writable: boolean,
): Promise<ProviderConsumptionView> {
  let outcome;
  try {
    outcome = await deps.adapter.read({ token, now, rangeDays: DEFAULT_RANGE_DAYS });
  } catch {
    outcome = {
      state: "provider_error" as const,
      currency: null,
      charges: [],
      metrics: [],
      errorCode: "provider_unavailable",
    };
  }

  const state: ProviderState = [
    "ok",
    "no_billing",
    "no_data",
    "invalid_credentials",
    "provider_error",
  ].includes(outcome.state)
    ? outcome.state
    : "provider_error";
  const snapshot: ProviderSnapshotRecord = {
    state,
    readAt: now.toISOString(),
    currency: state === "ok" ? sanitizeCurrency(outcome.currency) : null,
    charges: state === "ok" ? sanitizeCharges(outcome.charges) : [],
    metrics: state === "ok" || state === "no_billing" ? sanitizeMetrics(outcome.metrics) : [],
    errorCode: sanitizeErrorCode(outcome.errorCode),
  };

  await deps.store.saveCache(PROVIDER_ID, snapshot);
  return viewFromSnapshot(writable, credentials, snapshot);
}

/**
 * Reads the consumption view: no credentials means asking to configure them
 * (no provider call); a fresh cache is served with its `readAt`; otherwise the
 * provider is called and the normalized snapshot cached.
 */
export async function readProviderConsumption(
  deps: ProviderUsageDeps,
): Promise<ProviderConsumptionView> {
  const encryption = await usableEncryption(deps.encryption);
  const writable = encryption !== null;
  const credential = await deps.store.getCredential(PROVIDER_ID);
  if (!credential) return emptyView(writable, null, "unconfigured");
  const credentials = credentialView(credential);
  if (!encryption) {
    return emptyView(writable, credentials, "invalid_credentials", "unreadable");
  }

  const token = await encryption.decrypt(
    credential.tokenEncrypted,
    providerEncryptionSlot(PROVIDER_ID),
  );
  if (token === null) {
    return emptyView(writable, credentials, "invalid_credentials", "unreadable");
  }

  const now = currentTime(deps);
  const cached = await deps.store.getCache(PROVIDER_ID);
  if (cached && cacheIsFresh(deps, cached, now)) {
    return viewFromSnapshot(writable, credentials, cached);
  }
  return readFromProvider(deps, token, now, credentials, writable);
}

function validateTokenInput(token: string): string {
  const trimmed = token.trim();
  if (
    trimmed.length < TOKEN_MIN ||
    trimmed.length > TOKEN_MAX ||
    !/^\S+$/.test(trimmed)
  ) {
    throw new DomainError("validation_failed", "invalid provider token", {
      reason: "token_invalid",
    });
  }
  return trimmed;
}

async function requireEncryption(deps: ProviderUsageDeps): Promise<EncryptionKeyPort> {
  const encryption = await usableEncryption(deps.encryption);
  if (!encryption) {
    throw new DomainError("validation_failed", "provider encryption key is not configured", {
      reason: "key_unavailable",
    });
  }
  return encryption;
}

/**
 * Saves a read-only token: verifies it with a real provider call, encrypts it
 * with `PROVIDER_TOKEN_KEY`, clears the old cache and returns the fresh view.
 * A refused or silent provider stores nothing.
 */
export async function saveProviderToken(
  deps: ProviderUsageDeps,
  input: SaveProviderTokenInput,
): Promise<ProviderConsumptionView> {
  const encryption = await requireEncryption(deps);
  const token = validateTokenInput(input.token);

  const verified = await deps.adapter.verify(token);
  if (!verified.ok) {
    const reason =
      verified.reason === "invalid_credentials" ? "token_rejected" : "provider_unavailable";
    throw new DomainError(
      "validation_failed",
      reason === "token_rejected"
        ? "the provider rejected the token"
        : "the provider did not answer",
      { reason },
    );
  }

  const encrypted = await encryption.encrypt(token, providerEncryptionSlot(PROVIDER_ID));
  if (encrypted === null) {
    throw new DomainError("validation_failed", "provider encryption key is not configured", {
      reason: "key_unavailable",
    });
  }

  await deps.store.saveCredential({
    provider: PROVIDER_ID,
    tokenEncrypted: encrypted,
    tokenSuffix: token.slice(-4),
    updatedAt: currentTime(deps).toISOString(),
    updatedBy: input.updatedBy ?? null,
  });
  await deps.store.deleteCache(PROVIDER_ID);
  return readProviderConsumption(deps);
}

/** Removes the stored token and its cache; the next view asks to configure it. */
export async function clearProviderToken(
  deps: ProviderUsageDeps,
): Promise<ProviderConsumptionView> {
  await requireEncryption(deps);
  await deps.store.deleteCredential(PROVIDER_ID);
  await deps.store.deleteCache(PROVIDER_ID);
  return readProviderConsumption(deps);
}
