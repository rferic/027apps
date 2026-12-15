import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { listAccountsForPanel, type AccountView } from "../../src/accounts";
import { listMembers, type MemberView } from "../../src/members";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface FinanzasMembersManagerInjection {
  account: AccountView;
  members: MemberView[];
  currentUserId: string;
  isSuperAdmin: boolean;
  messages: TranslationMap;
  locale: Locale;
}

export interface FinanzasMembersPageProps {
  context: ModulePageContext;
  Manager?: ComponentType<FinanzasMembersManagerInjection>;
}

/**
 * Finances → Members (spec §10.1, §4.10): account selector, member list with
 * roles and the owner actions injected by the panel client manager.
 */
export default async function FinanzasMembersPage({
  context,
  Manager,
}: FinanzasMembersPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const Link = context.linkComponent ?? "a";
  const isSuperAdmin = context.caller.role === "super_admin";
  const accounts = await listAccountsForPanel({ db: context.db }, context.caller.userId, {
    includeAll: true,
  });
  const rawAccount = context.searchParams.account;
  const requested = typeof rawAccount === "string" && UUID.test(rawAccount) ? rawAccount : null;
  const activeAccounts = accounts.filter((account) => account.archived_at === null);
  const selected =
    accounts.find((account) => account.id === requested) ??
    activeAccounts[0] ??
    accounts[0] ??
    null;
  const members = selected
    ? await listMembers({ db: context.db }, context.caller.userId, selected.id, {
        allowNonMember: true,
      })
    : [];

  return (
    <section aria-labelledby="finanzas-members-page-title" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 id="finanzas-members-page-title" className="text-base font-bold">
          {tr("Members")}
        </h1>
        <p className="text-xs text-muted-foreground">
          {tr("Shared accounts and who belongs to each one.")}
        </p>
      </header>

      {accounts.length === 0 ? (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {tr("There are no accounts yet. Create an account and a bank account first.")}
        </p>
      ) : (
        <>
          <nav aria-label={tr("Accounts")} className="flex flex-wrap gap-1.5">
            {accounts.map((account) => {
              const current = selected?.id === account.id;
              return (
                <Link
                  key={account.id}
                  href={`/panel/finanzas/members?account=${account.id}`}
                  className={`inline-flex min-h-11 items-center gap-2 rounded-control border px-3 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                    current
                      ? "border-accent bg-muted text-foreground"
                      : "border-border text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {account.name}
                  {account.archived_at ? ` · ${tr("Archived")}` : ""}
                  {account.orphaned ? ` · ${tr("No active owner")}` : ""}
                </Link>
              );
            })}
          </nav>
          {selected && Manager ? (
            <Manager
              account={selected}
              members={members}
              currentUserId={context.caller.userId}
              isSuperAdmin={isSuperAdmin}
              messages={messages}
              locale={locale}
            />
          ) : selected ? (
            <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
              {tr("Members of {name}", { name: selected.name })}
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
