/**
 * AI spend ledger: the reservation that keeps a connector under its monthly cap.
 *
 * The rule the spec fixes (§8.5) is a real upper bound, not an average: before a
 * call, `reserveAiUsage` claims `max_input_tokens × input_price +
 * max_output_tokens × output_price` against the connector's monthly cap. The
 * claim is an atomic ledger row: when it does not fit, a `cap_blocked` row
 * records the attempt with `cost_micros = 0` and the caller gets
 * `ai_cap_exceeded`; when it fits, a reservation row is written with the
 * estimated cost as its provisional `cost_micros`, so a concurrent caller sees
 * it before the provider answers. After the call the same row is settled with
 * the real tokens, cost and outcome.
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

export interface AiUsageReserveInput {
  id: string;
  connectorId: string;
  model: string;
  moduleKey: string;
  operation: string;
  estimatedMicros: number;
  capMicros: number | null;
  monthStart: Date;
  createdAt: string;
}

export interface AiUsageReserveResult {
  /** False when the reservation did not fit; a cap_blocked row was recorded. */
  reserved: boolean;
  spentMicros: number;
  remainingMicros: number | null;
}

export interface AiUsageSettleInput {
  id: string;
  inputTokens: number;
  outputTokens: number;
  estimatedMicros: number;
  costMicros: number;
  outcome: AiUsageOutcome;
}

export interface AiUsageStore {
  /** Sum of `cost_micros` for one connector from `since` onward. */
  monthSpendMicros(connectorId: string, since: Date): Promise<number>;
  insert(input: AiUsageInsert & { id: string; createdAt: string }): Promise<AiUsageRecord>;
  /**
   * Atomically checks the monthly cap and writes either a pending reservation
   * row (cost_micros provisionally set to the estimate) or a cap_blocked row.
   */
  reserve(input: AiUsageReserveInput): Promise<AiUsageReserveResult>;
  /** Replaces a pending reservation row with the real call outcome and cost. */
  settle(input: AiUsageSettleInput): Promise<AiUsageRecord>;
}

export const AI_USAGE_RETENTION_MONTHS = 13;

export interface AiUsageReservation {
  connectorId: string;
  /** Upper bound of what the call may cost. */
  estimatedMicros: number;
  spentMicros: number;
  /** `null` when the connector has no cap. */
  remainingMicros: number | null;
  /** Row id to settle after the provider call. */
  reservationId: string;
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
 * Checks the cap and reserves the maximum cost atomically. A refusal writes
 * the `cap_blocked` row and throws `ai_cap_exceeded` before any provider is
 * called; a grant writes a pending reservation row that concurrent callers see.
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
  const reservationId = crypto.randomUUID();
  const result = await deps.usage.reserve({
    id: reservationId,
    connectorId: connector.id,
    model: input.model ?? "",
    moduleKey: input.moduleKey,
    operation: input.operation,
    estimatedMicros,
    capMicros: connector.monthlyCapMicros,
    monthStart,
    createdAt: now.toISOString(),
  });

  if (!result.reserved) {
    throw new DomainError("conflict", "The monthly AI cap does not cover this call", {
      reason: "ai_cap_exceeded",
      estimated_micros: estimatedMicros,
      monthly_cap_micros: connector.monthlyCapMicros,
      spent_micros: result.spentMicros,
    });
  }

  return {
    connectorId: connector.id,
    estimatedMicros,
    spentMicros: result.spentMicros,
    remainingMicros: result.remainingMicros,
    reservationId,
  };
}

/** Writes the real cost after the call, reconciling the pending reservation. */
export async function consumeAiUsage(
  deps: AiUsageDeps,
  input: AiUsageInsert & {
    connectorId: string;
    moduleKey: string;
    operation: string;
    reservationId?: string;
  },
): Promise<AiUsageRecord> {
  if (input.reservationId) {
    return deps.usage.settle({
      id: input.reservationId,
      inputTokens: input.inputTokens ?? 0,
      outputTokens: input.outputTokens ?? 0,
      estimatedMicros: input.estimatedMicros ?? 0,
      costMicros: input.costMicros ?? 0,
      outcome: input.outcome,
    });
  }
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

const PRUNE_SQL = `
  DELETE FROM public.ai_usage
   WHERE created_at < now() - make_interval(months => $1)
`;

export type UsageTransactionRunner = <T>(
  fn: (db: QueryClient) => Promise<T>,
) => Promise<T>;

/** Postgres adapter: one transactional reservation, then a settle by row id. */
export function createPostgresAiUsageStore(
  client: QueryClient,
  options: { withTransaction?: UsageTransactionRunner } = {},
): AiUsageStore {
  const reserveWith = async (
    db: QueryClient,
    input: AiUsageReserveInput,
  ): Promise<AiUsageReserveResult> => {
    if (options.withTransaction) {
      await db.query("SELECT pg_advisory_xact_lock(hashtext($1))", [
        `ai_usage:${input.connectorId}`,
      ]);
    }
    const { rows } = await db.query(
      `SELECT coalesce(sum(cost_micros), 0) AS spent
         FROM public.ai_usage
        WHERE connector_id = $1::uuid AND created_at >= $2`,
      [input.connectorId, input.monthStart.toISOString()],
    );
    const spentMicros = Number(rows[0]?.spent ?? 0);
    const remainingMicros =
      input.capMicros === null ? null : input.capMicros - spentMicros;
    if (input.capMicros !== null && spentMicros + input.estimatedMicros > input.capMicros) {
      await db.query(
        `INSERT INTO public.ai_usage
           (id, connector_id, model, module_key, operation, input_tokens, output_tokens,
            estimated_micros, cost_micros, outcome, created_at)
         VALUES ($1::uuid, $2::uuid, $3, $4, $5, 0, 0, $6, 0, 'cap_blocked', $7)`,
        [
          crypto.randomUUID(),
          input.connectorId,
          input.model,
          input.moduleKey,
          input.operation,
          input.estimatedMicros,
          input.createdAt,
        ],
      );
      await db.query(PRUNE_SQL, [AI_USAGE_RETENTION_MONTHS]);
      return { reserved: false, spentMicros, remainingMicros };
    }
    await db.query(
      `INSERT INTO public.ai_usage
         (id, connector_id, model, module_key, operation, input_tokens, output_tokens,
          estimated_micros, cost_micros, outcome, created_at)
       VALUES ($1::uuid, $2::uuid, $3, $4, $5, 0, 0, $6, $6, 'error', $7)`,
      [
        input.id,
        input.connectorId,
        input.model,
        input.moduleKey,
        input.operation,
        input.estimatedMicros,
        input.createdAt,
      ],
    );
    await db.query(PRUNE_SQL, [AI_USAGE_RETENTION_MONTHS]);
    return { reserved: true, spentMicros, remainingMicros };
  };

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
      await client.query(PRUNE_SQL, [AI_USAGE_RETENTION_MONTHS]);
      return usageFromRow(rows[0]!);
    },

    async reserve(input) {
      if (options.withTransaction) {
        return options.withTransaction((db) => reserveWith(db, input));
      }
      return reserveWith(client, input);
    },

    async settle(input) {
      const { rows } = await client.query(
        `UPDATE public.ai_usage
            SET input_tokens = $2,
                output_tokens = $3,
                estimated_micros = $4,
                cost_micros = $5,
                outcome = $6
          WHERE id = $1::uuid
          RETURNING *`,
        [
          input.id,
          input.inputTokens,
          input.outputTokens,
          input.estimatedMicros,
          input.costMicros,
          input.outcome,
        ],
      );
      if (!rows[0]) throw new Error("ai_usage reservation not found");
      return usageFromRow(rows[0]);
    },
  };
}

export interface InMemoryAiUsageStore extends AiUsageStore {
  /** Test read side: the ledger rows, never exposed by the port. */
  rows(): AiUsageRecord[];
  /** Seeds a row without the 13-month prune, for month-boundary tests. */
  seed(record: Omit<AiUsageRecord, "id" | "createdAt"> & { createdAt: Date | string }): void;
}

/** In-memory implementation for tests; reservation is synchronous once called. */
export function createInMemoryAiUsageStore(): InMemoryAiUsageStore {
  const rows: AiUsageRecord[] = [];

  function prune(createdAt: string): void {
    const cutoff = new Date(createdAt);
    cutoff.setUTCMonth(cutoff.getUTCMonth() - AI_USAGE_RETENTION_MONTHS);
    for (let index = rows.length - 1; index >= 0; index -= 1) {
      if (new Date(rows[index]!.createdAt).getTime() < cutoff.getTime()) rows.splice(index, 1);
    }
  }

  function insertRecord(input: AiUsageInsert & { id: string; createdAt: string }): AiUsageRecord {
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
    prune(input.createdAt);
    return record;
  }

  return {
    async monthSpendMicros(connectorId, since) {
      return rows
        .filter(
          (row) => row.connectorId === connectorId && new Date(row.createdAt).getTime() >= since.getTime(),
        )
        .reduce((total, row) => total + row.costMicros, 0);
    },

    async insert(input) {
      return insertRecord(input);
    },

    async reserve(input) {
      const spentMicros = rows
        .filter(
          (row) =>
            row.connectorId === input.connectorId &&
            new Date(row.createdAt).getTime() >= input.monthStart.getTime(),
        )
        .reduce((total, row) => total + row.costMicros, 0);
      const remainingMicros =
        input.capMicros === null ? null : input.capMicros - spentMicros;
      if (input.capMicros !== null && spentMicros + input.estimatedMicros > input.capMicros) {
        insertRecord({
          id: crypto.randomUUID(),
          connectorId: input.connectorId,
          model: input.model,
          moduleKey: input.moduleKey,
          operation: input.operation,
          inputTokens: 0,
          outputTokens: 0,
          estimatedMicros: input.estimatedMicros,
          costMicros: 0,
          outcome: "cap_blocked",
          createdAt: input.createdAt,
        });
        return { reserved: false, spentMicros, remainingMicros };
      }
      insertRecord({
        id: input.id,
        connectorId: input.connectorId,
        model: input.model,
        moduleKey: input.moduleKey,
        operation: input.operation,
        inputTokens: 0,
        outputTokens: 0,
        estimatedMicros: input.estimatedMicros,
        // Provisional cost so concurrent callers see the reservation; settled
        // to the real cost/outcome when the provider answers.
        costMicros: input.estimatedMicros,
        outcome: "error",
        createdAt: input.createdAt,
      });
      return { reserved: true, spentMicros, remainingMicros };
    },

    async settle(input) {
      const index = rows.findIndex((row) => row.id === input.id);
      if (index < 0) throw new Error("ai_usage reservation not found");
      const current = rows[index]!;
      const updated: AiUsageRecord = {
        ...current,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        estimatedMicros: input.estimatedMicros,
        costMicros: input.costMicros,
        outcome: input.outcome,
      };
      rows[index] = updated;
      return { ...updated };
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
