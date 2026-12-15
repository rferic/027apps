import type { Caller } from "@027apps/core/api/types.js";
import { listAccounts, type SharedAccountSummary } from "@027apps/finanzas/accounts.js";
import {
  listMovementPage,
  type MovementListQueryInput,
  type MovementPage,
} from "@027apps/finanzas/movements.js";
import {
  buildFinancesReport,
  type FinancesReport,
  type ReportQueryInput,
} from "@027apps/finanzas/report.js";
import type { FinanzasDeps } from "@027apps/finanzas/service.js";
import { finanzasDeps } from "@/lib/finanzas";

/**
 * Finances' read use cases shared by MCP (task 14) and any future REST route.
 * Each entry runs the package use case with the same deps the API routes use;
 * the registry only adds the MCP transport and keeps the manifest as the
 * source of truth for tool names, kinds and scopes.
 */

export interface FinanzasCall {
  readonly finanzas: FinanzasDeps;
  readonly userId: string;
}

/** Resolves the module deps and the caller's user id; a service key is refused. */
export async function finanzasCall(caller: Caller): Promise<FinanzasCall> {
  const { finanzas, callerId } = await finanzasDeps();
  return { finanzas, userId: callerId(caller) };
}

export async function listAccountsView(
  call: FinanzasCall,
): Promise<{ accounts: SharedAccountSummary[] }> {
  return { accounts: await listAccounts(call.finanzas, call.userId) };
}

export async function listMovementsView(
  call: FinanzasCall,
  query: MovementListQueryInput,
): Promise<MovementPage> {
  return listMovementPage(call.finanzas, call.userId, query);
}

export async function reportView(
  call: FinanzasCall,
  query: ReportQueryInput,
): Promise<FinancesReport> {
  return buildFinancesReport(call.finanzas, call.userId, query);
}
