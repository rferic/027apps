import { getInfra, runInTransaction } from "@/lib/api/door";
import type { FinancesDeps, MemberRole, MemberView } from "@027apps/finances/service.js";
import {
  changeMemberRole,
  inviteMember,
  leaveAccount,
  listMembers,
  removeMember,
} from "@027apps/finances/service.js";
import {
  createAccount,
  createBankAccount,
  listAccountsDetailed,
  listCurrencyOptions,
  resetAccountData,
  type AccountView,
  type CreateAccountInput,
  type CreateBankAccountInput,
  type CurrencyOptions,
  type FinancesAccountView,
  type FinancesBankAccountView,
} from "@027apps/finances/accounts.js";
import { listImports, type ImportView } from "@027apps/finances/imports.js";
import {
  listImportOptions,
  listMovements,
  type ImportOptions,
  type MovementListResult,
  type MovementQuery,
} from "@027apps/finances/movements.js";
import {
  getReport,
  type AccountReport,
  type AccountReportQuery,
} from "@027apps/finances/report.js";

/**
 * Server-side data for the app's Finances screens. It calls the module's use
 * cases directly with the same dependency provider the `/api/v1/finances`
 * routes use, so the browser never fetches the API for reads or member
 * writes and the server decides membership and role on every call.
 */

async function financesAppDeps(): Promise<FinancesDeps> {
  const { settingsDeps } = await getInfra();
  return { db: settingsDeps.db, withTransaction: runInTransaction };
}

export interface FinancesHomeData {
  accounts: FinancesAccountView[];
  selectedAccountId: string | null;
  imports: ImportView[];
  members: MemberView[];
  currencies: CurrencyOptions;
}

/** Everything `/app/finances` paints: accounts, members, recent imports and currencies. */
export async function loadFinancesHome(
  userId: string,
  requestedAccountId?: string | null,
): Promise<FinancesHomeData> {
  const deps = await financesAppDeps();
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

export async function loadFinancesCurrencies(): Promise<CurrencyOptions> {
  return listCurrencyOptions(await financesAppDeps());
}

export async function loadFinancesAccounts(userId: string): Promise<FinancesAccountView[]> {
  return listAccountsDetailed(await financesAppDeps(), userId);
}

export async function loadFinancesImports(
  userId: string,
  accountId?: string | null,
): Promise<ImportView[]> {
  return listImports(await financesAppDeps(), userId, { accountId: accountId ?? null });
}

export async function loadFinancesMembers(userId: string, accountId: string): Promise<MemberView[]> {
  return listMembers(await financesAppDeps(), userId, accountId);
}

export async function loadFinancesImportOptions(userId: string): Promise<ImportOptions> {
  return listImportOptions(await financesAppDeps(), userId);
}

export async function loadFinancesMovements(
  userId: string,
  query: MovementQuery,
): Promise<MovementListResult> {
  return listMovements(await financesAppDeps(), userId, query);
}

export async function loadFinancesReport(
  userId: string,
  query: AccountReportQuery,
): Promise<AccountReport> {
  return getReport(await financesAppDeps(), userId, query);
}

/** Writes exposed to the PWA's server actions; each filters by membership again. */
export async function createFinancesAccount(
  userId: string,
  input: CreateAccountInput,
): Promise<AccountView> {
  return createAccount(await financesAppDeps(), { userId, role: "user" }, input);
}

export async function createFinancesBankAccount(
  userId: string,
  accountId: string,
  input: CreateBankAccountInput,
): Promise<FinancesBankAccountView> {
  return createBankAccount(await financesAppDeps(), userId, accountId, input);
}

export async function inviteFinancesMember(
  userId: string,
  accountId: string,
  input: { email: string; role?: MemberRole },
): Promise<{ message: string }> {
  return inviteMember(await financesAppDeps(), userId, accountId, input);
}

export async function changeFinancesMemberRole(
  userId: string,
  accountId: string,
  memberId: string,
  role: MemberRole,
): Promise<MemberView> {
  return changeMemberRole(await financesAppDeps(), userId, accountId, memberId, role);
}

export async function removeFinancesMember(
  userId: string,
  accountId: string,
  memberId: string,
): Promise<void> {
  await removeMember(await financesAppDeps(), userId, accountId, memberId);
}

export async function resetFinancesAccountData(
  userId: string,
  accountId: string,
  confirmName: string,
): Promise<{ account_id: string; deleted: { movements: number; imports: number } }> {
  return resetAccountData(await financesAppDeps(), userId, accountId, { confirmName });
}

export async function leaveFinancesAccount(userId: string, accountId: string): Promise<void> {
  await leaveAccount(await financesAppDeps(), userId, accountId);
}
