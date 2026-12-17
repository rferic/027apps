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
  setBankAccountReminder,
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
import {
  listBudgets,
  type BudgetsView,
} from "@027apps/finances/budgets.js";
import {
  listRecurring,
  type RecurringView,
} from "@027apps/finances/recurring.js";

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
  const selected = requestedAccountId
    ? accounts.find((account) => account.id === requestedAccountId) ?? null
    : null;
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

async function readAppTimeZone(): Promise<string | null> {
  try {
    const deps = await financesAppDeps();
    const { rows } = await deps.db.query(
      "select value from public.settings where key = 'localization.timezone'",
    );
    const value = rows[0]?.value;
    return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
  } catch {
    return null;
  }
}

/** Monthly budgets with progress for one group; callers catch not_found. */
export async function loadFinancesBudgets(
  userId: string,
  accountId: string,
  month?: string | null,
  bankAccountId?: string | null,
): Promise<BudgetsView> {
  const timeZone = month ? null : await readAppTimeZone();
  return listBudgets(await financesAppDeps(), userId, {
    accountId,
    ...(month ? { month } : {}),
    ...(bankAccountId ? { bankAccountId } : {}),
    timeZone,
  });
}

export async function loadFinancesTimeZone(): Promise<string | null> {
  return readAppTimeZone();
}

/** Recurring expenses of one group; callers catch not_found. */
export async function loadFinancesRecurring(
  userId: string,
  accountId: string,
  includeMuted = false,
  bankAccountId?: string | null,
): Promise<RecurringView> {
  return listRecurring(await financesAppDeps(), userId, {
    accountId,
    includeMuted,
    ...(bankAccountId ? { bankAccountId } : {}),
  });
}

/**
 * Compact budget summary for the PWA home card: the first active group of the
 * caller (same ordering as `widget_summary`'s main group) and the current
 * month. Any failure hides the widget's budget block instead of breaking the
 * home.
 */
export async function loadFinancesHomeBudgets(userId: string): Promise<BudgetsView | null> {
  try {
    const deps = await financesAppDeps();
    const options = await listImportOptions(deps, userId);
    const account = options.accounts[0];
    if (!account) return null;
    const timeZone = await readAppTimeZone();
    return await listBudgets(deps, userId, { accountId: account.id, timeZone });
  } catch {
    return null;
  }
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

export async function setFinancesBankAccountReminder(
  userId: string,
  accountId: string,
  bankAccountId: string,
  enabled: boolean,
): Promise<FinancesBankAccountView> {
  const bank = await setBankAccountReminder(
    await financesAppDeps(),
    userId,
    accountId,
    bankAccountId,
    enabled,
  );
  return {
    id: bank.id,
    account_id: bank.account_id,
    name: bank.name,
    institution: bank.institution,
    kind: bank.kind,
    currency: bank.currency,
    iban_last4: bank.iban_last4,
    opening_balance_minor: null,
    statement_reminder_enabled: bank.statement_reminder_enabled,
  };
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
