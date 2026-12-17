import Link from "next/link";
import { EmptyState } from "@/components/app/states";
import { FinancesAccountPicker, FinancesHeader, FinancesTabs } from "@/components/app/finances/header";
import {
  FinancesMembersManager,
  NewAccountSheet,
  NewBankAccountSheet,
} from "@/components/app/finances/home-forms";
import { formatCalendarDate } from "@/lib/app/format";
import { loadFinancesHome } from "@/lib/app/finances";
import { financesHomeLabels, financesTabLabels } from "@/lib/app/finances-labels";
import { loadModuleIcon } from "@/lib/app/icons";
import { appModuleFor } from "@/lib/app/module-name";
import { loadAppModules } from "@/lib/app/modules";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { FinancesAccountView } from "@027apps/finances/accounts.js";
import type { ImportView } from "@027apps/finances/imports.js";
import type { MemberRole } from "@027apps/finances/service.js";
import {
  changeMemberRoleAction,
  createAccountAction,
  createBankAccountAction,
  inviteMemberAction,
  leaveAccountAction,
  removeMemberAction,
  resetAccountDataAction,
} from "@/app/app/finances/actions";

/** Reads the session, the locale and the module's accounts per request. */
export const instant = false;

function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function checksumBadge(
  entry: ImportView,
  labels: ReturnType<typeof financesHomeLabels>,
): { label: string; tone: "success" | "warning" | "neutral" } {
  if (entry.checksum_ok === true) return { label: labels.checksumOk, tone: "success" };
  if (entry.checksum_ok === false) return { label: labels.checksumAck, tone: "warning" };
  return { label: labels.checksumUnverifiable, tone: "neutral" };
}

function roleLabel(role: MemberRole, labels: ReturnType<typeof financesHomeLabels>): string {
  if (role === "owner") return labels.owner;
  if (role === "member") return labels.member;
  return labels.viewer;
}

function kindLabel(kind: string, labels: ReturnType<typeof financesHomeLabels>): string {
  if (kind === "savings") return labels.savings;
  if (kind === "card") return labels.card;
  if (kind === "cash") return labels.cash;
  return labels.checking;
}

function ImportsList({
  imports,
  account,
  locale,
  labels,
}: {
  imports: readonly ImportView[];
  account: FinancesAccountView;
  locale: Locale;
  labels: ReturnType<typeof financesHomeLabels>;
}) {
  if (imports.length === 0) {
    return <p className="app-fin-note">{labels.noImports}</p>;
  }
  return (
    <ul role="list" className="app-fin-import-list">
      {imports.map((entry) => {
        const badge = checksumBadge(entry, labels);
        const bank = account.bank_accounts.find((candidate) => candidate.id === entry.bank_account_id);
        const source =
          entry.ai_connector_id || entry.ai_model ? labels.sourceAi : labels.sourceParser;
        return (
          <li key={entry.id} className="app-fin-import-card">
            <div className="app-fin-import-top">
              <span className="app-fin-import-period">
                {formatCalendarDate(entry.period_start, locale)} –{" "}
                {formatCalendarDate(entry.period_end, locale)}
              </span>
              <span className={`app-fin-badge app-fin-badge--${badge.tone}`}>{badge.label}</span>
            </div>
            <p className="app-fin-note">
              {labels.account}: {account.name} · {labels.bankAccount}: {bank ? bank.name : "—"}
            </p>
            <p className="app-fin-note">
              {entry.movements_created} {labels.created} · {entry.movements_skipped}{" "}
              {labels.skipped}
            </p>
            <p className="app-fin-note">
              {source} · {formatCalendarDate(entry.created_at.slice(0, 10), locale)}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function AccountBanks({
  account,
  labels,
}: {
  account: FinancesAccountView;
  labels: ReturnType<typeof financesHomeLabels>;
}) {
  if (account.bank_accounts.length === 0) {
    return <p className="app-fin-note">{labels.noBankAccounts}</p>;
  }
  return (
    <ul role="list" className="app-fin-bank-list">
      {account.bank_accounts.map((bank) => (
        <li key={bank.id} className="app-fin-bank-row">
          <span className="app-fin-bank-main">
            <span className="app-member-name">{bank.name}</span>
            <span className="app-member-sub">
              {[bank.institution, kindLabel(bank.kind, labels), bank.currency]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </span>
          {bank.iban_last4 ? (
            <span className="app-fin-role-badge">····{bank.iban_last4}</span>
          ) : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * `/app/finances`: shared accounts and their bank accounts, recent imports
 * and members. The owner manages members, roles, removals and leaving; the
 * module protects the last owner and the screen shows its refusal.
 */
export default async function FinancesOverviewPage({
  searchParams,
}: {
  searchParams: Promise<{ account?: string | string[] }>;
}) {
  const user = await requireAppSession();
  const [query, locale, icon, modules] = await Promise.all([
    searchParams,
    requestLocale(),
    loadModuleIcon("finances"),
    loadAppModules(),
  ]);
  const home = await loadFinancesHome(user.id, firstValue(query.account) ?? null);
  const tr = pwaTranslator(locale);
  const title = appModuleFor(modules, "finances")?.name ?? "Finanzas";
  const labels = financesHomeLabels(tr);
  const tabs = financesTabLabels(tr);
  const selected =
    home.accounts.find((account) => account.id === home.selectedAccountId) ?? null;
  const accountLinks = home.accounts.map((account) => ({
    id: account.id,
    name: account.name,
    href: `/app/finances?account=${encodeURIComponent(account.id)}`,
  }));

  return (
    <div className="app-page app-fin">
      <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinancesTabs current="overview" accountId={home.selectedAccountId} labels={tabs} />
      <FinancesAccountPicker
        label={tr("Groups")}
        accounts={accountLinks}
        selectedId={home.selectedAccountId}
      />

      {selected === null ? (
        <section className="app-fin-card">
          <EmptyState title={labels.noAccounts} message={labels.noAccountsHint} />
          <div className="app-fin-actions">
            <NewAccountSheet
              action={createAccountAction}
              currencies={home.currencies.enabled}
              labels={labels}
            />
          </div>
        </section>
      ) : (
        <>
          <section className="app-fin-card">
            <div className="app-fin-card-head">
              <h2 className="app-fin-card-title">{selected.name}</h2>
              <span className="app-fin-role-badge">{roleLabel(selected.role, labels)}</span>
            </div>
            <p className="app-fin-note">
              {labels.account} · {selected.base_currency}
            </p>
            {selected.orphaned ? <p className="app-fin-note">{labels.orphanedNotice}</p> : null}
            <h3 className="app-field-label">{labels.bankAccounts}</h3>
            <AccountBanks account={selected} labels={labels} />
            {selected.role !== "viewer" && !selected.orphaned ? (
              <div className="app-fin-actions">
                <NewBankAccountSheet
                  key={selected.id}
                  accountId={selected.id}
                  baseCurrency={selected.base_currency}
                  action={createBankAccountAction}
                  labels={labels}
                />
              </div>
            ) : null}
          </section>

          <section className="app-fin-card">
            <div className="app-fin-card-head">
              <h2 className="app-fin-card-title">{labels.recentImports}</h2>
            </div>
            <ImportsList
              imports={home.imports.slice(0, 5)}
              account={selected}
              locale={locale}
              labels={labels}
            />
            <div className="app-fin-actions">
              <Link
                className="app-btn app-btn--primary"
                href={`/app/finances/import?account=${encodeURIComponent(selected.id)}`}
              >
                {tr("Import")}
              </Link>
            </div>
          </section>

          <FinancesMembersManager
            key={selected.id}
            accountId={selected.id}
            accountName={selected.name}
            viewerUserId={user.id}
            viewerRole={selected.role}
            orphaned={selected.orphaned}
            members={home.members}
            actions={{
              invite: inviteMemberAction,
              changeRole: changeMemberRoleAction,
              remove: removeMemberAction,
              leave: leaveAccountAction,
              reset: resetAccountDataAction,
            }}
            labels={labels}
          />

          <div className="app-fin-actions">
            <NewAccountSheet
              action={createAccountAction}
              currencies={home.currencies.enabled}
              labels={labels}
            />
          </div>
        </>
      )}
    </div>
  );
}
