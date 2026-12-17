import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { localizedCatalogue, type LocalizedCatalogue } from "../../src/catalogue";
import { listImportOptions } from "../../src/movements";
import { listRecurring, type RecurringView } from "../../src/recurring";

export interface FinancesRecurringAccountOption {
  id: string;
  name: string;
  base_currency: string;
  role: string | null;
}

export interface FinancesRecurringScreenInjection {
  initial: RecurringView | null;
  accounts: FinancesRecurringAccountOption[];
  initialAccountId: string | null;
  catalogue: LocalizedCatalogue;
  messages: TranslationMap;
  locale: Locale;
}

export interface FinancesRecurringPageProps {
  context: ModulePageContext;
  Screen?: ComponentType<FinancesRecurringScreenInjection>;
}

function searchParam(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string | null {
  const value = searchParams[key];
  if (typeof value === "string" && value.trim() !== "") return value.trim();
  if (Array.isArray(value) && typeof value[0] === "string" && value[0].trim() !== "") {
    return value[0].trim();
  }
  return null;
}

/**
 * Finances → Recurring expenses (migration 1.10.0): deterministic detection of
 * recurring expenses and upcoming charges from confirmed movements (or
 * movements marked recurring) with average/last amount, monthly and annual
 * cost and estimated next date. Manual confirm/silence decisions are stored
 * per group and series key so they survive reloads and devices. Any active
 * member reads; owners and members confirm, silence and restore.
 */
export default async function FinancesRecurringPage({
  context,
  Screen,
}: FinancesRecurringPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const catalogue = localizedCatalogue(locale);
  const options = await listImportOptions({ db: context.db }, context.caller.userId);
  const accounts: FinancesRecurringAccountOption[] = options.accounts.map((account) => ({
    id: account.id,
    name: account.name,
    base_currency: account.base_currency,
    role: account.role ?? null,
  }));
  const requested = searchParam(context.searchParams, "account");
  const account = accounts.find((entry) => entry.id === requested) ?? accounts[0] ?? null;
  const includeMuted =
    searchParam(context.searchParams, "muted") === "1" ||
    searchParam(context.searchParams, "muted") === "true";
  let recurring: RecurringView | null = null;
  if (account) {
    recurring = await listRecurring({ db: context.db }, context.caller.userId, {
      accountId: account.id,
      includeMuted,
    });
  }

  if (!Screen) {
    return (
      <section className="flex flex-col gap-2">
        <h1 className="text-base font-bold">{tr("Recurring expenses")}</h1>
        <p className="text-xs text-muted-foreground">{tr("Upcoming charges")}</p>
      </section>
    );
  }

  return (
    <Screen
      initial={recurring}
      accounts={accounts}
      initialAccountId={account?.id ?? null}
      catalogue={catalogue}
      messages={messages}
      locale={locale}
    />
  );
}
