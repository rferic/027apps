import Link from "next/link";
import { t } from "@027apps/i18n/t.js";
import type { TranslationMap } from "@027apps/i18n/types.js";
import { FinancesBankAccountFilter } from "@/components/finances/bank-account-filter";

/**
 * Group workspace header for the Finances panel: goes back to the group list
 * (the module root), names the entered group and, on data views, shows the
 * bank-account filter only when the group has more than one bank account.
 */
export function FinancesGroupBar({
  moduleKey,
  accountId,
  groupName,
  role,
  banks,
  selectedBankId,
  basePath,
  query,
  messages,
  showBankFilter,
}: {
  moduleKey: string;
  accountId: string;
  groupName: string;
  role: string;
  banks: readonly { id: string; name: string }[];
  selectedBankId: string | null;
  basePath: string;
  query: Readonly<Record<string, string>>;
  messages: TranslationMap;
  showBankFilter: boolean;
}) {
  const tr = (text: string, params?: Record<string, string | number>) =>
    t(text, messages, params);
  const roleLabel =
    role === "owner"
      ? tr("Owner")
      : role === "member"
        ? tr("Member")
        : role === "viewer"
          ? tr("Viewer")
          : role === "none"
            ? tr("Not a member")
            : role;
  return (
    <section
      aria-label={tr("Group")}
      className="flex flex-wrap items-end justify-between gap-3 rounded-card border border-border bg-surface p-4"
      data-testid="finances-group-bar"
    >
      <div className="flex min-w-0 flex-col gap-1">
        <Link
          href={`/panel/${encodeURIComponent(moduleKey)}`}
          className="w-fit text-xs font-semibold text-accent hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          data-testid="finances-back-to-groups"
        >
          ← {tr("Groups")}
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="min-w-0 break-words text-base font-bold">{groupName}</h2>
          <span className="text-xs text-muted-foreground">{roleLabel}</span>
        </div>
      </div>
      {showBankFilter && banks.length > 1 ? (
        <FinancesBankAccountFilter
          label={tr("Bank account")}
          allLabel={tr("All bank accounts")}
          banks={banks}
          selectedId={selectedBankId}
          basePath={basePath}
          accountId={accountId}
          query={query}
        />
      ) : null}
    </section>
  );
}
