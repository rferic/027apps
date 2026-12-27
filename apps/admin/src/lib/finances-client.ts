import type { ExtractionBaseline } from "@027apps/finances/extraction/baseline.js";
import type { StatementReview } from "@027apps/finances/extraction/types.js";
import type { MovementView } from "@027apps/finances/movements.js";
import type {
  AccountView,
  BankAccountView,
  ResetAccountDataResult,
} from "@027apps/finances/accounts.js";
import type { MemberView, MemberRole } from "@027apps/finances/members.js";
import type { Rule } from "@027apps/finances/rules.js";
import type { EnvelopeColorSlot, EnvelopeView } from "@027apps/finances/envelopes.js";
import type { ConceptPatternView } from "@027apps/finances/concepts.js";
import type {
  RecurringOverrideStatus,
  RecurringOverrideView,
  RecurringView,
} from "@027apps/finances/recurring.js";

/**
 * Browser calls to the Finances API. The review never leaves client memory:
 * these helpers only carry the multipart upload, the confirmed batch and a
 * movement correction. Nothing here touches localStorage, sessionStorage,
 * cookies or the URL.
 */

export interface FinancesFailure {
  code: string;
  reason: string | null;
  requestId: string | null;
  details?: Record<string, unknown>;
}

export type FinancesResult<T> =
  | { ok: true; value: T }
  | { ok: false; failure: FinancesFailure };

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
    occurrence: number;
    learn_rule: boolean;
    /** Sent only when the reviewer explicitly marks or unmarks the concept variable. */
    category_variable?: boolean;
  }>;
  acknowledge_checksum?: boolean;
  reason?: "mismatch" | "unverifiable" | null;
}

export interface BudgetAlert {
  group_key: string;
  month: string;
  amount_minor: number;
  spent_minor: number;
  percent: number;
  status: "warning" | "exceeded";
}

export interface ConfirmImportResult {
  import_id: string;
  created: number;
  skipped: Array<{ row_id: string; reason: "already_imported" }>;
  budget_alerts: BudgetAlert[];
}

export interface BudgetProgress {
  group_key: string;
  month: string;
  amount_minor: number;
  spent_minor: number;
  remaining_minor: number;
  percent: number;
  status: "ok" | "warning" | "exceeded";
}

export interface BudgetsResult {
  account_id: string;
  currency: string;
  month: string;
  budgets: BudgetProgress[];
}

export interface BudgetView {
  account_id: string;
  group_key: string;
  amount_minor: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string;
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

export interface MovementBulkFilterPayload {
  concept?: string;
  from?: string;
  to?: string;
  bank_account_id?: string;
  categories?: string[];
  nature?: string;
  recurring?: string;
  cost_type?: string;
  beneficiary?: string;
  reimbursable?: string;
  envelope_id?: string | null;
  no_envelope?: boolean;
}

export interface MovementBulkPayload {
  account_id: string;
  filters: MovementBulkFilterPayload;
  changes: MovementCorrectionPayload;
  learn_rule?: boolean;
  dry_run?: boolean;
}

export interface MovementBulkSample {
  id: string;
  occurred_on: string;
  concept: string;
  amount_minor: number;
  currency: string;
  category_key: string;
  normalized_concept: string;
}

export interface MovementBulkResult {
  dry_run: boolean;
  matched_count: number;
  updated_count: number;
  rule_updated: boolean;
  distinct_concepts: number;
  learn_rule_possible: boolean;
  truncated: boolean;
  sample: MovementBulkSample[];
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
export function failureOf(status: number, body: unknown): FinancesFailure {
  const error = isRecord(body) && isRecord(body.error) ? body.error : {};
  const details = isRecord(error.details) ? error.details : undefined;
  return {
    code: stringOf(error.code) ?? defaultCode(status),
    reason: stringOf(error.reason) ?? stringOf(details?.reason),
    requestId: stringOf(error.request_id) ?? stringOf(error.requestId),
    ...(details ? { details } : {}),
  };
}

async function readFailure(response: Response): Promise<FinancesFailure> {
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  return failureOf(response.status, body);
}

function transportFailure(): FinancesFailure {
  return { code: "network", reason: null, requestId: null };
}

async function requestJson<T>(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
): Promise<FinancesResult<T>> {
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

export interface ExtractionProgress {
  completed: number;
  total: number;
  stage: "plan" | "parts" | "complete" | "fallback" | "legacy";
}

export interface ExtractionPlanChunk {
  index: number;
  text: string;
}

export type ExtractionPlanResponse =
  | { mode: "single" }
  | {
      mode: "chunked";
      extraction_id: string;
      plan_token: string;
      expires_at: string;
      chunk_count: number;
      chunks: ExtractionPlanChunk[];
      /** Deterministic structure signed in the plan token; echo it to complete. */
      baseline?: ExtractionBaseline | null;
    };

export interface ExtractionPartOutcome {
  answers: Array<{
    connectorId: string;
    model: string;
    part: unknown;
  }>;
}

export interface ExtractionPartResponse {
  index: number;
  outcome: ExtractionPartOutcome;
  part_token: string;
  expires_at: string;
}

export interface ExtractionPartResult {
  index: number;
  outcome: ExtractionPartOutcome;
  part_token: string;
}

export type ChunkedExtractionPlan = Extract<ExtractionPlanResponse, { mode: "chunked" }>;

/** Optional local checkpoint sink for resumable chunked extraction. */
export interface ExtractionCheckpoint {
  plan?: ChunkedExtractionPlan | null;
  parts: ExtractionPartResult[];
  savePlan(plan: ChunkedExtractionPlan): void | Promise<void>;
  saveParts(parts: ExtractionPartResult[]): void | Promise<void>;
  resetProgress(): void | Promise<void>;
}

export interface ExtractStatementInput {
  accountId: string;
  bankAccountId: string;
  file: File;
  onProgress?: (progress: ExtractionProgress) => void;
  checkpoint?: ExtractionCheckpoint;
}

/** Bounded concurrency for the chunk calls; the server allows 300 s per part. */
export const EXTRACTION_PART_CONCURRENCY = 3;

const PDF_SIGNATURE = "%PDF-";

async function isPdfFile(file: File): Promise<boolean> {
  try {
    const head = new Uint8Array(await file.slice(0, PDF_SIGNATURE.length).arrayBuffer());
    return new TextDecoder("ascii").decode(head) === PDF_SIGNATURE;
  } catch {
    return false;
  }
}

function extractForm(accountId: string, bankAccountId: string, file: File): FormData {
  const form = new FormData();
  form.set("account_id", accountId);
  form.set("bank_account_id", bankAccountId);
  form.set("file", file);
  return form;
}

/** Legacy single-call extraction; `deterministic` asks for the no-AI fallback. */
export function requestLegacyExtract(
  input: { accountId: string; bankAccountId: string; file: File; deterministic?: boolean },
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<StatementReview>> {
  const url = input.deterministic
    ? "/api/v1/finances/extract?deterministic=1"
    : "/api/v1/finances/extract";
  return requestJson<StatementReview>(fetchImpl, url, {
    method: "POST",
    body: extractForm(input.accountId, input.bankAccountId, input.file),
  });
}

function planFailureNeedsDeterministic(failure: FinancesFailure): boolean {
  return failure.code === "validation_failed" && failure.reason === "ai_invalid_output";
}

function transientPartFailure(failure: FinancesFailure): boolean {
  return (
    failure.code === "network" ||
    failure.code === "internal" ||
    failure.code === "rate_limited" ||
    failure.reason === "ai_unavailable"
  );
}

function requestExtractionPart(
  planToken: string,
  chunk: ExtractionPlanChunk,
  fetchImpl: FetchLike,
): Promise<FinancesResult<ExtractionPartResponse>> {
  return requestJson<ExtractionPartResponse>(
    fetchImpl,
    "/api/v1/finances/extractions/part",
    {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ plan_token: planToken, index: chunk.index, text: chunk.text }),
    },
  );
}

async function requestPartWithRetry(
  planToken: string,
  chunk: ExtractionPlanChunk,
  fetchImpl: FetchLike,
): Promise<FinancesResult<ExtractionPartResponse>> {
  const first = await requestExtractionPart(planToken, chunk, fetchImpl);
  if (first.ok || !transientPartFailure(first.failure)) return first;
  return requestExtractionPart(planToken, chunk, fetchImpl);
}

/**
 * Title of the blocking progress modal: batch progress while chunked phases
 * run, the existing "Analyzing statement…" text otherwise.
 */
export function extractionProgressTitle(
  progress: ExtractionProgress | null | undefined,
  translate: (text: string, params?: Record<string, string | number>) => string,
): string {
  if (
    progress &&
    progress.total > 0 &&
    (progress.stage === "parts" || progress.stage === "complete")
  ) {
    const current = Math.min(progress.completed + 1, progress.total);
    return translate("Interpreting batch {current} of {total}", {
      current,
      total: progress.total,
    });
  }
  return translate("Analyzing statement…");
}

/**
 * Extracts a statement into the in-memory review.
 *
 * PDFs keep the legacy single call (the server reads the document). CSV/XLSX
 * statements go through the stateless phases: a chunk plan, bounded parallel
 * part calls (at most three in flight, each retried once on a transient
 * failure) and a completion call that merges and finalizes exactly like the
 * legacy route. A statement that cannot be chunked (`mode: "single"`) uses the
 * legacy route; when a part still fails after its retry the deterministic
 * fallback route returns the review marked with `deterministic_fallback`.
 * Nothing is written to localStorage, sessionStorage, cookies or the URL.
 */
// eslint-disable-next-line max-params
async function runExtractionPartPool(
  plan: ChunkedExtractionPlan,
  fetchImpl: FetchLike,
  onProgress?: (progress: ExtractionProgress) => void,
  existing: ExtractionPartResult[] = [],
  saveParts?: (parts: ExtractionPartResult[]) => void | Promise<void>,
): Promise<ExtractionPartResult[] | null> {
  const total = plan.chunk_count;
  const byIndex = new Map<number, ExtractionPartResult>();
  for (const part of existing) {
    if (Number.isInteger(part.index) && part.index >= 0 && part.index < total) {
      byIndex.set(part.index, part);
    }
  }
  let completed = byIndex.size;
  onProgress?.({ completed, total, stage: "parts" });
  const ordered = (): ExtractionPartResult[] =>
    plan.chunks
      .map((chunk) => byIndex.get(chunk.index))
      .filter((entry): entry is ExtractionPartResult => entry !== undefined);
  const pending = plan.chunks.filter((chunk) => !byIndex.has(chunk.index));
  let failed = false;
  let nextIndex = 0;
  let persistChain: Promise<void> = Promise.resolve();
  const worker = async (): Promise<void> => {
    for (;;) {
      if (failed) return;
      const position = nextIndex;
      if (position >= pending.length) return;
      nextIndex += 1;
      const chunk = pending[position]!;
      const result = await requestPartWithRetry(plan.plan_token, chunk, fetchImpl);
      if (!result.ok) {
        failed = true;
        return;
      }
      byIndex.set(chunk.index, {
        index: chunk.index,
        outcome: result.value.outcome,
        part_token: result.value.part_token,
      });
      completed += 1;
      const snapshot = ordered();
      const done = completed;
      const write = persistChain.then(() => saveParts?.(snapshot));
      persistChain = write.then(
        () => undefined,
        () => undefined,
      );
      onProgress?.({ completed: done, total, stage: "parts" });
      await write;
    }
  };
  const workers = Array.from(
    { length: Math.min(EXTRACTION_PART_CONCURRENCY, pending.length) },
    () => worker(),
  );
  await Promise.all(workers);
  if (failed) return null;
  const parts = ordered();
  return parts.length === total ? parts : null;
}

async function completeChunkedExtraction(
  plan: ChunkedExtractionPlan,
  input: ExtractStatementInput,
  fetchImpl: FetchLike,
  existingParts: ExtractionPartResult[] = [],
): Promise<FinancesResult<StatementReview>> {
  const total = plan.chunk_count;
  const parts = await runExtractionPartPool(
    plan,
    fetchImpl,
    input.onProgress,
    existingParts,
    input.checkpoint?.saveParts,
  );
  if (!parts) {
    await input.checkpoint?.resetProgress?.();
    input.onProgress?.({ completed: 0, total: 0, stage: "fallback" });
    return requestLegacyExtract(
      { accountId: input.accountId, bankAccountId: input.bankAccountId, file: input.file, deterministic: true },
      fetchImpl,
    );
  }
  input.onProgress?.({ completed: total, total, stage: "complete" });
  return requestJson<StatementReview>(fetchImpl, "/api/v1/finances/extractions/complete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      plan_token: plan.plan_token,
      parts,
      ...(plan.baseline ? { baseline: plan.baseline } : {}),
    }),
  });
}

function planShapeInvalid(plan: ChunkedExtractionPlan): boolean {
  if (plan.chunk_count < 1) return true;
  if (!Array.isArray(plan.chunks) || plan.chunks.length !== plan.chunk_count) return true;
  return typeof plan.plan_token !== "string" || plan.plan_token.length === 0;
}

function planExpired(plan: ChunkedExtractionPlan): boolean {
  if (!plan.expires_at) return false;
  const expiresAt = Date.parse(plan.expires_at);
  return !Number.isFinite(expiresAt) || expiresAt <= Date.now();
}

/**
 * Extracts a statement into the in-memory review.
 *
 * PDFs keep the legacy single call (the server reads the document). CSV/XLSX
 * statements go through the stateless phases: a chunk plan, bounded parallel
 * part calls (at most three in flight, each retried once on a transient
 * failure) and a completion call that merges and finalizes exactly like the
 * legacy route. A saved checkpoint plan and completed parts resume the
 * remaining batches; every new plan/part is reported to the checkpoint. A
 * statement that cannot be chunked (`mode: "single"`) uses the legacy route;
 * when a part still fails after its retry the deterministic fallback route
 * returns the review marked with `deterministic_fallback`.
 */
// eslint-disable-next-line complexity
export async function requestExtractStatement(
  input: ExtractStatementInput,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<StatementReview>> {
  if (await isPdfFile(input.file)) {
    input.onProgress?.({ completed: 0, total: 0, stage: "legacy" });
    return requestLegacyExtract(input, fetchImpl);
  }
  const saved = input.checkpoint?.plan ?? null;
  const useSaved = saved !== null && !planShapeInvalid(saved) && !planExpired(saved);
  if (saved !== null && !useSaved) await input.checkpoint?.resetProgress?.();
  input.onProgress?.({ completed: 0, total: 0, stage: "plan" });
  let plan: ExtractionPlanResponse;
  if (useSaved && saved !== null) {
    plan = saved;
  } else {
    const planResult = await requestJson<ExtractionPlanResponse>(
      fetchImpl,
      "/api/v1/finances/extractions",
      {
        method: "POST",
        body: extractForm(input.accountId, input.bankAccountId, input.file),
      },
    );
    if (!planResult.ok) {
      return planFailureNeedsDeterministic(planResult.failure)
        ? fallbackLegacy(input, fetchImpl)
        : planResult;
    }
    plan = planResult.value;
  }
  if (plan.mode === "single") {
    input.onProgress?.({ completed: 0, total: 0, stage: "legacy" });
    return requestLegacyExtract(input, fetchImpl);
  }
  if (planShapeInvalid(plan)) {
    await input.checkpoint?.resetProgress?.();
    return { ok: false, failure: { code: "internal", reason: "extraction_plan_invalid", requestId: null } };
  }
  if (!useSaved) {
    await input.checkpoint?.savePlan?.(plan);
    await input.checkpoint?.saveParts?.([]);
  }
  return completeChunkedExtraction(
    plan,
    input,
    fetchImpl,
    useSaved ? input.checkpoint?.parts ?? [] : [],
  );
}

async function fallbackLegacy(
  input: ExtractStatementInput,
  fetchImpl: FetchLike,
): Promise<FinancesResult<StatementReview>> {
  await input.checkpoint?.resetProgress?.();
  input.onProgress?.({ completed: 0, total: 0, stage: "fallback" });
  return requestLegacyExtract(
    { accountId: input.accountId, bankAccountId: input.bankAccountId, file: input.file, deterministic: true },
    fetchImpl,
  );
}

/** POST /api/v1/finances/imports — one confirmed batch with an Idempotency-Key. */
export function requestConfirmImport(
  payload: ConfirmImportPayload,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<ConfirmImportResult>> {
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
): Promise<FinancesResult<MovementView>> {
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

async function requestNoContent(
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit,
): Promise<FinancesResult<void>> {
  try {
    const response = await fetchImpl(url, init);
    if (!response.ok) {
      return { ok: false, failure: await readFailure(response) };
    }
    return { ok: true, value: undefined };
  } catch {
    return { ok: false, failure: transportFailure() };
  }
}

function writeHeaders(idempotencyKey?: string): Record<string, string> {
  return {
    "content-type": "application/json",
    ...(idempotencyKey ? { "idempotency-key": idempotencyKey } : {}),
  };
}

export interface CreateAccountPayload {
  name: string;
  base_currency: string;
  /** Optional owner email; only a panel admin may name another existing user. */
  owner_email?: string;
}

export interface AddBankAccountPayload {
  name: string;
  institution?: string | null;
  kind: "checking" | "savings" | "card" | "cash";
  currency?: string;
  iban_last4?: string | null;
}

export interface RuleUpdatePayload {
  pattern?: string;
  category_key?: string;
  active?: boolean;
}

export interface RuleCreatePayload {
  account_id: string;
  pattern: string;
  category_key: string;
  match?: "exact" | "prefix" | "contains";
  nature?: "one_off" | "subscription" | "refund" | "fee" | "transfer";
  recurring?: "yes" | "no";
  cost_type?: "fixed" | "variable";
  beneficiary?: "me" | "partner" | "children" | "household" | "others";
  reimbursable?: "yes" | "no" | "pending";
  envelope_id?: string | null;
}

export interface CreateEnvelopePayload {
  account_id: string;
  name: string;
  color_slot?: EnvelopeColorSlot;
}

export interface UpdateEnvelopePayload {
  name?: string;
  color_slot?: EnvelopeColorSlot;
}

/** POST /api/v1/finances/envelopes — create a report envelope. */
export async function requestCreateEnvelope(
  payload: CreateEnvelopePayload,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<EnvelopeView>> {
  const result = await requestJson<{ envelope: EnvelopeView }>(
    fetchImpl,
    "/api/v1/finances/envelopes",
    { method: "POST", headers: writeHeaders(idempotencyKey), body: JSON.stringify(payload) },
  );
  return result.ok ? { ok: true, value: result.value.envelope } : result;
}

/** PATCH /api/v1/finances/envelopes — edit a report envelope's name or colour. */
export async function requestUpdateEnvelope(
  envelopeId: string,
  payload: UpdateEnvelopePayload,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<EnvelopeView>> {
  const result = await requestJson<{ envelope: EnvelopeView }>(
    fetchImpl,
    "/api/v1/finances/envelopes",
    {
      method: "PATCH",
      headers: writeHeaders(idempotencyKey),
      body: JSON.stringify({ id: envelopeId, ...payload }),
    },
  );
  return result.ok ? { ok: true, value: result.value.envelope } : result;
}

/** POST /api/v1/finances/accounts — create a shared account (caller is owner unless an admin names another). */
export async function requestCreateAccount(
  payload: CreateAccountPayload,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<AccountView>> {
  const result = await requestJson<{ account: AccountView }>(
    fetchImpl,
    "/api/v1/finances/accounts",
    { method: "POST", headers: writeHeaders(idempotencyKey), body: JSON.stringify(payload) },
  );
  return result.ok ? { ok: true, value: result.value.account } : result;
}

/** POST /api/v1/finances/accounts/{id}/bank-accounts — add a bank account. */
export async function requestAddBankAccount(
  accountId: string,
  payload: AddBankAccountPayload,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<BankAccountView>> {
  const result = await requestJson<{ bank_account: BankAccountView }>(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/bank-accounts`,
    { method: "POST", headers: writeHeaders(idempotencyKey), body: JSON.stringify(payload) },
  );
  return result.ok ? { ok: true, value: result.value.bank_account } : result;
}

/** PATCH /api/v1/finances/accounts/{id}/bank-accounts/{bankId} — switch a bank account's reminder. */
export async function requestSetBankAccountReminder(
  accountId: string,
  bankAccountId: string,
  enabled: boolean,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<BankAccountView>> {
  const result = await requestJson<{ bank_account: BankAccountView }>(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/bank-accounts/${encodeURIComponent(bankAccountId)}`,
    {
      method: "PATCH",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ statement_reminder_enabled: enabled }),
    },
  );
  return result.ok ? { ok: true, value: result.value.bank_account } : result;
}

/** POST /api/v1/finances/accounts/{id}/archive — owner archives an account. */
export async function requestArchiveAccount(
  accountId: string,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<AccountView>> {
  const result = await requestJson<{ account: AccountView }>(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/archive`,
    { method: "POST", headers: writeHeaders(idempotencyKey) },
  );
  return result.ok ? { ok: true, value: result.value.account } : result;
}

/** POST /api/v1/finances/accounts/{id}/reset — owner clears a group's imported data. */
export function requestResetAccountData(
  accountId: string,
  confirmName: string,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<ResetAccountDataResult>> {
  return requestJson<ResetAccountDataResult>(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/reset`,
    {
      method: "POST",
      headers: writeHeaders(idempotencyKey),
      body: JSON.stringify({ confirm_name: confirmName }),
    },
  );
}

/** POST /api/v1/finances/accounts/{id}/owner — super_admin assigns an owner. */
export function requestAssignOwner(
  accountId: string,
  email: string,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<{ message: string }>> {
  return requestJson<{ message: string }>(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/owner`,
    { method: "POST", headers: writeHeaders(idempotencyKey), body: JSON.stringify({ email }) },
  );
}

/** GET /api/v1/finances/accounts/{id}/members — list members. */
export async function requestListMembers(
  accountId: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<MemberView[]>> {
  const result = await requestJson<{ members: MemberView[] }>(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/members`,
    { method: "GET" },
  );
  return result.ok ? { ok: true, value: result.value.members } : result;
}

/** POST /api/v1/finances/accounts/{id}/members — owner adds by email (generic answer). */
export async function requestInviteMember(
  accountId: string,
  payload: { email: string; role?: MemberRole },
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<{ message: string }>> {
  return requestJson<{ message: string }>(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/members`,
    { method: "POST", headers: writeHeaders(), body: JSON.stringify(payload) },
  );
}

/** PATCH /api/v1/finances/accounts/{id}/members/{memberId} — owner changes role. */
export async function requestChangeMemberRole(
  accountId: string,
  memberId: string,
  role: MemberRole,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<MemberView>> {
  const result = await requestJson<{ member: MemberView }>(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/members/${encodeURIComponent(memberId)}`,
    { method: "PATCH", headers: writeHeaders(), body: JSON.stringify({ role }) },
  );
  return result.ok ? { ok: true, value: result.value.member } : result;
}

/** DELETE /api/v1/finances/accounts/{id}/members/{memberId} — owner removes a member. */
export function requestRemoveMember(
  accountId: string,
  memberId: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<void>> {
  return requestNoContent(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/members/${encodeURIComponent(memberId)}`,
    { method: "DELETE" },
  );
}

/** POST /api/v1/finances/accounts/{id}/leave — caller leaves the account. */
export function requestLeaveAccount(
  accountId: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<void>> {
  return requestNoContent(
    fetchImpl,
    `/api/v1/finances/accounts/${encodeURIComponent(accountId)}/leave`,
    { method: "POST" },
  );
}

/** POST /api/v1/finances/rules — create a manual rule. */
export async function requestCreateRule(
  payload: RuleCreatePayload,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<Rule>> {
  const result = await requestJson<{ rule: Rule }>(fetchImpl, "/api/v1/finances/rules", {
    method: "POST",
    headers: writeHeaders(idempotencyKey),
    body: JSON.stringify(payload),
  });
  return result.ok ? { ok: true, value: result.value.rule } : result;
}

/** PATCH /api/v1/finances/rules/{id} — edit pattern/category or activate/silence. */
export async function requestUpdateRule(
  ruleId: string,
  payload: RuleUpdatePayload,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<Rule>> {
  const result = await requestJson<{ rule: Rule }>(
    fetchImpl,
    `/api/v1/finances/rules/${encodeURIComponent(ruleId)}`,
    { method: "PATCH", headers: writeHeaders(idempotencyKey), body: JSON.stringify(payload) },
  );
  return result.ok ? { ok: true, value: result.value.rule } : result;
}

/** DELETE /api/v1/finances/rules/{id} — delete a manual rule only. */
export function requestDeleteRule(
  ruleId: string,
  idempotencyKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<void>> {
  return requestNoContent(
    fetchImpl,
    `/api/v1/finances/rules/${encodeURIComponent(ruleId)}`,
    { method: "DELETE", headers: writeHeaders(idempotencyKey) },
  );
}

/** PATCH /api/v1/finances/concepts/{id} — toggle a concept's category_variable flag. */
export async function requestSetConceptVariable(
  conceptId: string,
  categoryVariable: boolean,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<ConceptPatternView>> {
  const result = await requestJson<{ concept: ConceptPatternView }>(
    fetchImpl,
    `/api/v1/finances/concepts/${encodeURIComponent(conceptId)}`,
    {
      method: "PATCH",
      headers: writeHeaders(),
      body: JSON.stringify({ category_variable: categoryVariable }),
    },
  );
  return result.ok ? { ok: true, value: result.value.concept } : result;
}

/** GET /api/v1/finances/budgets — monthly budgets with progress. */
export function requestListBudgets(
  accountId: string,
  month: string | null = null,
  fetchImpl: FetchLike = fetch,
  bankAccountId: string | null = null,
): Promise<FinancesResult<BudgetsResult>> {
  const params = new URLSearchParams({ account_id: accountId });
  if (month && month.length > 0) params.set("month", month);
  if (bankAccountId) params.set("bank_account_id", bankAccountId);
  return requestJson<BudgetsResult>(
    fetchImpl,
    `/api/v1/finances/budgets?${params.toString()}`,
    { method: "GET" },
  );
}

/** PUT /api/v1/finances/budgets/{groupKey} — create or replace a monthly budget. */
export async function requestUpsertBudget(
  accountId: string,
  groupKey: string,
  amountMinor: number,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<BudgetView>> {
  const params = new URLSearchParams({ account_id: accountId });
  const result = await requestJson<{ budget: BudgetView }>(
    fetchImpl,
    `/api/v1/finances/budgets/${encodeURIComponent(groupKey)}?${params.toString()}`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ amount_minor: amountMinor }),
    },
  );
  return result.ok ? { ok: true, value: result.value.budget } : result;
}

/** DELETE /api/v1/finances/budgets/{groupKey} — remove a monthly budget. */
export function requestDeleteBudget(
  accountId: string,
  groupKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<void>> {
  const params = new URLSearchParams({ account_id: accountId });
  return requestNoContent(
    fetchImpl,
    `/api/v1/finances/budgets/${encodeURIComponent(groupKey)}?${params.toString()}`,
    { method: "DELETE" },
  );
}

/** GET /api/v1/finances/recurring — recurring expenses detected from movements. */
export function requestListRecurring(
  accountId: string,
  includeMuted = false,
  fetchImpl: FetchLike = fetch,
  bankAccountId: string | null = null,
): Promise<FinancesResult<RecurringView>> {
  const params = new URLSearchParams({ account_id: accountId });
  if (includeMuted) params.set("include_muted", "true");
  if (bankAccountId) params.set("bank_account_id", bankAccountId);
  return requestJson<RecurringView>(
    fetchImpl,
    `/api/v1/finances/recurring?${params.toString()}`,
    { method: "GET" },
  );
}

/** PUT /api/v1/finances/recurring/{seriesKey} — confirm or mute a series. */
export async function requestSetRecurringStatus(
  accountId: string,
  seriesKey: string,
  status: RecurringOverrideStatus,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<RecurringOverrideView>> {
  const params = new URLSearchParams({ account_id: accountId });
  const result = await requestJson<{ override: RecurringOverrideView }>(
    fetchImpl,
    `/api/v1/finances/recurring/${encodeURIComponent(seriesKey)}?${params.toString()}`,
    {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ status }),
    },
  );
  return result.ok ? { ok: true, value: result.value.override } : result;
}

/** DELETE /api/v1/finances/recurring/{seriesKey} — restore a series to detected. */
export function requestClearRecurringStatus(
  accountId: string,
  seriesKey: string,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<void>> {
  const params = new URLSearchParams({ account_id: accountId });
  return requestNoContent(
    fetchImpl,
    `/api/v1/finances/recurring/${encodeURIComponent(seriesKey)}?${params.toString()}`,
    { method: "DELETE" },
  );
}

/** POST /api/v1/finances/movements/bulk — preview or apply a filtered reclassification. */
export function requestMovementBulk(
  payload: MovementBulkPayload,
  fetchImpl: FetchLike = fetch,
): Promise<FinancesResult<MovementBulkResult>> {
  return requestJson<MovementBulkResult>(fetchImpl, "/api/v1/finances/movements/bulk", {
    method: "POST",
    headers: writeHeaders(),
    body: JSON.stringify(payload),
  });
}

/** A fresh Idempotency-Key for one write attempt. */
export function freshIdempotencyKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}
