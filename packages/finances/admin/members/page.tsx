import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { listAccountsForPanel, type AccountView } from "../../src/accounts";
import { listMembers, type MemberView } from "../../src/members";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface FinancesMembersManagerInjection {
  account: AccountView;
  members: MemberView[];
  currentUserId: string;
  isSuperAdmin: boolean;
  messages: TranslationMap;
  locale: Locale;
}

export interface FinancesMembersPageProps {
  context: ModulePageContext;
  Manager?: ComponentType<FinancesMembersManagerInjection>;
}

/**
 * Finances → Members (spec §10.1, §4.10): account selector, member list with
 * roles and the owner actions injected by the panel client manager.
 */
export default async function FinancesMembersPage({
  context,
  Manager,
}: FinancesMembersPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const isPanelAdmin =
    context.caller.role === "admin" || context.caller.role === "super_admin";
  const isSuperAdmin = context.caller.role === "super_admin";
  const accounts = await listAccountsForPanel({ db: context.db }, context.caller.userId, {
    includeAll: isPanelAdmin,
  });
  const rawAccount = context.searchParams.account;
  const requested = typeof rawAccount === "string" && UUID.test(rawAccount) ? rawAccount : null;
  const selected = requested
    ? accounts.find(
        (account) => account.id === requested && (account.is_member || isPanelAdmin),
      ) ?? null
    : null;
  const members = selected
    ? await listMembers({ db: context.db }, context.caller.userId, selected.id, {
        allowNonMember: isPanelAdmin,
      })
    : [];

  if (!selected) {
    return (
      <section aria-labelledby="finances-members-page-title" className="flex flex-col gap-2">
        <h1 id="finances-members-page-title" className="text-base font-bold">
          {tr("Members")}
        </h1>
        <p role="status" className="text-xs text-muted-foreground">
          {tr("Choose a group")}
        </p>
      </section>
    );
  }

  return (
    <section aria-labelledby="finances-members-page-title" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 id="finances-members-page-title" className="text-base font-bold">
          {tr("Members")}
        </h1>
        <p className="text-xs text-muted-foreground">
          {tr("Shared groups and who belongs to each one.")}
        </p>
      </header>
      {Manager ? (
        <Manager
          account={selected}
          members={members}
          currentUserId={context.caller.userId}
          isSuperAdmin={isSuperAdmin}
          messages={messages}
          locale={locale}
        />
      ) : (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {tr("Members of {name}", { name: selected.name })}
        </p>
      )}
    </section>
  );
}
