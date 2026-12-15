import { getInfra, runInTransaction } from "@/lib/api/door";
import type { FinanzasDeps, MemberRole, MemberView } from "@027apps/finanzas/service.js";
import {
  changeMemberRole,
  inviteMember,
  leaveAccount,
  listMembers,
  removeMember,
} from "@027apps/finanzas/service.js";
import {
  createAccount,
  createBankAccount,
  listAccountsDetailed,
  listCurrencyOptions,
  type AccountView,
  type CreateAccountInput,
  type CreateBankAccountInput,
  type CurrencyOptions,
  type FinanzasAccountView,
  type FinanzasBankAccountView,
} from "@027apps/finanzas/accounts.js";
import { listImports, type ImportView } from "@027apps/finanzas/imports.js";
import {
  listImportOptions,
  listMovements,
  type ImportOptions,
  type MovementListResult,
  type MovementQuery,
} from "@027apps/finanzas/movements.js";
import {
  getReport,
  type AccountReport,
  type AccountReportQuery,
} from "@027apps/finanzas/report.js";

/**
 * Server-side data for the app's Finanzas screens. It calls the module's use
 * cases directly with the same dependency provider the `/api/v1/finances`
 * routes use, so the browser never fetches the API for reads or member
 * writes and the server decides membership and role on every call.
 */

async function finanzasAppDeps(): Promise<FinanzasDeps> {
  const { settingsDeps } = await getInfra();
  return { db: settingsDeps.db, withTransaction: runInTransaction };
}

export interface FinanzasHomeData {
  accounts: FinanzasAccountView[];
  selectedAccountId: string | null;
  imports: ImportView[];
  members: MemberView[];
  currencies: CurrencyOptions;
}

/** Everything `/app/finanzas` paints: accounts, members, recent imports and currencies. */
export async function loadFinanzasHome(
  userId: string,
  requestedAccountId?: string | null,
): Promise<FinanzasHomeData> {
  const deps = await finanzasAppDeps();
  const [accounts, currencies] = await Promise.all([
    listAccountsDetailed(deps, userId),
    listCurrencyOptions(deps),
  ]);
  const selected =
    accounts.find((account) => account.id === requestedAccountId) ?? accounts[0] ?? null;
  if (!selected) {
    return { accounts, selectedAccountId: null, imports: [], members: [], currencies };
  }
  const [imports, members] = await Promise.all([
    listImports(deps, userId, { accountId: selected.id }),
    listMembers(deps, userId, selected.id),
  ]);
  return {
    accounts,
    selectedAccountId: selected.id,
    imports,
    members,
    currencies,
  };
}

export async function loadFinanzasCurrencies(): Promise<CurrencyOptions> {
  return listCurrencyOptions(await finanzasAppDeps());
}

export async function loadFinanzasAccounts(userId: string): Promise<FinanzasAccountView[]> {
  return listAccountsDetailed(await finanzasAppDeps(), userId);
}

export async function loadFinanzasImports(
  userId: string,
  accountId?: string | null,
): Promise<ImportView[]> {
  return listImports(await finanzasAppDeps(), userId, { accountId: accountId ?? null });
}

export async function loadFinanzasMembers(userId: string, accountId: string): Promise<MemberView[]> {
  return listMembers(await finanzasAppDeps(), userId, accountId);
}

export async function loadFinanzasImportOptions(userId: string): Promise<ImportOptions> {
  return listImportOptions(await finanzasAppDeps(), userId);
}

export async function loadFinanzasMovements(
  userId: string,
  query: MovementQuery,
): Promise<MovementListResult> {
  return listMovements(await finanzasAppDeps(), userId, query);
}

export async function loadFinanzasReport(
  userId: string,
  query: AccountReportQuery,
): Promise<AccountReport> {
  return getReport(await finanzasAppDeps(), userId, query);
}

/** Writes exposed to the PWA's server actions; each filters by membership again. */
export async function createFinanzasAccount(
  userId: string,
  input: CreateAccountInput,
): Promise<AccountView> {
  return createAccount(await finanzasAppDeps(), userId, input);
}

export async function createFinanzasBankAccount(
  userId: string,
  accountId: string,
  input: CreateBankAccountInput,
): Promise<FinanzasBankAccountView> {
  return createBankAccount(await finanzasAppDeps(), userId, accountId, input);
}

export async function inviteFinanzasMember(
  userId: string,
  accountId: string,
  input: { email: string; role?: MemberRole },
): Promise<{ message: string }> {
  return inviteMember(await finanzasAppDeps(), userId, accountId, input);
}

export async function changeFinanzasMemberRole(
  userId: string,
  accountId: string,
  memberId: string,
  role: MemberRole,
): Promise<MemberView> {
  return changeMemberRole(await finanzasAppDeps(), userId, accountId, memberId, role);
}

export async function removeFinanzasMember(
  userId: string,
  accountId: string,
  memberId: string,
): Promise<void> {
  await removeMember(await finanzasAppDeps(), userId, accountId, memberId);
}

export async function leaveFinanzasAccount(userId: string, accountId: string): Promise<void> {
  await leaveAccount(await finanzasAppDeps(), userId, accountId);
}
