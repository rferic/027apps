/**
 * Read-only AI usage report for the panel's Platform → AI usage view.
 *
 * `ai_usage` and `ai_connectors` are closed to clients by RLS; this module is
 * the Core read side the admin route uses. It returns metadata only: module,
 * connector (name and provider), operation, tokens, reserved and real cost,
 * outcome and timestamp. It never selects the encrypted key or its last four
 * characters.
 */

import type { QueryClient } from "../api/rate-limit-storage";
import type { AiConnectorStore, AiProvider } from "./connectors";
import { monthStartOf } from "./connectors";
import type { AiUsageOutcome, AiUsageRecord, InMemoryAiUsageStore } from "./usage";

/** Default and hard cap for one report page. */
export const AI_USAGE_REPORT_DEFAULT_LIMIT = 100;
export const AI_USAGE_REPORT_MAX_LIMIT = 200;

export interface AiUsageReportFilters {
  from?: Date;
  to?: Date;
  moduleKey?: string;
  connectorId?: string;
  outcome?: AiUsageOutcome;
  limit?: number;
  offset?: number;
}

export interface AiUsageReportRow {
  id: string;
  connectorId: string;
  model: string;
  connectorName: string;
  connectorProvider: string;
  billingCurrency: string;
  moduleKey: string;
  operation: string;
  inputTokens: number;
  outputTokens: number;
  estimatedMicros: number;
  costMicros: number;
  outcome: AiUsageOutcome;
  createdAt: string;
}

export interface AiUsageConnectorTotal {
  connectorId: string;
  connectorName: string;
  connectorProvider: string;
  billingCurrency: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedMicros: number;
  costMicros: number;
}

export interface AiUsageModuleTotal {
  moduleKey: string;
  calls: number;
  inputTokens: number;
  outputTokens: number;
  estimatedMicros: number;
  costMicros: number;
}

export interface AiUsageConnectorRef {
  id: string;
  name: string;
  provider: string;
}

export interface AiUsageReport {
  rows: AiUsageReportRow[];
  total: number;
  modules: string[];
  connectors: AiUsageConnectorRef[];
  monthly: {
    since: string;
    byConnector: AiUsageConnectorTotal[];
    byModule: AiUsageModuleTotal[];
  };
}

export interface AiUsageReportReader {
  list(filters: AiUsageReportFilters): Promise<{ rows: AiUsageReportRow[]; total: number }>;
  distinctFilters(): Promise<{ modules: string[]; connectors: AiUsageConnectorRef[] }>;
  monthlyTotals(since: Date): Promise<{
    byConnector: AiUsageConnectorTotal[];
    byModule: AiUsageModuleTotal[];
  }>;
}

/** Clamps the page size the way every paginated list does. */
export function clampUsageLimit(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return AI_USAGE_REPORT_DEFAULT_LIMIT;
  return Math.min(AI_USAGE_REPORT_MAX_LIMIT, Math.max(1, Math.trunc(value)));
}

export function clampUsageOffset(value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

/** Builds the report: one page of rows, the distinct filters and the month's totals. */
export async function readAiUsageReport(
  reader: AiUsageReportReader,
  filters: AiUsageReportFilters = {},
  now: Date = new Date(),
): Promise<AiUsageReport> {
  const limit = clampUsageLimit(filters.limit);
  const offset = clampUsageOffset(filters.offset);
  const monthStart = monthStartOf(() => now);
  const page = await reader.list({ ...filters, limit, offset });
  const distinct = await reader.distinctFilters();
  const monthly = await reader.monthlyTotals(monthStart);
  return {
    rows: page.rows,
    total: page.total,
    modules: distinct.modules,
    connectors: distinct.connectors,
    monthly: {
      since: monthStart.toISOString(),
      byConnector: monthly.byConnector,
      byModule: monthly.byModule,
    },
  };
}

interface UsageRow {
  [key: string]: unknown;
}

function numberFrom(value: unknown): number {
  return Number(value ?? 0);
}

function rowFromPostgres(row: UsageRow): AiUsageReportRow {
  return {
    id: String(row.id),
    connectorId: String(row.connector_id),
    model: String(row.model ?? ""),
    connectorName: String(row.connector_name),
    connectorProvider: String(row.connector_provider),
    billingCurrency: String(row.billing_currency).trim(),
    moduleKey: String(row.module_key),
    operation: String(row.operation),
    inputTokens: numberFrom(row.input_tokens),
    outputTokens: numberFrom(row.output_tokens),
    estimatedMicros: numberFrom(row.estimated_micros),
    costMicros: numberFrom(row.cost_micros),
    outcome: String(row.outcome) as AiUsageOutcome,
    createdAt: new Date(row.created_at as string).toISOString(),
  };
}

function connectorTotalFromPostgres(row: UsageRow): AiUsageConnectorTotal {
  return {
    connectorId: String(row.connector_id),
    connectorName: String(row.connector_name),
    connectorProvider: String(row.connector_provider),
    billingCurrency: String(row.billing_currency).trim(),
    calls: numberFrom(row.calls),
    inputTokens: numberFrom(row.input_tokens),
    outputTokens: numberFrom(row.output_tokens),
    estimatedMicros: numberFrom(row.estimated_micros),
    costMicros: numberFrom(row.cost_micros),
  };
}

function moduleTotalFromPostgres(row: UsageRow): AiUsageModuleTotal {
  return {
    moduleKey: String(row.module_key),
    calls: numberFrom(row.calls),
    inputTokens: numberFrom(row.input_tokens),
    outputTokens: numberFrom(row.output_tokens),
    estimatedMicros: numberFrom(row.estimated_micros),
    costMicros: numberFrom(row.cost_micros),
  };
}

interface WhereClause {
  sql: string;
  params: unknown[];
}

function usageWhere(filters: AiUsageReportFilters): WhereClause {
  const clauses: string[] = [];
  const params: unknown[] = [];
  function add(clause: string, value: unknown) {
    params.push(value);
    clauses.push(clause.replace("?", `$${params.length}`));
  }
  if (filters.from) add("u.created_at >= ?", filters.from.toISOString());
  if (filters.to) add("u.created_at <= ?", filters.to.toISOString());
  if (filters.moduleKey) add("u.module_key = ?", filters.moduleKey);
  if (filters.connectorId) add("u.connector_id = ?::uuid", filters.connectorId);
  if (filters.outcome) add("u.outcome = ?", filters.outcome);
  return {
    sql: clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "",
    params,
  };
}

/** Postgres adapter for the usage ledger view; reads metadata only. */
export function createPostgresAiUsageReportReader(client: QueryClient): AiUsageReportReader {
  const fromJoin = `
    FROM public.ai_usage u
    JOIN public.ai_connectors c ON c.id = u.connector_id
  `;

  return {
    async list(filters) {
      const where = usageWhere(filters);
      const limit = clampUsageLimit(filters.limit);
      const offset = clampUsageOffset(filters.offset);

      const count = await client.query(
        `SELECT count(*)::int AS total ${fromJoin} ${where.sql}`,
        where.params,
      );
      const listParams = [...where.params, limit, offset];
      const { rows } = await client.query(
        `SELECT u.id, u.connector_id, u.model, c.name AS connector_name, c.provider AS connector_provider,
                c.billing_currency, u.module_key, u.operation, u.input_tokens, u.output_tokens,
                u.estimated_micros, u.cost_micros, u.outcome, u.created_at
           ${fromJoin}
           ${where.sql}
          ORDER BY u.created_at DESC, u.id DESC
          LIMIT $${listParams.length - 1} OFFSET $${listParams.length}`,
        listParams,
      );
      return {
        rows: rows.map(rowFromPostgres),
        total: numberFrom(count.rows[0]?.total),
      };
    },

    async distinctFilters() {
      const modules = await client.query(
        `SELECT DISTINCT module_key FROM public.ai_usage ORDER BY module_key`,
      );
      const connectors = await client.query(
        `SELECT id, name, provider
           FROM public.ai_connectors
          ORDER BY archived_at NULLS FIRST, name`,
      );
      return {
        modules: modules.rows.map((row) => String(row.module_key)),
        connectors: connectors.rows.map((row) => ({
          id: String(row.id),
          name: String(row.name),
          provider: String(row.provider),
        })),
      };
    },

    async monthlyTotals(since) {
      const byConnector = await client.query(
        `SELECT u.connector_id, c.name AS connector_name, c.provider AS connector_provider,
                c.billing_currency, count(*)::int AS calls,
                coalesce(sum(u.input_tokens), 0) AS input_tokens,
                coalesce(sum(u.output_tokens), 0) AS output_tokens,
                coalesce(sum(u.estimated_micros), 0) AS estimated_micros,
                coalesce(sum(u.cost_micros), 0) AS cost_micros
           FROM public.ai_usage u
           JOIN public.ai_connectors c ON c.id = u.connector_id
          WHERE u.created_at >= $1
          GROUP BY u.connector_id, c.name, c.provider, c.billing_currency
          ORDER BY cost_micros DESC, c.name`,
        [since.toISOString()],
      );
      const byModule = await client.query(
        `SELECT module_key, count(*)::int AS calls,
                coalesce(sum(input_tokens), 0) AS input_tokens,
                coalesce(sum(output_tokens), 0) AS output_tokens,
                coalesce(sum(estimated_micros), 0) AS estimated_micros,
                coalesce(sum(cost_micros), 0) AS cost_micros
           FROM public.ai_usage
          WHERE created_at >= $1
          GROUP BY module_key
          ORDER BY cost_micros DESC, module_key`,
        [since.toISOString()],
      );
      return {
        byConnector: byConnector.rows.map(connectorTotalFromPostgres),
        byModule: byModule.rows.map(moduleTotalFromPostgres),
      };
    },
  };
}

/** In-memory reader for Core tests: same semantics, no database. */
export function createInMemoryAiUsageReportReader(
  usage: Pick<InMemoryAiUsageStore, "rows">,
  connectors: Pick<AiConnectorStore, "list">,
): AiUsageReportReader {
  type ConnectorInfo = {
    id: string;
    name: string;
    provider: AiProvider;
    billingCurrency: string;
  };

  async function connectorMap(): Promise<Map<string, ConnectorInfo>> {
    const records = await connectors.list();
    return new Map(
      records.map((record) => [
        record.id,
        {
          id: record.id,
          name: record.name,
          provider: record.provider,
          billingCurrency: record.billingCurrency,
        },
      ]),
    );
  }

  function rowFromRecord(
    record: AiUsageRecord,
    connector: ConnectorInfo | undefined,
  ): AiUsageReportRow {
    return {
      id: record.id,
      connectorId: record.connectorId,
      model: record.model ?? "",
      connectorName: connector?.name ?? "Unknown connector",
      connectorProvider: connector?.provider ?? "unknown",
      billingCurrency: connector?.billingCurrency ?? "EUR",
      moduleKey: record.moduleKey,
      operation: record.operation,
      inputTokens: record.inputTokens,
      outputTokens: record.outputTokens,
      estimatedMicros: record.estimatedMicros,
      costMicros: record.costMicros,
      outcome: record.outcome,
      createdAt: record.createdAt,
    };
  }

  return {
    async list(filters) {
      const map = await connectorMap();
      const matched = usage
        .rows()
        .filter((record) => {
          const time = new Date(record.createdAt).getTime();
          if (filters.from && time < filters.from.getTime()) return false;
          if (filters.to && time > filters.to.getTime()) return false;
          if (filters.moduleKey && record.moduleKey !== filters.moduleKey) return false;
          if (filters.connectorId && record.connectorId !== filters.connectorId) return false;
          if (filters.outcome && record.outcome !== filters.outcome) return false;
          return true;
        })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
      const limit = clampUsageLimit(filters.limit);
      const offset = clampUsageOffset(filters.offset);
      return {
        rows: matched
          .slice(offset, offset + limit)
          .map((record) => rowFromRecord(record, map.get(record.connectorId))),
        total: matched.length,
      };
    },

    async distinctFilters() {
      const records = await connectors.list();
      return {
        modules: [...new Set(usage.rows().map((row) => row.moduleKey))].sort((a, b) =>
          a.localeCompare(b),
        ),
        connectors: records
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name))
          .map((record) => ({ id: record.id, name: record.name, provider: record.provider })),
      };
    },

    async monthlyTotals(since) {
      const map = await connectorMap();
      const rows = usage
        .rows()
        .filter((record) => new Date(record.createdAt).getTime() >= since.getTime());
      const connectorTotals = new Map<string, AiUsageConnectorTotal>();
      const moduleTotals = new Map<string, AiUsageModuleTotal>();

      for (const row of rows) {
        const connector = map.get(row.connectorId);
        const currentConnector = connectorTotals.get(row.connectorId) ?? {
          connectorId: row.connectorId,
          connectorName: connector?.name ?? "Unknown connector",
          connectorProvider: connector?.provider ?? "unknown",
          billingCurrency: connector?.billingCurrency ?? "EUR",
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          estimatedMicros: 0,
          costMicros: 0,
        };
        currentConnector.calls += 1;
        currentConnector.inputTokens += row.inputTokens;
        currentConnector.outputTokens += row.outputTokens;
        currentConnector.estimatedMicros += row.estimatedMicros;
        currentConnector.costMicros += row.costMicros;
        connectorTotals.set(row.connectorId, currentConnector);

        const currentModule = moduleTotals.get(row.moduleKey) ?? {
          moduleKey: row.moduleKey,
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          estimatedMicros: 0,
          costMicros: 0,
        };
        currentModule.calls += 1;
        currentModule.inputTokens += row.inputTokens;
        currentModule.outputTokens += row.outputTokens;
        currentModule.estimatedMicros += row.estimatedMicros;
        currentModule.costMicros += row.costMicros;
        moduleTotals.set(row.moduleKey, currentModule);
      }

      return {
        byConnector: [...connectorTotals.values()].sort(
          (a, b) => b.costMicros - a.costMicros || a.connectorName.localeCompare(b.connectorName),
        ),
        byModule: [...moduleTotals.values()].sort(
          (a, b) => b.costMicros - a.costMicros || a.moduleKey.localeCompare(b.moduleKey),
        ),
      };
    },
  };
}
