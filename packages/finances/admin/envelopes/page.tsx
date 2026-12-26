import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { listAccountsForPanel } from "../../src/accounts";
import { listEnvelopes, type EnvelopeView } from "../../src/envelopes";

export interface FinancesEnvelopesManagerInjection {
  envelopes: EnvelopeView[];
  account: { id: string; name: string };
  canEdit: boolean;
  messages: TranslationMap;
  locale: Locale;
}

export interface FinancesEnvelopesPageProps {
  context: ModulePageContext;
  Manager?: ComponentType<FinancesEnvelopesManagerInjection>;
}

/**
 * Finances → Envelopes (spec §10.1): the group's free report pots. Any member
 * reads; owners and editors create and edit them; viewers see them read-only.
 */
export default async function FinancesEnvelopesPage({
  context,
  Manager,
}: FinancesEnvelopesPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const rawAccount = context.searchParams.account;
  const requestedAccount = typeof rawAccount === "string" ? rawAccount.trim() : "";
  const accounts = await listAccountsForPanel({ db: context.db }, context.caller.userId);
  const selected = accounts.find((account) => account.id === requestedAccount) ?? null;
  if (!selected) {
    return (
      <section aria-labelledby="finances-envelopes-page-title" className="flex flex-col gap-2">
        <h1 id="finances-envelopes-page-title" className="text-base font-bold">
          {tr("Envelopes")}
        </h1>
        <p role="status" className="text-xs text-muted-foreground">
          {tr("Choose a group")}
        </p>
      </section>
    );
  }
  const envelopes = await listEnvelopes(
    { db: context.db },
    context.caller.userId,
    selected.id,
  );
  const canEdit = selected.role === "owner" || selected.role === "member";

  return (
    <section aria-labelledby="finances-envelopes-page-title" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 id="finances-envelopes-page-title" className="text-base font-bold">
          {tr("Envelopes")}
        </h1>
        <p className="text-xs text-muted-foreground">
          {tr(
            "Envelopes are optional budget pots for a goal (holidays, Christmas). Assign a movement to one during review or with a rule; the report groups spending and yearly cost by envelope.",
          )}
        </p>
      </header>

      {Manager ? (
        <Manager
          envelopes={envelopes}
          account={{ id: selected.id, name: selected.name }}
          canEdit={canEdit}
          messages={messages}
          locale={locale}
        />
      ) : envelopes.length === 0 ? (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {tr("No envelopes yet.")}
        </p>
      ) : (
        <ul className="flex flex-col gap-2 text-xs">
          {envelopes.map((envelope) => (
            <li key={envelope.id} className="rounded-card border border-border bg-surface p-3">
              {envelope.name}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
