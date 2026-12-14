import type { StatementReview } from "@027apps/finanzas/extraction/types.js";
import type { MovementView } from "@027apps/finanzas/movements.js";

/**
 * Browser calls to the Finanzas API. The review never leaves client memory:
 * these helpers only carry the multipart upload, the confirmed batch and a
 * movement correction. Nothing here touches localStorage, sessionStorage,
 * cookies or the URL.
 */

export interface FinanzasFailure {
  code: string;
  reason: string | null;
  requestId: string | null;
  details?: Record<string, unknown>;
}

export type FinanzasResult<T> =
  | { ok: true; value: T }
  | { ok: false; failure: FinanzasFailure };

export interface ConfirmImportPayload {
  review_token: string;
  rows: Array<{
    row_id: string;
    occurred_on: string;
    amount_minor: number;
    concept: string;
    category_key: string | null;
    nature: string | null;
    recurring: string | null;
    cost_type: string | null;
    beneficiary: string | null;
    reimbursable: string | null;
    envelope_id: string | null;
    learn_rule: boolean;
  }>;
  acknowledge_checksum?: boolean;
  reason?: "mismatch" | "unverifiable" | null;
}

export interface ConfirmImportResult {
  import_id: string;
  created: number;
  skipped: Array<{ row_id: string; reason: "already_imported" }>;
}

export interface MovementCorrectionPayload {
  category_key?: string;
  nature?: string;
  recurring?: string;
  cost_type?: string;
  beneficiary?: string;
  reimbursable?: string;
  envelope_id?: string | null;
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringOf(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function defaultCode(status: number): string {
  if (status === 404) return "not_found";
  if (status >= 500) return "internal";
  return "failed";
}

/** Maps the ADR 0007 envelope (or a transport failure) into one shape. */
export function failureOf(status: number, body: unknown): FinanzasFailure {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const details = isRecord(error.details) ? error.details : undefined;
  return {
    code: stringOf(error.code) ?? defaultCode(status),
    reason: stringOf(error.reason) ?? stringOf(details?.reason),
    requestId: stringOf(error.request_id) ?? stringOf(error.requestId),
    ...(details ? { details } : {}),
  };
}

async function readFailure(response: Response): Promise<FinanzasFailure> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  return failureOf(response.status, body);
}

function transportFailure(): FinanzasFailure {
  return { code: "network", reason: null, requestId: null };
}

async function requestJson<T>(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
): Promise<FinanzasResult<T>> {
  try {
    const response = await fetchImpl(url, init);
    if (!response.ok) {
      return { ok: false, failure: await readFailure(response) };
    }
    return { ok: true, value: (await response.json()) as T };
  } catch {
    return { ok: false, failure: transportFailure() };
  }
}

/** POST /api/v1/finances/extract — multipart, returns the in-memory review. */
export function requestExtractStatement(
  input: { accountId: string; bankAccountId: string; file: File },
  fetchImpl: FetchLike = fetch,
): Promise<FinanzasResult<StatementReview>> {
  const form = new FormData();
  form.set("account_id", input.accountId);
  form.set("bank_account_id", input.bankAccountId);
  form.set("file", input.file);
  return requestJson<StatementReview>(fetchImpl, "/api/v1/finances/extract", {
    method: "POST",
    body: form,
  });
}

/** POST /api/v1/finances/imports — one confirmed batch with an Idempotency-Key. */
export function requestConfirmImport(
  payload: ConfirmImportPayload,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinanzasResult<ConfirmImportResult>> {
  return requestJson<ConfirmImportResult>(fetchImpl, "/api/v1/finances/imports", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify(payload),
  });
}

/** PATCH /api/v1/finances/movements/{id} — audited classification correction. */
export async function requestMovementCorrection(
  movementId: string,
  payload: MovementCorrectionPayload,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinanzasResult<MovementView>> {
  const result = await requestJson<{ movement: MovementView }>(
    fetchImpl,
    `/api/v1/finances/movements/${encodeURIComponent(movementId)}`,
    {
      method: "PATCH",
      headers: {
        "content-type": "application/json",
        "idempotency-key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    },
  );
  return result.ok ? { ok: true, value: result.value.movement } : result;
}

/** A fresh Idempotency-Key for one write attempt. */
export function freshIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
