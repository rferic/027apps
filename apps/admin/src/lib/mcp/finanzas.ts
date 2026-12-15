import { z, type ZodType } from "zod";
import type { McpTool, McpToolContext, McpToolRegistry } from "@027apps/core/mcp/types.js";
import {
  movementListQuerySchema,
  type MovementListQueryInput,
} from "@027apps/finanzas/movements.js";
import {
  reportQuerySchema,
  type ReportQueryInput,
} from "@027apps/finanzas/report.js";
import {
  finanzasCall,
  listAccountsView,
  listMovementsView,
  reportView,
} from "@/lib/finanzas-operations";

/**
 * Finances' read-only MCP tools, keyed by the names `packages/finanzas/manifest.json`
 * declares. The registry never repeats names, kinds, descriptions or scopes:
 * the manifest remains the single source of truth, and every tool calls the
 * module's use case with active-membership filtering.
 *
 * All three tools are `read`, require `finanzas:read` and never return IBAN,
 * connector keys or extraction data. There is no write tool in v1.
 */

function tool<T>(
  schema: ZodType<T>,
  run: (input: T, context: McpToolContext) => Promise<unknown>,
): McpTool {
  return {
    schema,
    run: async (args, context) => run(args as T, context),
  };
}

const noArgs = z.object({}).strict().default({});

export const finanzasToolRegistry: McpToolRegistry = {
  finances_list_accounts: tool(noArgs, async (_input, { caller }) =>
    listAccountsView(await finanzasCall(caller)),
  ),
  finances_list_movements: tool(movementListQuerySchema, async (query, { caller }) =>
    listMovementsView(await finanzasCall(caller), query as MovementListQueryInput),
  ),
  finances_report: tool(reportQuerySchema, async (query, { caller }) =>
    reportView(await finanzasCall(caller), query as ReportQueryInput),
  ),
};
