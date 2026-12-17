import Link from "next/link";
import { EmptyState } from "@/components/app/states";
import { FinancesGroupBar, FinancesHeader, FinancesTabs } from "@/components/app/finances/header";
import { FinancesBankAccountFilter } from "@/components/app/finances/bank-filter";
import {
  FinancesMembersManager,
  FinancesBankReminderToggle,
  NewAccountSheet,
  NewBankAccountSheet,
} from "@/components/app/finances/home-forms";
import { formatCalendarDate } from "@/lib/app/format";
import { loadFinancesBudgets, loadFinancesHome } from "@/lib/app/finances";
import {
  financesBankChoices,
  firstParamRecord,
  resolveFinancesBankFilter,
} from "@/lib/app/finances-bank";
import { CategoryIcon } from "@/components/finances/category-icon";
import { localizedCatalogue } from "@027apps/finances/catalogue.js";
import {
  budgetBarWidth,
  budgetGroupLabel,
  budgetRemainingText,
  budgetSpentText,
  budgetStatusText,
} from "@/lib/app/budgets";
import { formatMoney } from "@/lib/app/format";
import type { BudgetsResult } from "@/lib/finances-client";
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
  setBankAccountReminderAction,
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
  canEdit,
  labels,
}: {
  account: FinancesAccountView;
  canEdit: boolean;
  labels: ReturnType<typeof financesHomeLabels>;
}) {
  if (account.bank_accounts.length === 0) {
    return <p className="app-fin-note">{labels.noBankAccounts}</p>;
  }
  return (
    <ul role="list" className="app-fin-bank-list">
      {account.bank_accounts.map((bank) => (
        <li key={bank.id} className="app-fin-bank-row app-fin-bank-row--reminder">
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
          <FinancesBankReminderToggle
            key={`${bank.id}-${bank.statement_reminder_enabled}`}
            accountId={account.id}
            bankAccountId={bank.id}
            bankName={bank.name}
            enabled={bank.statement_reminder_enabled}
            disabled={!canEdit}
            action={setBankAccountReminderAction}
            labels={labels}
          />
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
// eslint-disable-next-line complexity
export default async function FinancesOverviewPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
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
  const banks = financesBankChoices(selected);
  const selectedBankId = resolveFinancesBankFilter(banks, query.bank_account);
  let budgets: BudgetsResult | null = null;
  if (selected) {
    try {
      budgets = await loadFinancesBudgets(user.id, selected.id, null, selectedBankId);
    } catch {
      budgets = null;
    }
  }
  const catalogue = localizedCatalogue(locale);

  if (selected === null) {
    return (
      <div className="app-page app-fin">
        <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
        <section className="app-fin-card" data-testid="finances-groups-chooser">
          <div className="app-fin-card-head">
            <h2 className="app-fin-card-title">{tr("Groups")}</h2>
          </div>
          <p className="app-fin-note">
            {tr("Select a group to see its report, movements and budgets.")}
          </p>
          {home.accounts.length === 0 ? (
            <EmptyState title={labels.noAccounts} message={labels.noAccountsHint} />
          ) : (
            <ul role="list" className="app-fin-group-list">
              {home.accounts.map((account) => (
                <li key={account.id}>
                  <Link
                    className="app-fin-group-card"
                    href={`/app/finances?account=${encodeURIComponent(account.id)}`}
                    data-testid={`finances-group-${account.id}`}
                  >
                    <span className="app-fin-group-card-name">{account.name}</span>
                    <span className="app-fin-note">
                      {account.base_currency} · {roleLabel(account.role, labels)} ·{" "}
                      {labels.bankAccounts}: {account.bank_accounts.length}
                    </span>
                    <span className="app-fin-link-button">{tr("Enter group")}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="app-fin-actions">
            <NewAccountSheet
              action={createAccountAction}
              currencies={home.currencies.enabled}
              labels={labels}
            />
          </div>
        </section>
      </div>
    );
  }

  const bankQuery = selectedBankId ? `&bank_account=${encodeURIComponent(selectedBankId)}` : "";
  const budgetsHref = `/app/finances/budgets?account=${encodeURIComponent(selected.id)}${bankQuery}`;

  return (
    <div className="app-page app-fin">
      <FinancesHeader title={title} icon={icon} moduleName={title} backLabel={tr("Back")} />
      <FinancesTabs
        current="overview"
        accountId={selected.id}
        bankAccountId={selectedBankId}
        labels={tabs}
      />
      <FinancesGroupBar groupName={selected.name} changeLabel={tr("Change group")}>
        {banks.length > 1 ? (
          <FinancesBankAccountFilter
            label={tr("Bank account")}
            allLabel={tr("All bank accounts")}
            banks={banks}
            selectedId={selectedBankId}
            basePath="/app/finances"
            query={firstParamRecord(query)}
          />
        ) : null}
      </FinancesGroupBar>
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
        <AccountBanks
          account={selected}
          canEdit={selected.role !== "viewer" && !selected.orphaned}
          labels={labels}
        />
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

      {budgets && budgets.budgets.length > 0 ? (
        <section className="app-fin-card" data-testid="finances-overview-budgets">
          <div className="app-fin-card-head">
            <h2 className="app-fin-card-title">{tr("Monthly budgets")}</h2>
            <Link className="app-fin-link-button" href={budgetsHref}>
              {tr("View monthly budgets")}
            </Link>
          </div>
              <ul role="list" className="app-fin-report-list">
                {budgets.budgets.map((budget) => {
                  const group = catalogue.groups.find(
                    (entry) => entry.key === budget.group_key,
                  );
                  const label = budgetGroupLabel(budget.group_key, catalogue);
                  const status = budgetStatusText(budget.status, tr);
                  return (
                    <li
                      key={budget.group_key}
                      className="app-fin-report-row app-fin-budget-row"
                      data-testid={`finances-overview-budget-${budget.group_key}`}
                    >
                      <span className="app-fin-report-row-head">
                        <span className="app-fin-report-name app-fin-category-inline">
                          {group ? (
                            <CategoryIcon
                              icon={group.icon}
                              colorSlot={group.color_slot}
                              size={20}
                              iconSize={12}
                            />
                          ) : null}
                          <span>{label}</span>
                        </span>
                        <span className={`app-fin-budget-status app-fin-budget-status--${budget.status}`}>
                          {budget.percent}% · {status}
                        </span>
                      </span>
                      <span
                        className="app-fin-bar"
                        role="progressbar"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={budgetBarWidth(budget.percent)}
                        aria-valuetext={`${label}: ${budget.percent}% — ${budgetSpentText(
                          budget,
                          (minor) => formatMoney(minor, budgets.currency, locale),
                          tr,
                        )}`}
                        aria-label={label}
                        data-testid={`finances-overview-budget-bar-${budget.group_key}`}
                        data-status={budget.status}
                      >
                        <span
                          className={
                            budget.status === "exceeded"
                              ? "app-fin-bar-fill app-fin-bar-fill--exceeded"
                              : budget.status === "warning"
                                ? "app-fin-bar-fill app-fin-bar-fill--warning"
                                : "app-fin-bar-fill"
                          }
                          style={{ width: `${budgetBarWidth(budget.percent)}%` }}
                        />
                      </span>
                      <span className="app-fin-budget-meta">
                        <span>
                          {budgetSpentText(
                            budget,
                            (minor) => formatMoney(minor, budgets.currency, locale),
                            tr,
                          )}
                        </span>
                        <span>
                          {budgetRemainingText(
                            budget,
                            (minor) => formatMoney(minor, budgets.currency, locale),
                            tr,
                          )}
                        </span>
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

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
    </div>
  );
}
