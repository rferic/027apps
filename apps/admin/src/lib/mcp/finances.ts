import { z, type ZodType } from "zod";
import type { McpTool, McpToolContext, McpToolRegistry } from "@027apps/core/mcp/types.js";
import {
  movementListQuerySchema,
  type MovementListQueryInput,
} from "@027apps/finances/movements.js";
import {
  reportQuerySchema,
  type ReportQueryInput,
} from "@027apps/finances/report.js";
import {
  financesCall,
  listAccountsView,
  listMovementsView,
  reportView,
} from "@/lib/finances-operations";

/**
 * Finances' read-only MCP tools, keyed by the names `packages/finances/manifest.json`
 * declares. The registry never repeats names, kinds, descriptions or scopes:
 * the manifest remains the single source of truth, and every tool calls the
 * module's use case with active-membership filtering.
 *
 * All three tools are `read`, require `finances:read` and never return IBAN,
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

export const financesToolRegistry: McpToolRegistry = {
  finances_list_accounts: tool(noArgs, async (_input, { caller }) =>
    listAccountsView(await financesCall(caller)),
  ),
  finances_list_movements: tool(movementListQuerySchema, async (query, { caller }) =>
    listMovementsView(await financesCall(caller), query as MovementListQueryInput),
  ),
  finances_report: tool(reportQuerySchema, async (query, { caller }) =>
    reportView(await financesCall(caller), query as ReportQueryInput),
  ),
};
