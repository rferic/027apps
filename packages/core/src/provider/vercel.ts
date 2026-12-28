/**
 * Vercel provider adapter: the only implementation of `ProviderAdapter`.
 *
 * Reads two documented/plan-exposed sources with the stored read-only token:
 * - `GET /v1/billing/charges`: FOCUS v1.3 newline-delimited daily charges, up
 *   to one year per request. An empty 200 body means the plan/range has no
 *   recorded charges (Hobby never bills), 402 means the plan has no billing,
 *   and a 404 whose error code is `costs_not_found` (Hobby's real answer) or
 *   `not_found` (scope-dependent token) also means no billing. Any other 404
 *   is a provider error.
 * - `POST /v1/usage-metrics/query`: the usage metrics the plan exposes (the
 *   same endpoint the Vercel CLI reads), one query per known metric. A metric
 *   the plan does not expose is skipped, never promoted to a provider error.
 *
 * The token travels only in the `Authorization` header. URLs, bodies, errors
 * and outcomes never carry it, and provider response bodies are never echoed.
 */

import type {
  DailyCharge,
  ProviderAdapter,
  ProviderMetric,
  ProviderReadInput,
  ProviderReadOutcome,
  ProviderVerifyResult,
} from "./adapter";

const BASE_URL = "https://api.vercel.com";
const DEFAULT_RANGE_DAYS = 30;
const MAX_RANGE_DAYS = 365;
const DAY_MS = 86_400_000;
const TIMEOUT_MS = 15_000;

/** Known usage metrics with their canonical unit key; the UI translates both. */
export const VERCEL_METRIC_DEFINITIONS = [
  { key: "function_invocations", unit: "count" },
  { key: "fluid_duration", unit: "gb_hours" },
  { key: "fluid_cpu_duration", unit: "hours" },
  { key: "edge_requests", unit: "count" },
  { key: "fast_data_transfer", unit: "gb" },
  { key: "fast_origin_transfer", unit: "gb" },
] as const;

export interface VercelAdapterOptions {
  fetch?: typeof fetch;
  now?: () => Date;
  timeoutMs?: number;
}

type ChargesResult =
  | { kind: "rows"; rows: RawCharge[] }
  | { kind: "no_billing" }
  | { kind: "invalid_credentials" }
  | { kind: "error"; errorCode: string };

interface RawCharge {
  date: string;
  amountMicros: number;
  currency: string | null;
}

function utcDayStart(date: Date, offsetDays = 0): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + offsetDays),
  );
}

function rangeOf(now: Date, requestedDays: number | undefined): { from: Date; to: Date } {
  const days = Math.min(
    MAX_RANGE_DAYS,
    Math.max(1, Math.floor(requestedDays ?? DEFAULT_RANGE_DAYS)),
  );
  const to = utcDayStart(now, 1);
  return { from: new Date(to.getTime() - days * DAY_MS), to };
}

function authHeaders(token: string): Record<string, string> {
  return { authorization: `Bearer ${token}`, accept: "application/jsonl, application/json" };
}

function toMicros(value: unknown): number | null {
  const amount = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  if (!Number.isFinite(amount)) return null;
  return Math.round(amount * 1_000_000);
}

function parseChargeLine(line: string): RawCharge | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const row = parsed as Record<string, unknown>;
  const periodStart = row.ChargePeriodStart;
  const amountMicros = toMicros(row.BilledCost);
  if (typeof periodStart !== "string" || amountMicros === null) return null;
  const date = periodStart.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const currency =
    typeof row.BillingCurrency === "string" && /^[A-Z]{3}$/.test(row.BillingCurrency)
      ? row.BillingCurrency
      : null;
  return { date, amountMicros, currency };
}

/** Empty body (or whitespace) is a valid empty answer; anything else must be JSONL. */
function parseChargeBody(body: string): RawCharge[] | null {
  const trimmed = body.trim();
  if (trimmed.length === 0) return [];
  const rows: RawCharge[] = [];
  for (const line of trimmed.split(/\r?\n/)) {
    if (line.trim().length === 0) continue;
    const row = parseChargeLine(line);
    if (!row) return null;
    rows.push(row);
  }
  return rows;
}

type FetchOperation = "verify" | "read";

/** Provider error codes are short slugs; anything else (or carrying the token) is dropped. */
function safeProviderCode(code: string | null, token: string): string | null {
  if (code === null) return null;
  const trimmed = code.trim();
  if (token.length > 0 && trimmed.includes(token)) return null;
  if (!/^[a-z0-9_-]{1,40}$/i.test(trimmed)) return null;
  return trimmed.toLowerCase();
}

/** One structured line per failed provider call: status and codes only, never token or body. */
function logProviderFailure(
  operation: FetchOperation,
  fields: { status?: number; providerCode?: string | null; errorCode: string },
): void {
  const entry: Record<string, unknown> = {
    level: "warn",
    msg: `provider ${operation} failed`,
    errorCode: fields.errorCode,
  };
  if (fields.status !== undefined) entry.status = fields.status;
  if (fields.providerCode) entry.providerCode = fields.providerCode;
  console.warn(JSON.stringify(entry));
}

function statusErrorCode(status: number, providerCode: string | null): string {
  if (status === 429) return "provider_rate_limited";
  if (providerCode) return `provider_error_${providerCode}`;
  return `provider_http_${status}`;
}

/** Reads only the provider error code; the body is consumed and never echoed. */
async function readErrorCode(response: Response): Promise<string | null> {
  try {
    const parsed: unknown = JSON.parse(await response.text());
    if (typeof parsed !== "object" || parsed === null) return null;
    const error = (parsed as Record<string, unknown>).error;
    if (typeof error !== "object" || error === null) return null;
    const code = (error as Record<string, unknown>).code;
    return typeof code === "string" ? code : null;
  } catch {
    return null;
  }
}

async function fetchCharges(
  fetcher: typeof fetch,
  timeoutMs: number,
  token: string,
  range: { from: Date; to: Date },
  operation: FetchOperation,
): Promise<ChargesResult> {
  const url = new URL("/v1/billing/charges", BASE_URL);
  url.searchParams.set("from", range.from.toISOString());
  url.searchParams.set("to", range.to.toISOString());
  let response: Response;
  try {
    response = await fetcher(url.toString(), {
      method: "GET",
      headers: authHeaders(token),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch {
    logProviderFailure(operation, { errorCode: "provider_unavailable" });
    return { kind: "error", errorCode: "provider_unavailable" };
  }

  if (response.status === 401 || response.status === 403) {
    const providerCode = safeProviderCode(await readErrorCode(response), token);
    logProviderFailure(operation, {
      status: response.status,
      providerCode,
      errorCode: "provider_unauthorized",
    });
    return { kind: "invalid_credentials" };
  }
  if (response.status === 402) return { kind: "no_billing" };
  if (response.status !== 200) {
    const providerCode = safeProviderCode(await readErrorCode(response), token);
    if (
      response.status === 404 &&
      (providerCode === "costs_not_found" || providerCode === "not_found")
    ) {
      return { kind: "no_billing" };
    }
    const errorCode = statusErrorCode(response.status, providerCode);
    logProviderFailure(operation, { status: response.status, providerCode, errorCode });
    return { kind: "error", errorCode };
  }

  let body: string;
  try {
    body = await response.text();
  } catch {
    logProviderFailure(operation, { status: response.status, errorCode: "provider_unavailable" });
    return { kind: "error", errorCode: "provider_unavailable" };
  }
  const rows = parseChargeBody(body);
  if (!rows) {
    logProviderFailure(operation, { status: response.status, errorCode: "provider_bad_response" });
    return { kind: "error", errorCode: "provider_bad_response" };
  }
  return { kind: "rows", rows };
}

function aggregateCharges(rows: RawCharge[]): {
  charges: DailyCharge[];
  currency: string | null;
} {
  const byDay = new Map<string, number>();
  let currency: string | null = null;
  for (const row of rows) {
    byDay.set(row.date, (byDay.get(row.date) ?? 0) + row.amountMicros);
    if (!currency && row.currency) currency = row.currency;
  }
  const charges = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, amountMicros]) => ({ date, amountMicros }));
  return { charges, currency };
}

async function queryMetric(
  fetcher: typeof fetch,
  timeoutMs: number,
  token: string,
  metric: (typeof VERCEL_METRIC_DEFINITIONS)[number],
  range: { from: Date; to: Date },
): Promise<ProviderMetric | null> {
  const url = new URL("/v1/usage-metrics/query", BASE_URL);
  try {
    const response = await fetcher(url.toString(), {
      method: "POST",
      headers: { ...authHeaders(token), "content-type": "application/json" },
      body: JSON.stringify({
        metric: metric.key,
        from: range.from.toISOString(),
        to: range.to.toISOString(),
        format: "timeseries",
        granularity: { unit: "day", step: 1 },
        views: { total: { groupBy: [] } },
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) return null;
    const payload: unknown = await response.json();
    if (typeof payload !== "object" || payload === null) return null;
    const results = (payload as Record<string, unknown>).results;
    if (typeof results !== "object" || results === null) return null;
    const total = (results as Record<string, unknown>).totalValue;
    if (typeof total !== "number" || !Number.isFinite(total) || total <= 0) return null;
    return { key: metric.key, value: total, unit: metric.unit };
  } catch {
    return null;
  }
}

async function readMetrics(
  fetcher: typeof fetch,
  timeoutMs: number,
  token: string,
  range: { from: Date; to: Date },
): Promise<ProviderMetric[]> {
  const metrics = await Promise.all(
    VERCEL_METRIC_DEFINITIONS.map((metric) =>
      queryMetric(fetcher, timeoutMs, token, metric, range),
    ),
  );
  return metrics.filter((metric): metric is ProviderMetric => metric !== null);
}

function errorOutcome(state: "invalid_credentials" | "provider_error", errorCode: string): ProviderReadOutcome {
  return { state, currency: null, charges: [], metrics: [], errorCode };
}

export function createVercelAdapter(options: VercelAdapterOptions = {}): ProviderAdapter {
  const fetcher = options.fetch ?? globalThis.fetch;
  const now = options.now ?? (() => new Date());
  const timeoutMs = options.timeoutMs ?? TIMEOUT_MS;

  return {
    id: "vercel",

    async verify(token: string): Promise<ProviderVerifyResult> {
      const range = { from: utcDayStart(now(), -1), to: utcDayStart(now(), 1) };
      const result = await fetchCharges(fetcher, timeoutMs, token, range, "verify");
      if (result.kind === "rows" || result.kind === "no_billing") return { ok: true };
      if (result.kind === "invalid_credentials") {
        return { ok: false, reason: "invalid_credentials" };
      }
      return { ok: false, reason: "unavailable" };
    },

    async read(input: ProviderReadInput): Promise<ProviderReadOutcome> {
      const range = rangeOf(input.now, input.rangeDays);
      const charges = await fetchCharges(fetcher, timeoutMs, input.token, range, "read");
      if (charges.kind === "invalid_credentials") {
        return errorOutcome("invalid_credentials", "provider_unauthorized");
      }
      if (charges.kind === "error") return errorOutcome("provider_error", charges.errorCode);

      const metrics = await readMetrics(fetcher, timeoutMs, input.token, range);
      if (charges.kind === "rows" && charges.rows.length > 0) {
        const aggregated = aggregateCharges(charges.rows);
        return {
          state: "ok",
          currency: aggregated.currency,
          charges: aggregated.charges,
          metrics,
          errorCode: null,
        };
      }
      if (charges.kind === "no_billing" || metrics.length > 0) {
        return { state: "no_billing", currency: null, charges: [], metrics, errorCode: null };
      }
      return { state: "no_data", currency: null, charges: [], metrics: [], errorCode: null };
    },
  };
}
