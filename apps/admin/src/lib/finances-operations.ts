import type { Caller } from "@027apps/core/api/types.js";
import { listAccounts, type SharedAccountSummary } from "@027apps/finances/accounts.js";
import {
  listMovementPage,
  type MovementListQueryInput,
  type MovementPage,
} from "@027apps/finances/movements.js";
import {
  buildFinancesReport,
  type FinancesReport,
  type ReportQueryInput,
} from "@027apps/finances/report.js";
import type { FinancesDeps } from "@027apps/finances/service.js";
import { financesDeps } from "@/lib/finances";

/**
 * Finances' read use cases shared by MCP (task 14) and any future REST route.
 * Each entry runs the package use case with the same deps the API routes use;
 * the registry only adds the MCP transport and keeps the manifest as the
 * source of truth for tool names, kinds and scopes.
 */

export interface FinancesCall {
  readonly finances: FinancesDeps;
  readonly userId: string;
}

/** Resolves the module deps and the caller's user id; a service key is refused. */
export async function financesCall(caller: Caller): Promise<FinancesCall> {
  const { finances, callerId } = await financesDeps();
  return { finances, userId: callerId(caller) };
}

export async function listAccountsView(
  call: FinancesCall,
): Promise<{ accounts: SharedAccountSummary[] }> {
  return { accounts: await listAccounts(call.finances, call.userId) };
}

export async function listMovementsView(
  call: FinancesCall,
  query: MovementListQueryInput,
): Promise<MovementPage> {
  return listMovementPage(call.finances, call.userId, query);
}

export async function reportView(
  call: FinancesCall,
  query: ReportQueryInput,
): Promise<FinancesReport> {
  return buildFinancesReport(call.finances, call.userId, query);
}
