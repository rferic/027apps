import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { localizedCatalogue, type LocalizedCatalogue } from "../../src/catalogue";
import { listConceptPatterns, type ConceptPatternView } from "../../src/concepts";
import { listAccountsForPanel } from "../../src/accounts";
import { listEnvelopes, type EnvelopeView } from "../../src/envelopes";
import { listRules } from "../../src/rules-admin";
import type { Rule } from "../../src/rules";

export interface FinancesRulesManagerInjection {
  rules: Rule[];
  accounts: { id: string; name: string }[];
  catalogue: LocalizedCatalogue;
  concepts: ConceptPatternView[];
  conceptAuthors: Record<string, string>;
  envelopes: EnvelopeView[];
  canEdit: boolean;
  messages: TranslationMap;
  locale: Locale;
}

export interface FinancesRulesPageProps {
  context: ModulePageContext;
  Manager?: ComponentType<FinancesRulesManagerInjection>;
}

/**
 * Finances → Rules (spec §10.1): learned/manual rules and the variable-concept
 * dictionary. Changing a rule only affects future imports; past movements are
 * never rewritten.
 */
export default async function FinancesRulesPage({
  context,
  Manager,
}: FinancesRulesPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const catalogue = localizedCatalogue(locale);
  const rawAccount = context.searchParams.account;
  const requestedAccount =
    typeof rawAccount === "string" ? rawAccount.trim() : "";
  const [accounts, concepts] = await Promise.all([
    listAccountsForPanel({ db: context.db }, context.caller.userId),
    listConceptPatterns({ db: context.db }),
  ]);
  const selected = accounts.find((account) => account.id === requestedAccount) ?? null;
  if (!selected) {
    return (
      <section aria-labelledby="finances-rules-page-title" className="flex flex-col gap-2">
        <h1 id="finances-rules-page-title" className="text-base font-bold">
          {tr("Rules")}
        </h1>
        <p role="status" className="text-xs text-muted-foreground">
          {tr("Choose a group")}
        </p>
      </section>
    );
  }
  const [rules, envelopes] = await Promise.all([
    listRules({ db: context.db }, context.caller.userId, {
      accountId: selected.id,
    }),
    listEnvelopes({ db: context.db }, context.caller.userId, selected.id),
  ]);
  const authorIds = [
    ...new Set(
      concepts
        .map((concept) => concept.updated_by)
        .filter((id): id is string => typeof id === "string" && id !== ""),
    ),
  ];
  const conceptAuthors: Record<string, string> = {};
  if (authorIds.length > 0) {
    const { rows } = await context.db.query(
      "select id, display_name from public.profiles where id = any($1::uuid[])",
      [authorIds],
    );
    for (const row of rows) {
      const name = String(row.display_name ?? "").trim();
      if (name !== "") conceptAuthors[String(row.id)] = name;
    }
  }
  const accountOptions = [{ id: selected.id, name: selected.name }];
  const canEdit = selected.role !== "viewer";

  return (
    <section aria-labelledby="finances-rules-page-title" className="flex flex-col gap-4">
      <header className="flex flex-col gap-1">
        <h1 id="finances-rules-page-title" className="text-base font-bold">
          {tr("Rules")}
        </h1>
        <p className="text-xs text-muted-foreground">
          {tr("Learned and manual rules, and generic concepts that do not learn on their own.")}
        </p>
      </header>

      <p
        role="note"
        className="rounded-card border border-warning/40 bg-warning/10 px-3 py-2 text-xs text-foreground"
      >
        {tr(
          "Changing a rule only affects future imports. Already confirmed movements are never rewritten.",
        )}
      </p>

      {Manager ? (
        <Manager
          rules={rules}
          accounts={accountOptions}
          catalogue={catalogue}
          concepts={concepts}
          conceptAuthors={conceptAuthors}
          envelopes={envelopes}
          canEdit={canEdit}
          messages={messages}
          locale={locale}
        />
      ) : (
        <p role="status" className="rounded-card border border-border bg-surface p-4 text-xs text-muted-foreground">
          {tr("No rules yet.")}
        </p>
      )}
    </section>
  );
}
