import type { ComponentType } from "react";
import { t } from "@027apps/i18n/t.js";
import type { Locale, TranslationMap } from "@027apps/i18n/types.js";
import type { ModulePageContext } from "@027apps/core/modules/pages.js";
import { localizedCatalogue, type LocalizedCatalogue } from "../../src/catalogue";
import {
  listImportOptions,
  listMovements,
  type EnvelopeOption,
  type MovementCurrencyTotal,
  type MovementQuery,
  type MovementView,
} from "../../src/movements";
import type { MemberRole } from "../../src/members";

const PAGE_SIZE = 25;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const CATEGORY_KEY = /^[a-z_]+\.[a-z_]+$/;

export interface FinancesMovementsFilters {
  from: string | null;
  to: string | null;
  categories: string[];
  concept: string | null;
  nature: string | null;
  recurring: string | null;
  cost_type: string | null;
  beneficiary: string | null;
  reimbursable: string | null;
  envelope: string | null;
}

export interface FinancesMovementsScreenInjection {
  movements: MovementView[];
  total: number;
  totals: MovementCurrencyTotal[];
  page: number;
  pages: number;
  filters: FinancesMovementsFilters;
  catalogue: LocalizedCatalogue;
  envelopes: EnvelopeOption[];
  bankAccounts: Record<string, { name: string; account: string }>;
  messages: TranslationMap;
  locale: Locale;
  accounts: { id: string; name: string; role: MemberRole }[];
  /** Selected group; the movements links keep it as `account`. */
  accountId?: string | null;
  /** Selected bank account; the movements links keep it as `bank_account`. */
  bankAccountId?: string | null;
}

export interface FinancesMovementsPageProps {
  context: ModulePageContext;
  Screen?: ComponentType<FinancesMovementsScreenInjection>;
}

function searchValue(
  searchParams: Record<string, string | string[] | undefined>,
  key: string,
): string {
  const value = searchParams[key];
  if (typeof value === "string") return value.trim();
  if (Array.isArray(value)) return value.join(",").trim();
  return "";
}

function validDate(value: string): string | null {
  return DATE.test(value) && !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ? value : null;
}

function allowed(value: string, domain: readonly string[]): string | null {
  return domain.includes(value) ? value : null;
}

export function parseMovementFilters(
  searchParams: Record<string, string | string[] | undefined>,
  catalogue: LocalizedCatalogue,
): FinancesMovementsFilters {
  const leafKeys = new Set(catalogue.leaves.map((leaf) => leaf.key));
  let from = validDate(searchValue(searchParams, "from"));
  let to = validDate(searchValue(searchParams, "to"));
  if (from && to && from > to) to = null;
  const rawCategories = searchValue(searchParams, "categories");
  const categories = [
    ...new Set(
      rawCategories
        .split(",")
        .map((entry) => entry.trim())
        .filter((entry) => CATEGORY_KEY.test(entry) && leafKeys.has(entry)),
    ),
  ];
  const envelopeRaw = searchValue(searchParams, "envelope");
  const envelope =
    envelopeRaw === "none" || UUID.test(envelopeRaw) ? envelopeRaw : null;
  const domains = catalogue.attribute_domains;
  const rawConcept = searchValue(searchParams, "concept");
  const concept = rawConcept.length > 0 && rawConcept.length <= 120 ? rawConcept : null;
  return {
    from,
    to,
    categories,
    concept,
    nature: allowed(searchValue(searchParams, "nature"), domains.nature),
    recurring: allowed(searchValue(searchParams, "recurring"), domains.recurring),
    cost_type: allowed(searchValue(searchParams, "cost_type"), domains.cost_type),
    beneficiary: allowed(searchValue(searchParams, "beneficiary"), domains.beneficiary),
    reimbursable: allowed(searchValue(searchParams, "reimbursable"), domains.reimbursable),
    envelope,
  };
}

function pageParam(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 1 ? Math.floor(parsed) : 1;
}

/**
 * Finances → Movements (spec §10.1): confirmed movements with a compact filter
 * modal, removable applied-filter chips, result count/total, pagination and
 * row detail with the audited classification correction. Filters live in the
 * URL so the server page reads through the module use case.
 */
export default async function FinancesMovementsPage({
  context,
  Screen,
}: FinancesMovementsPageProps) {
  const locale = context.locale as Locale;
  const messages = context.messages as TranslationMap;
  const catalogue = localizedCatalogue(locale);
  const filters = parseMovementFilters(context.searchParams, catalogue);
  const page = pageParam(searchValue(context.searchParams, "page"));
  const query: MovementQuery = {
    limit: PAGE_SIZE,
    offset: (page - 1) * PAGE_SIZE,
  };
  if (filters.from) query.from = filters.from;
  if (filters.to) query.to = filters.to;
  if (filters.categories.length > 0) query.categories = filters.categories;
  if (filters.concept) query.concept = filters.concept;
  if (filters.nature) query.nature = filters.nature as MovementQuery["nature"];
  if (filters.recurring) query.recurring = filters.recurring as MovementQuery["recurring"];
  if (filters.cost_type) query.costType = filters.cost_type as MovementQuery["costType"];
  if (filters.beneficiary) query.beneficiary = filters.beneficiary as MovementQuery["beneficiary"];
  if (filters.reimbursable) query.reimbursable = filters.reimbursable as MovementQuery["reimbursable"];
  if (filters.envelope === "none") query.noEnvelope = true;
  else if (filters.envelope) query.envelopeId = filters.envelope;

  const rawAccount = context.searchParams.account;
  const requestedAccount =
    typeof rawAccount === "string" ? rawAccount.trim() : "";
  const options = await listImportOptions({ db: context.db }, context.caller.userId);
  const selected = options.accounts.find((account) => account.id === requestedAccount) ?? null;
  if (!selected) {
    return (
      <section className="flex flex-col gap-2">
        <h1 className="text-base font-bold">{t("Movements", messages)}</h1>
        <p role="status" className="text-xs text-muted-foreground">
          {t("Choose a group", messages)}
        </p>
      </section>
    );
  }
  const rawBank = searchValue(context.searchParams, "bank_account");
  const bankAccountId =
    selected.bank_accounts.length > 1 &&
    selected.bank_accounts.some((bank) => bank.id === rawBank)
      ? rawBank
      : null;
  query.accountId = selected.id;
  if (bankAccountId) query.bankAccountId = bankAccountId;
  const result = await listMovements(
    { db: context.db },
    context.caller.userId,
    query,
  );
  const bankAccounts: Record<string, { name: string; account: string }> = {};
  for (const account of options.accounts) {
    for (const bank of account.bank_accounts) {
      bankAccounts[bank.id] = { name: bank.name, account: account.name };
    }
  }
  const selectedEnvelopes = options.envelopes.filter(
    (envelope) => envelope.account_id === selected.id,
  );
  const pages = Math.max(1, Math.ceil(result.total / PAGE_SIZE));

  if (!Screen) {
    return (
      <section className="flex flex-col gap-2">
        <h1 className="text-base font-bold">Movements</h1>
        <p className="text-xs text-muted-foreground">{result.total}</p>
      </section>
    );
  }
  return (
    <Screen
      movements={result.movements}
      total={result.total}
      totals={result.totals}
      page={Math.min(page, pages)}
      pages={pages}
      filters={filters}
      catalogue={catalogue}
      envelopes={selectedEnvelopes}
      bankAccounts={bankAccounts}
      messages={messages}
      locale={locale}
      accounts={[
        {
          id: selected.id,
          name: selected.name,
          role: selected.role,
        },
      ]}
      accountId={selected.id}
      bankAccountId={bankAccountId}
    />
  );
}
