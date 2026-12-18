import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { localizedCatalogue, type LocalizedCatalogue } from "../../src/catalogue";
import { listCurrencyOptions } from "../../src/accounts";
import {
  listImportOptions,
  listMovements,
  type EnvelopeOption,
  type ImportOptions,
  type MovementView,
} from "../../src/movements";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAGE_SIZE = 25;

export interface FinancesImportReviewInjection {
  options: ImportOptions;
  catalogue: LocalizedCatalogue;
  messages: TranslationMap;
  locale: Locale;
  currencies: string[];
  defaultCurrency: string;
}

export interface FinancesMovementsInjection {
  initialMovements: MovementView[];
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  messages: TranslationMap;
  locale: Locale;
}

export interface FinancesImportPageProps {
  context: ModulePageContext;
  /** Injected by the panel wrapper: the review screen (client state only). */
  Review?: ComponentType<FinancesImportReviewInjection>;
  /** Injected by the panel wrapper: the movements list with its edit dialog. */
  MovementsList?: ComponentType<FinancesMovementsInjection>;
}

function uuidParam(value: string | string[] | undefined): string | null {
  const raw = typeof value === "string" ? value : "";
  return UUID.test(raw) ? raw : null;
}

function pageParam(value: string | string[] | undefined): number {
  const parsed = Number(typeof value === "string" ? value : "");
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
}

function pageHref(account: string | null, page: number): string {
  const params = new URLSearchParams();
  if (account) params.set("account", account);
  if (page > 1) params.set("mpage", String(page));
  const query = params.toString();
  return query ? `/panel/finances/import?${query}#movements` : "/panel/finances/import#movements";
}

function Pagination({
  account,
  page,
  pages,
  messages,
}: {
  account: string | null;
  page: number;
  pages: number;
  messages: TranslationMap;
}) {
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  if (pages <= 1) return null;
  return (
    <nav
      aria-label={tr("Pagination")}
      className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-border bg-surface px-4 py-3 text-xs"
    >
      {page > 1 ? (
        <a
          href={pageHref(account, page - 1)}
          rel="prev"
          className="font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {tr("Previous")}
        </a>
      ) : (
        <span aria-disabled="true" className="text-muted-foreground">{tr("Previous")}</span>
      )}
      <span className="text-muted-foreground">
        {tr("Page {page} of {pages}", { page, pages })}
      </span>
      {page < pages ? (
        <a
          href={pageHref(account, page + 1)}
          rel="next"
          className="font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          {tr("Next")}
        </a>
      ) : (
        <span aria-disabled="true" className="text-muted-foreground">{tr("Next")}</span>
      )}
    </nav>
  );
}

/**
 * Finances → Import statement (spec §10.1, task 08). Loads the accounts, bank
 * accounts, envelopes, localized catalogue and latest confirmed movements, and
 * hands them to the panel's client components: the review lives only in
 * memory and the correction dialog patches a confirmed movement.
 */
export default async function FinancesImportPage({
  context,
  Review,
  MovementsList,
}: FinancesImportPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const catalogue = localizedCatalogue(locale);
  const [options, currencyOptions] = await Promise.all([
    listImportOptions({ db: context.db }, context.caller.userId),
    listCurrencyOptions({ db: context.db }),
  ]);
  const account = uuidParam(context.searchParams.account);
  const page = pageParam(context.searchParams.mpage);
  const selectedAccount = account
    ? options.accounts.find((entry) => entry.id === account) ?? null
    : null;
  const scopedOptions: typeof options = selectedAccount
    ? {
        accounts: [selectedAccount],
        envelopes: options.envelopes.filter(
          (envelope) => envelope.account_id === selectedAccount.id,
        ),
      }
    : { accounts: [], envelopes: [] };
  if (!selectedAccount) {
    return (
      <section className="flex flex-col gap-2">
        <h1 className="text-base font-bold">{tr("Import a statement")}</h1>
        <p role="status" className="text-xs text-muted-foreground">
          {tr("Choose a group")}
        </p>
      </section>
    );
  }
  const movements = await listMovements({ db: context.db }, context.caller.userId, {
    accountId: selectedAccount.id,
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  });
  const pages = Math.max(1, Math.ceil(movements.total / PAGE_SIZE));
  return (
    <div className="flex flex-col gap-5">
      {Review ? (
        <Review
          options={scopedOptions}
          catalogue={catalogue}
          messages={messages}
          locale={locale}
          currencies={currencyOptions.enabled}
          defaultCurrency={currencyOptions.default_currency}
        />
      ) : null}
      {MovementsList ? (
        <MovementsList
          initialMovements={movements.movements}
          catalogue={catalogue}
          envelopes={scopedOptions.envelopes}
          messages={messages}
          locale={locale}
        />
      ) : null}
      <Pagination account={account} page={page} pages={pages} messages={messages} />
    </div>
  );
}
