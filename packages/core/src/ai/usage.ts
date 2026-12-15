/**
 * AI spend ledger: the reservation that keeps a connector under its monthly cap.
 *
 * The rule the spec fixes (§8.5) is a real upper bound, not an average: before a
 * call, `reserveAiUsage` sums the current month's `cost_micros` and adds
 * `max_input_tokens × input_price + max_output_tokens × output_price`. When that
 * does not fit under the connector's cap there is no call: a `cap_blocked` row
 * records the attempt with `cost_micros = 0` and the caller gets
 * `ai_cap_exceeded`. After the call, `consumeAiUsage` writes the real cost.
 *
 * `ai_usage` carries no statement content: only connector, module, operation,
 * tokens, cost and outcome. Rows are retained 13 months and pruned lazily by the
 * next insert, the same no-scheduler pattern 0047/0050 use.
 */

import { DomainError } from "../errors";
import type { QueryClient } from "../api/rate-limit-storage";
import type { AiConnectorDeps } from "./connectors";

export const AI_USAGE_OUTCOMES = ["ok", "error", "quota", "rate_limited", "cap_blocked"] as const;
export type AiUsageOutcome = (typeof AI_USAGE_OUTCOMES)[number];

export interface AiUsageRecord {
  id: string;
  connectorId: string;
  model: string;
  moduleKey: string;
  operation: string;
  inputTokens: number;
  outputTokens: number;
  estimatedMicros: number;
  costMicros: number;
  outcome: AiUsageOutcome;
  createdAt: string;
}

export interface AiUsageInsert {
  connectorId: string;
  /** Model chosen per call by the module's AI selection. */
  model?: string;
  moduleKey: string;
  operation: string;
  inputTokens?: number;
  outputTokens?: number;
  estimatedMicros?: number;
  costMicros?: number;
  outcome: AiUsageOutcome;
}

export interface AiUsageStore {
  /** Sum of `cost_micros` for one connector from `since` onward. */
  monthSpendMicros(connectorId: string, since: Date): Promise<number>;
  insert(input: AiUsageInsert & { id: string; createdAt: string }): Promise<AiUsageRecord>;
}

export const AI_USAGE_RETENTION_MONTHS = 13;

export interface AiUsageReservation {
  connectorId: string;
  /** Upper bound of what the call may cost. */
  estimatedMicros: number;
  spentMicros: number;
  /** `null` when the connector has no cap. */
  remainingMicros: number | null;
}

export interface AiUsageDeps {
  connectors: Pick<AiConnectorDeps, "store">;
  usage: AiUsageStore;
  now?: () => Date;
  /** Start of the accounting month; defaults to the UTC calendar month. */
  monthStart?: (now: Date) => Date;
}

function currentMonthStart(now: Date): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

/**
 * The cost of a call with the connector's prices, in micros of its billing
 * currency. Each term rounds up, so it is an upper bound for its token counts.
 */
export function aiUsageCallCostMicros(
  connector: {
    inputPriceMicrosPerMtok: number;
    outputPriceMicrosPerMtok: number;
  },
  tokens: { inputTokens: number; outputTokens: number },
): number {
  return (
    Math.ceil((tokens.inputTokens * connector.inputPriceMicrosPerMtok) / 1_000_000) +
    Math.ceil((tokens.outputTokens * connector.outputPriceMicrosPerMtok) / 1_000_000)
  );
}

/**
 * The maximum a call may cost, in micros of the connector's billing currency.
 * Each term rounds up, so the reservation can never understate the cost.
 */
export function aiUsageMaxCallCostMicros(connector: {
  inputPriceMicrosPerMtok: number;
  outputPriceMicrosPerMtok: number;
  maxInputTokens: number;
  maxOutputTokens: number;
}): number {
  return aiUsageCallCostMicros(connector, {
    inputTokens: connector.maxInputTokens,
    outputTokens: connector.maxOutputTokens,
  });
}

function nowOf(deps: AiUsageDeps): Date {
  return (deps.now ?? (() => new Date()))();
}

function monthStartOf(deps: AiUsageDeps, now: Date): Date {
  return deps.monthStart ? deps.monthStart(now) : currentMonthStart(now);
}

/**
 * Checks the cap with the maximum cost of the call. A refusal writes the
 * `cap_blocked` row and throws `ai_cap_exceeded` before any provider is called.
 */
export async function reserveAiUsage(
  deps: AiUsageDeps,
  input: {
    connectorId: string;
    model?: string;
    moduleKey: string;
    operation: string;
    inputPriceMicrosPerMtok: number;
    outputPriceMicrosPerMtok: number;
    maxInputTokens: number;
    maxOutputTokens: number;
  },
): Promise<AiUsageReservation> {
  const connector = await deps.connectors.store.get(input.connectorId);
  if (!connector) throw new DomainError("not_found");

  const estimatedMicros = aiUsageMaxCallCostMicros(input);
  const now = nowOf(deps);
  const monthStart = monthStartOf(deps, now);
  const spentMicros = await deps.usage.monthSpendMicros(connector.id, monthStart);
  const cap = connector.monthlyCapMicros;

  if (cap !== null && spentMicros + estimatedMicros > cap) {
    await deps.usage.insert({
      id: crypto.randomUUID(),
      connectorId: connector.id,
      model: input.model ?? "",
      moduleKey: input.moduleKey,
      operation: input.operation,
      inputTokens: 0,
      outputTokens: 0,
      estimatedMicros,
      costMicros: 0,
      outcome: "cap_blocked",
      createdAt: now.toISOString(),
    });
    throw new DomainError("conflict", "The monthly AI cap does not cover this call", {
      reason: "ai_cap_exceeded",
      estimated_micros: estimatedMicros,
      monthly_cap_micros: cap,
      spent_micros: spentMicros,
    });
  }

  return {
    connectorId: connector.id,
    estimatedMicros,
    spentMicros,
    remainingMicros: cap === null ? null : cap - spentMicros,
  };
}

/** Writes the real cost after the call; the cap was already checked. */
export async function consumeAiUsage(
  deps: AiUsageDeps,
  input: AiUsageInsert & { connectorId: string; moduleKey: string; operation: string },
): Promise<AiUsageRecord> {
  return deps.usage.insert({
    ...input,
    id: crypto.randomUUID(),
    inputTokens: input.inputTokens ?? 0,
    outputTokens: input.outputTokens ?? 0,
    estimatedMicros: input.estimatedMicros ?? 0,
    costMicros: input.costMicros ?? 0,
    createdAt: nowOf(deps).toISOString(),
  });
}

interface UsageRow {
  [key: string]: unknown;
}

function usageFromRow(row: UsageRow): AiUsageRecord {
  return {
    id: String(row.id),
    connectorId: String(row.connector_id),
    model: String(row.model ?? ""),
    moduleKey: String(row.module_key),
    operation: String(row.operation),
    inputTokens: Number(row.input_tokens),
    outputTokens: Number(row.output_tokens),
    estimatedMicros: Number(row.estimated_micros),
    costMicros: Number(row.cost_micros),
    outcome: String(row.outcome) as AiUsageOutcome,
    createdAt: new Date(row.created_at as string).toISOString(),
  };
}

/** Postgres adapter: one insert that also prunes the 13-month window. */
export function createPostgresAiUsageStore(client: QueryClient): AiUsageStore {
  return {
    async monthSpendMicros(connectorId, since) {
      const { rows } = await client.query(
        `SELECT coalesce(sum(cost_micros), 0) AS spent
           FROM public.ai_usage
          WHERE connector_id = $1::uuid AND created_at >= $2`,
        [connectorId, since.toISOString()],
      );
      return Number(rows[0]?.spent ?? 0);
    },

    async insert(input) {
      const { rows } = await client.query(
        `INSERT INTO public.ai_usage
           (id, connector_id, model, module_key, operation, input_tokens, output_tokens,
            estimated_micros, cost_micros, outcome, created_at)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, $9, $10, $11)
         RETURNING *`,
        [
          input.id,
          input.connectorId,
          input.model ?? "",
          input.moduleKey,
          input.operation,
          input.inputTokens ?? 0,
          input.outputTokens ?? 0,
          input.estimatedMicros ?? 0,
          input.costMicros ?? 0,
          input.outcome,
          input.createdAt,
        ],
      );
      await client.query(
        `DELETE FROM public.ai_usage
          WHERE created_at < now() - make_interval(months => $1)`,
        [AI_USAGE_RETENTION_MONTHS],
      );
      return usageFromRow(rows[0]!);
    },
  };
}

export interface InMemoryAiUsageStore extends AiUsageStore {
  /** Test read side: the ledger rows, never exposed by the port. */
  rows(): AiUsageRecord[];
  /** Seeds a row without the 13-month prune, for month-boundary tests. */
  seed(record: Omit<AiUsageRecord, "id" | "createdAt"> & { createdAt: Date | string }): void;
}

/** In-memory implementation for tests; retention is a database concern. */
export function createInMemoryAiUsageStore(): InMemoryAiUsageStore {
  const rows: AiUsageRecord[] = [];

  return {
    async monthSpendMicros(connectorId, since) {
      return rows
        .filter(
          (row) => row.connectorId === connectorId && new Date(row.createdAt).getTime() >= since.getTime(),
        )
        .reduce((total, row) => total + row.costMicros, 0);
    },

    async insert(input) {
      const record: AiUsageRecord = {
        id: input.id,
        connectorId: input.connectorId,
        model: input.model ?? "",
        moduleKey: input.moduleKey,
        operation: input.operation,
        inputTokens: input.inputTokens ?? 0,
        outputTokens: input.outputTokens ?? 0,
        estimatedMicros: input.estimatedMicros ?? 0,
        costMicros: input.costMicros ?? 0,
        outcome: input.outcome,
        createdAt: input.createdAt,
      };
      rows.push(record);
      const cutoff = new Date(input.createdAt);
      cutoff.setUTCMonth(cutoff.getUTCMonth() - AI_USAGE_RETENTION_MONTHS);
      for (let index = rows.length - 1; index >= 0; index -= 1) {
        if (new Date(rows[index]!.createdAt).getTime() < cutoff.getTime()) rows.splice(index, 1);
      }
      return record;
    },

    rows() {
      return rows.map((row) => ({ ...row }));
    },

    seed(record) {
      rows.push({
        ...record,
        model: record.model ?? "",
        id: crypto.randomUUID(),
        createdAt: new Date(record.createdAt).toISOString(),
      });
    },
  };
}
