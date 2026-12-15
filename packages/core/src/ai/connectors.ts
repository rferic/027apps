/**
 * AI connectors: instance infrastructure the Core owns and every module uses
 * through the gateway (sprint 26, §8.1).
 *
 * Two rules shape this port:
 *
 * - The plaintext key never leaves the Core. The port encrypts it with the
 *   settings key (AES-256-GCM, `crypto.ts`), stores only the versioned
 *   ciphertext and exposes only `apiKeyLast4`; `readAiConnectorKey` is the one
 *   internal call that returns the plaintext, and only to the gateway.
 * - A key that cannot be decrypted fails closed. `crypto.decrypt` returns
 *   `null` when the master key is missing, rotated or the value is corrupt; the
 *   connector becomes `key_status = 'unreadable'` and the call fails with
 *   `ai_key_unavailable` instead of sending an empty key to a provider.
 *
 * A connector is never deleted: archiving sets `archived_at`, the picker
 * filters it out, and the spend history survives.
 */

import { randomUUID } from "node:crypto";
import { DomainError } from "../errors";
import type { EncryptionKeyPort } from "../crypto";
import type { QueryClient } from "../api/rate-limit-storage";

export const AI_PROVIDER_IDS = [
  "openai",
  "gemini",
  "opencode_console",
  "anthropic",
  "openrouter",
] as const;
export type AiProvider = (typeof AI_PROVIDER_IDS)[number];
export type AiKeyStatus = "ok" | "unreadable";
export type AiConnectorStatus = "active" | "no_balance" | "error";

/** The stored row, ciphertext included; never returned by an API. */
export interface AiConnectorRecord {
  id: string;
  name: string;
  provider: AiProvider;
  apiKeyEncrypted: string;
  apiKeyLast4: string;
  keyStatus: AiKeyStatus;
  status: AiConnectorStatus;
  statusChangedAt: string | null;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  monthlyCapMicros: number | null;
  billingCurrency: string;
  zeroRetentionConfirmedAt: string | null;
  zeroRetentionConfirmedBy: string | null;
  sortOrder: number;
  archivedAt: string | null;
  createdBy: string | null;
  createdAt: string;
  updatedAt: string;
}

/** What every read API sees: no ciphertext, only the masked fragment. */
export type AiConnectorView = Omit<AiConnectorRecord, "apiKeyEncrypted"> & {
  /** Spend of the current month, when the caller wired the usage ledger. */
  monthlySpentMicros?: number;
};

export interface CreateAiConnectorInput {
  name: string;
  provider: AiProvider;
  apiKey: string;
  monthlyCapMicros?: number | null;
  billingCurrency?: string;
  zeroRetentionConfirmed?: boolean;
  sortOrder?: number;
  createdBy?: string | null;
}

export interface UpdateAiConnectorInput {
  name?: string;
  /** Restores (`false`) or archives (`true`) the connector; omitted leaves it. */
  archived?: boolean;
  apiKey?: string;
  /** `null` removes the cap; `undefined` leaves it untouched. */
  monthlyCapMicros?: number | null;
  billingCurrency?: string;
  sortOrder?: number;
}

export interface AiConnectorTestResult {
  ok: boolean;
  /** Bounded, provider-body-free code or message; never the raw response. */
  error?: string | null;
  /** Round-trip time of the minimal probe, when the caller measured it. */
  latencyMs?: number;
}

export type AiConnectorTestRecord = {
  ok: boolean;
  error: string | null;
  latencyMs?: number;
};

/** A minimal provider call: one prompt, one answer, no streaming. */
export type AiConnectorProbe = (input: {
  connector: AiConnectorView;
  apiKey: string;
}) => Promise<AiConnectorTestResult>;

/** How the module settings currently reference a connector. */
export interface AiConnectorReferences {
  primary: boolean;
  fallbacks: string[];
}

export interface AiConnectorArchive {
  connector: AiConnectorView;
  inUse: boolean;
  references: AiConnectorReferences;
}

/** The spend summary the list screen shows next to the cap. */
export interface ConnectorSpendPort {
  monthSpendMicros(connectorId: string, since: Date): Promise<number>;
}

export interface AiConnectorDeps {
  store: AiConnectorStore;
  /** `null` when the master key is missing: every key operation fails closed. */
  encryption: EncryptionKeyPort | null;
  now?: () => Date;
  /** The settings reference lookup; tests inject a fake. */
  references?: (connectorId: string) => Promise<AiConnectorReferences>;
  /** Optional spend ledger, so the list can show the month against the cap. */
  usage?: ConnectorSpendPort;
}

/** Mutable half of a connector, as the service hands it to the store. */
export interface AiConnectorMutable {
  name: string;
  apiKeyEncrypted: string;
  apiKeyLast4: string;
  keyStatus: AiKeyStatus;
  status: AiConnectorStatus;
  statusChangedAt: string | null;
  lastTestAt: string | null;
  lastTestOk: boolean | null;
  lastTestError: string | null;
  monthlyCapMicros: number | null;
  billingCurrency: string;
  zeroRetentionConfirmedAt: string | null;
  zeroRetentionConfirmedBy: string | null;
  sortOrder: number;
  archivedAt: string | null;
  updatedAt: string;
}

export interface AiConnectorStore {
  list(): Promise<AiConnectorRecord[]>;
  get(id: string): Promise<AiConnectorRecord | null>;
  insert(record: AiConnectorRecord): Promise<AiConnectorRecord>;
  update(id: string, values: AiConnectorMutable): Promise<AiConnectorRecord | null>;
  setKeyStatus(id: string, status: AiKeyStatus): Promise<void>;
  setStatus(id: string, status: AiConnectorStatus, changedAt: string | null): Promise<AiConnectorRecord | null>;
  recordTest(
    id: string,
    result: { at: string; ok: boolean; error: string | null },
  ): Promise<AiConnectorRecord | null>;
}

/** AAD slot: the ciphertext cannot be swapped to another connector. */
export function connectorEncryptionSlot(id: string): string {
  return `ai_connectors.${id}`;
}

/** The masked projection every API and log uses; the ciphertext is dropped. */
export function aiConnectorView(record: AiConnectorRecord): AiConnectorView {
  const { apiKeyEncrypted: _encrypted, ...view } = record;
  return view;
}

function nowIso(deps: AiConnectorDeps): string {
  return (deps.now ?? (() => new Date()))().toISOString();
}

function last4(apiKey: string): string {
  return apiKey.slice(-4);
}

async function encryptOrFail(
  deps: AiConnectorDeps,
  id: string,
  apiKey: string,
): Promise<{ encrypted: string; last4: string }> {
  if (!deps.encryption) {
    throw new DomainError("conflict", "The connector key cannot be encrypted", {
      reason: "ai_key_unavailable",
    });
  }
  const encrypted = await deps.encryption.encrypt(apiKey, connectorEncryptionSlot(id));
  if (!encrypted) {
    throw new DomainError("conflict", "The connector key cannot be encrypted", {
      reason: "ai_key_unavailable",
    });
  }
  return { encrypted, last4: last4(apiKey) };
}

function assertBounds(value: { name: string; apiKey?: string }): void {
  if (value.name.length < 1 || value.name.length > 80) {
    throw new DomainError("validation_failed", "name must be 1..80 characters");
  }
  if (value.apiKey !== undefined && (value.apiKey.length < 4 || value.apiKey.length > 512)) {
    throw new DomainError("validation_failed", "api_key must be 4..512 characters");
  }
}

/**
 * Creates a connector. The id is generated here because the encryption AAD
 * binds the ciphertext to it; the plaintext is used once and discarded.
 */
export async function createAiConnector(
  deps: AiConnectorDeps,
  input: CreateAiConnectorInput,
): Promise<{ record: AiConnectorRecord; view: AiConnectorView }> {
  assertBounds({ name: input.name, apiKey: input.apiKey });
  const id = randomUUID();
  const encrypted = await encryptOrFail(deps, id, input.apiKey);
  const at = nowIso(deps);

  const record: AiConnectorRecord = {
    id,
    name: input.name,
    provider: input.provider,
    apiKeyEncrypted: encrypted.encrypted,
    apiKeyLast4: encrypted.last4,
    keyStatus: "ok",
    status: "active",
    statusChangedAt: null,
    lastTestAt: null,
    lastTestOk: null,
    lastTestError: null,
    monthlyCapMicros: input.monthlyCapMicros ?? null,
    billingCurrency: input.billingCurrency ?? "EUR",
    zeroRetentionConfirmedAt: input.zeroRetentionConfirmed ? at : null,
    zeroRetentionConfirmedBy: input.zeroRetentionConfirmed ? (input.createdBy ?? null) : null,
    sortOrder: input.sortOrder ?? 0,
    archivedAt: null,
    createdBy: input.createdBy ?? null,
    createdAt: at,
    updatedAt: at,
  };

  const stored = await deps.store.insert(record);
  return { record: stored, view: aiConnectorView(stored) };
}

export async function getAiConnector(deps: AiConnectorDeps, id: string): Promise<AiConnectorView> {
  const record = await deps.store.get(id);
  if (!record) throw new DomainError("not_found");
  return aiConnectorView(record);
}

/** Lists every connector, live ones first, each with the month's spend. */
export async function listAiConnectors(deps: AiConnectorDeps): Promise<AiConnectorView[]> {
  const records = await deps.store.list();
  const monthStart = monthStartOf(deps.now);
  const views: AiConnectorView[] = [];
  for (const record of records) {
    const view = aiConnectorView(record);
    if (deps.usage) {
      view.monthlySpentMicros = await deps.usage.monthSpendMicros(record.id, monthStart);
    }
    views.push(view);
  }
  return views;
}

/** The current calendar month in UTC; the ledger's month boundary. */
export function monthStartOf(now: (() => Date) | undefined): Date {
  const current = (now ?? (() => new Date()))();
  return new Date(Date.UTC(current.getUTCFullYear(), current.getUTCMonth(), 1));
}

/**
 * Edits a connector. A new key is encrypted and replaces the old ciphertext;
 * without one the stored key is untouched. Editing brings a `no_balance` or
 * `error` connector back to `active`, as the spec allows (§8.5).
 */
export async function updateAiConnector(
  deps: AiConnectorDeps,
  id: string,
  input: UpdateAiConnectorInput,
): Promise<{ record: AiConnectorRecord; view: AiConnectorView }> {
  const current = await deps.store.get(id);
  if (!current) throw new DomainError("not_found");

  const nextName = input.name ?? current.name;
  assertBounds({ name: nextName, ...(input.apiKey !== undefined ? { apiKey: input.apiKey } : {}) });

  let encrypted: { encrypted: string; last4: string } = {
    encrypted: current.apiKeyEncrypted,
    last4: current.apiKeyLast4,
  };
  let keyStatus: AiKeyStatus = current.keyStatus;
  if (input.apiKey !== undefined) {
    encrypted = await encryptOrFail(deps, id, input.apiKey);
    keyStatus = "ok";
  }

  const at = nowIso(deps);
  const status: AiConnectorStatus = "active";
  const statusChangedAt =
    current.status === "active" ? current.statusChangedAt : at;

  const updated = await deps.store.update(id, {
    name: nextName,
    apiKeyEncrypted: encrypted.encrypted,
    apiKeyLast4: encrypted.last4,
    keyStatus,
    status,
    statusChangedAt,
    lastTestAt: current.lastTestAt,
    lastTestOk: current.lastTestOk,
    lastTestError: current.lastTestError,
    monthlyCapMicros:
      input.monthlyCapMicros === undefined ? current.monthlyCapMicros : input.monthlyCapMicros,
    billingCurrency: input.billingCurrency ?? current.billingCurrency,
    zeroRetentionConfirmedAt: current.zeroRetentionConfirmedAt,
    zeroRetentionConfirmedBy: current.zeroRetentionConfirmedBy,
    sortOrder: input.sortOrder ?? current.sortOrder,
    archivedAt:
      input.archived === undefined ? current.archivedAt : input.archived ? (current.archivedAt ?? at) : null,
    updatedAt: at,
  });
  if (!updated) throw new DomainError("not_found");
  return { record: updated, view: aiConnectorView(updated) };
}

/**
 * Archives (never deletes). A connector in use is allowed but reported; the
 * only refusal is the primary one when no fallback remains, so the instance
 * never loses its only AI connector by accident.
 */
export async function archiveAiConnector(
  deps: AiConnectorDeps,
  id: string,
): Promise<AiConnectorArchive> {
  const current = await deps.store.get(id);
  if (!current) throw new DomainError("not_found");

  const references = deps.references
    ? await deps.references(id)
    : { primary: false, fallbacks: [] };
  if (references.primary && references.fallbacks.length === 0) {
    throw new DomainError("conflict", "The connector is the primary without a fallback", {
      reason: "connector_is_primary_without_fallback",
    });
  }

  if (current.archivedAt === null) {
    const at = nowIso(deps);
    const updated = await deps.store.update(id, {
      name: current.name,
      apiKeyEncrypted: current.apiKeyEncrypted,
      apiKeyLast4: current.apiKeyLast4,
      keyStatus: current.keyStatus,
      status: current.status,
      statusChangedAt: current.statusChangedAt,
      lastTestAt: current.lastTestAt,
      lastTestOk: current.lastTestOk,
      lastTestError: current.lastTestError,
      monthlyCapMicros: current.monthlyCapMicros,
      billingCurrency: current.billingCurrency,
      zeroRetentionConfirmedAt: current.zeroRetentionConfirmedAt,
      zeroRetentionConfirmedBy: current.zeroRetentionConfirmedBy,
      sortOrder: current.sortOrder,
      archivedAt: at,
      updatedAt: at,
    });
    if (!updated) throw new DomainError("not_found");
    return {
      connector: aiConnectorView(updated),
      inUse: references.primary || references.fallbacks.length > 0,
      references,
    };
  }

  return {
    connector: aiConnectorView(current),
    inUse: references.primary || references.fallbacks.length > 0,
    references,
  };
}

/**
 * The only call that returns the plaintext key: the gateway uses it to build a
 * provider request. A key that does not decrypt marks the connector unreadable
 * and throws; it never falls back to an empty key or plaintext.
 */
export async function readAiConnectorKey(
  deps: AiConnectorDeps,
  id: string,
): Promise<{ connector: AiConnectorView; apiKey: string }> {
  const record = await deps.store.get(id);
  if (!record) throw new DomainError("not_found");

  const apiKey = deps.encryption
    ? await deps.encryption.decrypt(record.apiKeyEncrypted, connectorEncryptionSlot(record.id))
    : null;

  if (!apiKey) {
    await deps.store.setKeyStatus(record.id, "unreadable");
    throw new DomainError("conflict", "The connector key cannot be decrypted", {
      reason: "ai_key_unavailable",
      connector_id: record.id,
    });
  }

  if (record.keyStatus === "unreadable") await deps.store.setKeyStatus(record.id, "ok");
  return { connector: aiConnectorView({ ...record, keyStatus: "ok" }), apiKey };
}

/** Trims a test error to the 120 characters the column accepts. */
export function boundedTestError(error: string | null | undefined): string | null {
  if (!error) return null;
  const trimmed = error.replace(/\s+/g, " ").trim();
  if (trimmed === "") return null;
  return trimmed.slice(0, 120);
}

/**
 * Records the outcome of a test (the provider call lives in the gateway): the
 * masked connector, the result and, on success, a connector that can be chosen
 * again.
 */
export async function recordAiConnectorTest(
  deps: AiConnectorDeps,
  id: string,
  result: AiConnectorTestResult,
): Promise<{ connector: AiConnectorView; test: AiConnectorTestRecord }> {
  const at = nowIso(deps);
  const error = result.ok ? null : boundedTestError(result.error ?? "test_failed");
  const updated = await deps.store.recordTest(id, { at, ok: result.ok, error });
  if (!updated) throw new DomainError("not_found");
  return {
    connector: aiConnectorView(updated),
    test: {
      ok: result.ok,
      error,
      ...(result.latencyMs !== undefined ? { latencyMs: result.latencyMs } : {}),
    },
  };
}

/**
 * Probar: decrypt the key, run the injected probe and record the result. A key
 * that does not decrypt never reaches the probe; the attempt is still recorded
 * as a failed test, and the endpoint fails closed.
 */
export async function probeAiConnector(
  deps: AiConnectorDeps,
  id: string,
  probe: AiConnectorProbe,
): Promise<{ connector: AiConnectorView; test: AiConnectorTestRecord }> {
  let decrypted: { connector: AiConnectorView; apiKey: string };
  try {
    decrypted = await readAiConnectorKey(deps, id);
  } catch (error) {
    if (error instanceof DomainError && error.code === "conflict") {
      const at = nowIso(deps);
      await deps.store.recordTest(id, { at, ok: false, error: "ai_key_unavailable" });
    }
    throw error;
  }

  let result: AiConnectorTestResult;
  try {
    result = await probe({ connector: decrypted.connector, apiKey: decrypted.apiKey });
  } catch {
    // A probe that throws is a failed test with a stable code, never its body.
    result = { ok: false, error: "test_failed" };
  }

  return recordAiConnectorTest(deps, id, result);
}

interface ModuleAiSettingValue {
  primary?: unknown;
  fallbacks?: unknown;
}

function connectorIdOf(value: unknown): string | null {
  if (!value || typeof value !== "object") return null;
  const record = value as { connector_id?: unknown; connectorId?: unknown };
  const id = record.connector_id ?? record.connectorId;
  return typeof id === "string" && id !== "" ? id : null;
}

function parseModuleAiSetting(raw: unknown): { primary: string | null; fallbacks: string[] } | null {
  let value: unknown = raw;
  if (typeof raw === "string") {
    try {
      value = JSON.parse(raw) as unknown;
    } catch {
      return null;
    }
  }
  if (!value || typeof value !== "object") return null;
  const record = value as ModuleAiSettingValue;
  const primary = connectorIdOf(record.primary);
  if (!primary) return null;
  const fallbacks = Array.isArray(record.fallbacks)
    ? record.fallbacks
        .map(connectorIdOf)
        .filter((id): id is string => id !== null && id !== primary)
    : [];
  return { primary, fallbacks };
}

/**
 * References from the modules' AI selection settings (`<module>.ai`), so
 * archiving can report whether a connector is still chosen as primary or as a
 * fallback. There is no global connector pool anymore: models are selected per
 * module, with its own connector and ordered fallbacks.
 */
export function connectorReferencesFromSettings(
  db: QueryClient,
): (connectorId: string) => Promise<AiConnectorReferences> {
  return async (connectorId) => {
    const { rows } = await db.query(
      `select key, value from public.settings where key like '%.ai' order by key`,
    );
    let isPrimary = false;
    const fallbacks = new Set<string>();
    for (const row of rows) {
      const chain = parseModuleAiSetting(row.value);
      if (!chain) continue;
      if (chain.primary === connectorId) {
        isPrimary = true;
        for (const fallback of chain.fallbacks) fallbacks.add(fallback);
      } else if (chain.fallbacks.includes(connectorId)) {
        // It is referenced only as a fallback: archiving is allowed but the
        // caller still reports it as in use.
        fallbacks.add(connectorId);
      }
    }
    return { primary: isPrimary, fallbacks: [...fallbacks] };
  };
}

interface ConnectorRow {
  [key: string]: unknown;
}

function recordFromRow(row: ConnectorRow): AiConnectorRecord {
  return {
    id: String(row.id),
    name: String(row.name),
    provider: String(row.provider) as AiProvider,
    apiKeyEncrypted: String(row.api_key_encrypted),
    apiKeyLast4: String(row.api_key_last4).trim(),
    keyStatus: String(row.key_status) as AiKeyStatus,
    status: String(row.status) as AiConnectorStatus,
    statusChangedAt: row.status_changed_at ? new Date(row.status_changed_at as string).toISOString() : null,
    lastTestAt: row.last_test_at ? new Date(row.last_test_at as string).toISOString() : null,
    lastTestOk: row.last_test_ok === null || row.last_test_ok === undefined ? null : Boolean(row.last_test_ok),
    lastTestError: row.last_test_error ? String(row.last_test_error) : null,
    monthlyCapMicros: row.monthly_cap_micros === null || row.monthly_cap_micros === undefined
      ? null
      : Number(row.monthly_cap_micros),
    billingCurrency: String(row.billing_currency).trim(),
    zeroRetentionConfirmedAt: row.zero_retention_confirmed_at
      ? new Date(row.zero_retention_confirmed_at as string).toISOString()
      : null,
    zeroRetentionConfirmedBy: row.zero_retention_confirmed_by ? String(row.zero_retention_confirmed_by) : null,
    sortOrder: Number(row.sort_order),
    archivedAt: row.archived_at ? new Date(row.archived_at as string).toISOString() : null,
    createdBy: row.created_by ? String(row.created_by) : null,
    createdAt: new Date(row.created_at as string).toISOString(),
    updatedAt: new Date(row.updated_at as string).toISOString(),
  };
}

const INSERT_SQL = `
  INSERT INTO public.ai_connectors
    (id, name, provider, api_key_encrypted, api_key_last4, key_status, status,
     status_changed_at, last_test_at, last_test_ok, last_test_error,
     monthly_cap_micros, billing_currency,
     zero_retention_confirmed_at, zero_retention_confirmed_by,
     sort_order, archived_at, created_by, created_at, updated_at)
  VALUES ($1::uuid, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11,
          $12, $13, $14, $15::uuid, $16, $17, $18::uuid, $19, $20)
  RETURNING *
`;

const LIST_SQL = `
  SELECT * FROM public.ai_connectors
   ORDER BY archived_at NULLS FIRST, sort_order, created_at
`;

const GET_SQL = `SELECT * FROM public.ai_connectors WHERE id = $1::uuid`;

const UPDATE_SQL = `
  UPDATE public.ai_connectors
     SET name = $2, api_key_encrypted = $3, api_key_last4 = $4,
         key_status = $5, status = $6, status_changed_at = $7,
         last_test_at = $8, last_test_ok = $9, last_test_error = $10,
         monthly_cap_micros = $11,
         billing_currency = $12, zero_retention_confirmed_at = $13,
         zero_retention_confirmed_by = $14::uuid, sort_order = $15,
         archived_at = $16, updated_at = $17
   WHERE id = $1::uuid
   RETURNING *
`;

/** Postgres adapter over `public.ai_connectors`; the caller injects the pool. */
export function createPostgresAiConnectorStore(client: QueryClient): AiConnectorStore {
  return {
    async list() {
      const { rows } = await client.query(LIST_SQL);
      return rows.map(recordFromRow);
    },

    async get(id) {
      const { rows } = await client.query(GET_SQL, [id]);
      return rows[0] ? recordFromRow(rows[0]) : null;
    },

    async insert(record) {
      try {
        const { rows } = await client.query(INSERT_SQL, [
          record.id,
          record.name,
          record.provider,
          record.apiKeyEncrypted,
          record.apiKeyLast4,
          record.keyStatus,
          record.status,
          record.statusChangedAt,
          record.lastTestAt,
          record.lastTestOk,
          record.lastTestError,
          record.monthlyCapMicros,
          record.billingCurrency,
          record.zeroRetentionConfirmedAt,
          record.zeroRetentionConfirmedBy,
          record.sortOrder,
          record.archivedAt,
          record.createdBy,
          record.createdAt,
          record.updatedAt,
        ]);
        return recordFromRow(rows[0]!);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new DomainError("conflict", "A connector with that name already exists", {
            reason: "name_taken",
          });
        }
        throw error;
      }
    },

    async update(id, values) {
      try {
        const { rows } = await client.query(UPDATE_SQL, [
          id,
          values.name,
          values.apiKeyEncrypted,
          values.apiKeyLast4,
          values.keyStatus,
          values.status,
          values.statusChangedAt,
          values.lastTestAt,
          values.lastTestOk,
          values.lastTestError,
          values.monthlyCapMicros,
          values.billingCurrency,
          values.zeroRetentionConfirmedAt,
          values.zeroRetentionConfirmedBy,
          values.sortOrder,
          values.archivedAt,
          values.updatedAt,
        ]);
        return rows[0] ? recordFromRow(rows[0]) : null;
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new DomainError("conflict", "A connector with that name already exists", {
            reason: "name_taken",
          });
        }
        throw error;
      }
    },

    async setKeyStatus(id, status) {
      await client.query("UPDATE public.ai_connectors SET key_status = $2, updated_at = now() WHERE id = $1::uuid", [
        id,
        status,
      ]);
    },

    async setStatus(id, status, changedAt) {
      const { rows } = await client.query(
        `UPDATE public.ai_connectors
            SET status = $2, status_changed_at = $3, updated_at = now()
          WHERE id = $1::uuid
          RETURNING *`,
        [id, status, changedAt],
      );
      return rows[0] ? recordFromRow(rows[0]) : null;
    },

    async recordTest(id, result) {
      const { rows } = await client.query(
        `UPDATE public.ai_connectors
            SET last_test_at = $2, last_test_ok = $3, last_test_error = $4,
                status = CASE WHEN $3 THEN 'active' ELSE status END,
                status_changed_at = CASE
                  WHEN $3 AND status <> 'active' THEN $2
                  ELSE status_changed_at
                END,
                key_status = CASE WHEN $3 THEN 'ok' ELSE key_status END,
                updated_at = now()
          WHERE id = $1::uuid
          RETURNING *`,
        [id, result.at, result.ok, result.error],
      );
      return rows[0] ? recordFromRow(rows[0]) : null;
    },
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "23505"
  );
}

export interface InMemoryAiConnectorStore extends AiConnectorStore {
  /** Test read side: the raw rows, ciphertext included. Never exposed by the port. */
  raw(): AiConnectorRecord[];
}

/** In-memory implementation for tests and hosts that must not touch Postgres. */
export function createInMemoryAiConnectorStore(
  options: { now?: () => Date } = {},
): InMemoryAiConnectorStore {
  const now = options.now ?? (() => new Date());
  const rows = new Map<string, AiConnectorRecord>();

  function clone(record: AiConnectorRecord): AiConnectorRecord {
    return { ...record };
  }

  return {
    async list() {
      return [...rows.values()]
        .sort((a, b) => {
          if (a.archivedAt !== b.archivedAt) {
            if (a.archivedAt === null) return -1;
            if (b.archivedAt === null) return 1;
          }
          return a.sortOrder - b.sortOrder || a.createdAt.localeCompare(b.createdAt);
        })
        .map(clone);
    },

    async get(id) {
      const row = rows.get(id);
      return row ? clone(row) : null;
    },

    async insert(record) {
      for (const row of rows.values()) {
        if (row.name === record.name) {
          throw new DomainError("conflict", "A connector with that name already exists", {
            reason: "name_taken",
          });
        }
      }
      rows.set(record.id, clone(record));
      return clone(record);
    },

    async update(id, values) {
      const current = rows.get(id);
      if (!current) return null;
      for (const row of rows.values()) {
        if (row.id !== id && row.name === values.name) {
          throw new DomainError("conflict", "A connector with that name already exists", {
            reason: "name_taken",
          });
        }
      }
      const updated: AiConnectorRecord = { ...current, ...values };
      rows.set(id, updated);
      return clone(updated);
    },

    async setKeyStatus(id, status) {
      const current = rows.get(id);
      if (!current) return;
      rows.set(id, { ...current, keyStatus: status, updatedAt: now().toISOString() });
    },

    async setStatus(id, status, changedAt) {
      const current = rows.get(id);
      if (!current) return null;
      const updated = { ...current, status, statusChangedAt: changedAt, updatedAt: now().toISOString() };
      rows.set(id, updated);
      return clone(updated);
    },

    async recordTest(id, result) {
      const current = rows.get(id);
      if (!current) return null;
      const updated: AiConnectorRecord = {
        ...current,
        lastTestAt: result.at,
        lastTestOk: result.ok,
        lastTestError: result.error,
        status: result.ok ? "active" : current.status,
        statusChangedAt:
          result.ok && current.status !== "active" ? result.at : current.statusChangedAt,
        keyStatus: result.ok ? "ok" : current.keyStatus,
        updatedAt: now().toISOString(),
      };
      rows.set(id, updated);
      return clone(updated);
    },

    raw() {
      return [...rows.values()].map(clone);
    },
  };
}
