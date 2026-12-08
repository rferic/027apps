import Link from "next/link";
import { notFound } from "next/navigation";
import { BalanceList, type BalanceRow } from "@/components/app/owe-no/balance-list";
import { LiveRefresh } from "@/components/app/live-refresh";
import { OweGroupHeader, OweGroupTabs } from "@/components/app/owe-no/group-header";
import {
  MovementSection,
  type MovementSectionLabels,
} from "@/components/app/owe-no/movement-section";
import { SettlementPanel, type SettlementTransferView } from "@/components/app/owe-no/settlement-panel";
import {
  SummaryReportPanel,
  type SummaryLabels,
} from "@/components/app/owe-no/summary-report";
import {
  balanceTone,
  formatMemberCount,
  formatMoney,
  memberBalanceLabel,
  ownBalanceLabel,
  todayISO,
} from "@/lib/app/format";
import {
  loadOweCategories,
  loadOweGroupDetail,
  loadOweMonthTotal,
  loadOweSettlement,
  loadOweSummary,
  type OweGroupDetail,
  type OweGroupSummaryView,
} from "@/lib/app/owe-no";
import { summaryReport, type SummaryReport } from "@/lib/app/owe-summary";
import { movementRows, type MovementRow } from "@/lib/app/owe-no-movements";
import { loadLiveUpdatesEnabled } from "@/lib/app/live-updates";
import {
  defaultPayerId,
  eligibleMembers,
  type OweFormMember,
} from "@/lib/app/owe-no-form";
import { requireAppSession } from "@/lib/app/session";
import {
  createCategoryForExpenseAction,
  loadMoreMovementsAction,
} from "@/app/app/owe-no/actions";
import type { Translator } from "@/lib/app/types";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";

/** Reads the session, the locale and one group per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface GroupPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[]; new?: string | string[] }>;
}

function Chevron() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

type OweTab = "activity" | "balances" | "summary";

function currentTab(query: { tab?: string | string[] }): OweTab {
  if (query.tab === "balances") return "balances";
  if (query.tab === "summary") return "summary";
  return "activity";
}

/** The first value of a repeated query parameter, as Next sends it. */
function firstValue(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** The activity header's month total, already worded; null when it says nothing. */
function monthTotalLabel(
  total: number | null,
  movements: readonly MovementRow[],
  money: { currency: string; locale: Locale },
  tr: Translator,
): string | null {
  if (total === null || movements.length === 0) return null;
  return tr("This month: {amount}", {
    amount: formatMoney(total, money.currency, money.locale),
  });
}

/** The hero's pending line, worded like the app: settled, one, or N transfers. */
function pendingTransfersLabel(count: number, tr: Translator): string {
  if (count === 0) return tr("All settled");
  if (count === 1) return tr("1 pending payment");
  return tr("{count} pending transfers", { count });
}

/** The plan as the client paints it: names and money already resolved. */
function settlementTransfers(
  plan: Awaited<ReturnType<typeof loadOweSettlement>> | null,
  detail: OweGroupDetail,
  locale: Locale,
): SettlementTransferView[] {
  if (!plan) return [];
  const nameById = new Map(
    detail.members.map((member) => [member.id, member.display_name] as const),
  );
  return plan.transfers.map((transfer) => ({
    from: transfer.from,
    to: transfer.to,
    fromName: nameById.get(transfer.from) ?? "",
    toName: nameById.get(transfer.to) ?? "",
    amountMinor: transfer.amount_minor,
    amountLabel: formatMoney(transfer.amount_minor, detail.group.currency, locale),
  }));
}

function planExact(plan: Awaited<ReturnType<typeof loadOweSettlement>> | null): boolean {
  return plan?.exact ?? true;
}

function balanceRows(
  detail: OweGroupDetail,
  viewerMemberId: string | null,
  locale: Locale,
  tr: Translator,
): BalanceRow[] {
  return detail.members.map((member) => {
    const amount = detail.balances.get(member.id) ?? 0;
    return {
      id: member.id,
      name: member.display_name,
      label: memberBalanceLabel({
        name: member.display_name,
        amountMinor: amount,
        isViewer: member.id === viewerMemberId,
        currency: detail.group.currency,
        locale,
        tr,
      }),
      tone: balanceTone(amount),
    };
  });
}

/** Reads only what the open tab needs, so the other tabs pay no extra queries. */
async function loadOweTabData(userId: string, groupId: string, tab: OweTab) {
  const [categories, liveEnabled, settlement, monthTotal, summaryView] = await Promise.all([
    loadOweCategories(userId, groupId),
    loadLiveUpdatesEnabled(),
    tab === "balances" || tab === "summary"
      ? loadOweSettlement(userId, groupId)
      : null,
    // The activity header's month total, from the server's summary: a page of
    // movements would leave a big group's month short.
    tab === "activity" ? loadOweMonthTotal(userId, groupId) : null,
    // The summary tab reads the server's aggregate, never a page of movements.
    tab === "summary" ? loadOweSummary(userId, groupId) : null,
  ]);
  if (tab === "summary" && !summaryView) notFound();
  return { categories, liveEnabled, settlement, monthTotal, summaryView };
}

interface GroupTabBodyProps {
  tab: OweTab;
  detail: OweGroupDetail;
  viewerMemberId: string | null;
  locale: Locale;
  tr: Translator;
  userId: string;
  settlement: Awaited<ReturnType<typeof loadOweSettlement>> | null;
  transfers: SettlementTransferView[];
  paymentMembers: Array<{ id: string; displayName: string }>;
  formMembers: OweFormMember[];
  currentMemberId: string | null;
  categories: Awaited<ReturnType<typeof loadOweCategories>>;
  movements: MovementRow[];
  movementsKey: string;
  monthTotal: number | null;
  openExpense: boolean;
  labels: MovementSectionLabels;
  summary: SummaryReport | null;
  summaryView: OweGroupSummaryView | null;
  summaryLabels: SummaryLabels;
}

/** The pane the open tab paints: balances, the summary or the activity. */
function GroupTabBody({
  tab,
  detail,
  viewerMemberId,
  locale,
  tr,
  userId,
  settlement,
  transfers,
  paymentMembers,
  formMembers,
  currentMemberId,
  categories,
  movements,
  movementsKey,
  monthTotal,
  openExpense,
  labels,
  summary,
  summaryView,
  summaryLabels,
}: GroupTabBodyProps) {
  if (tab === "balances") {
    return (
      <>
        <BalanceList rows={balanceRows(detail, viewerMemberId, locale, tr)} />
        <SettlementPanel
          groupId={detail.group.id}
          transfers={transfers}
          exact={planExact(settlement)}
          currentMemberId={viewerMemberId}
          isCreator={detail.group.created_by === userId}
          members={paymentMembers}
          currency={detail.group.currency}
          today={todayISO()}
          labels={{
            title: tr("Settlement plan"),
            simplified: tr("Simplified plan"),
            allSettled: tr("All settled"),
            registerPayment: tr("Register payment"),
            settleAll: tr("Settle every balance"),
            settleAllBody: tr("{count} payments will be recorded for a total of {amount}.", {
              count: transfers.length,
              amount: formatMoney(
                transfers.reduce((total, transfer) => total + transfer.amountMinor, 0),
                detail.group.currency,
                locale,
              ),
            }),
            settle: tr("Settle up"),
            description: tr("Settle up"),
            failed: tr("Something went wrong. Try again."),
            planChanged: tr("The settlement plan changed. Review it and confirm again."),
            payment: {
              title: tr("Register payment"),
              whoPays: tr("Who pays whom"),
              whoReceives: tr("Who receives"),
              amount: tr("Amount"),
              date: tr("Date"),
              save: tr("Save"),
              cancel: tr("Cancel"),
              failed: tr("Save failed"),
              idempotencyConflict: tr(
                "That save conflicts with an earlier attempt. Close the form and try again.",
              ),
            },
          }}
        />
      </>
    );
  }

  if (tab === "summary" && summary && summaryView) {
    return (
      <SummaryReportPanel
        report={summary}
        pendingLabel={pendingTransfersLabel(summaryView.settlementCount, tr)}
        pendingSettled={summaryView.settlementCount === 0}
        labels={summaryLabels}
      />
    );
  }

  return (
    <MovementSection
      key={movementsKey}
      groupId={detail.group.id}
      currency={detail.group.currency}
      locale={locale}
      currentMemberId={currentMemberId}
      members={formMembers.map((member) => ({
        id: member.id,
        displayName: member.displayName,
      }))}
      paymentMembers={paymentMembers}
      categories={categories.map((category) => ({
        id: category.id,
        name: category.name,
        archived: category.archived,
      }))}
      movements={movements}
      hasMore={detail.movementsHasMore}
      monthTotal={monthTotalLabel(
        monthTotal,
        movements,
        { currency: detail.group.currency, locale },
        tr,
      )}
      openOnLoad={openExpense}
      defaultDate={todayISO()}
      labels={labels}
      createCategory={createCategoryForExpenseAction}
      loadMore={loadMoreMovementsAction}
    />
  );
}

/**
 * One OweNo group: the balance strip and the four tabs. It is server-rendered;
 * the browser only revalidates on focus and when the live channel signals a
 * change, and never over a websocket or with a Supabase client.
 */
export default async function OweNoGroupPage({ params, searchParams }: GroupPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, query, locale] = await Promise.all([params, searchParams, requestLocale()]);
  if (!UUID.test(id)) notFound();

  const detail = await loadOweGroupDetail(user.id, id);
  if (!detail) notFound();

  const tr = pwaTranslator(locale);
  const tab = currentTab(query);
  // "Add expense" from Inicio lands on the group with its form already open.
  const openExpense = firstValue(query.new) === "expense";
  const { categories, liveEnabled, settlement, monthTotal, summaryView } =
    await loadOweTabData(user.id, id, tab);

  const viewer = detail.members.find((member) => member.user_id === user.id) ?? null;
  const viewerMemberId = viewer?.id ?? null;

  const formMembers: OweFormMember[] = eligibleMembers(
    detail.members.map((member) => ({
      id: member.id,
      displayName: member.display_name,
      userId: member.user_id,
      state: member.state,
    })),
  );
  const currentMemberId = defaultPayerId(formMembers, user.id);
  const paymentMembers = detail.members
    .filter((member) => member.state === "active")
    .map((member) => ({ id: member.id, displayName: member.display_name }));

  const transfers = settlementTransfers(settlement, detail, locale);

  const summary = summaryView
    ? summaryReport({
        summary: summaryView.summary,
        balances: detail.balances,
        currency: detail.group.currency,
        locale,
        tr,
      })
    : null;
  const summaryLabels: SummaryLabels = {
    sections: tr("Summary"),
    thisMonth: tr("This month"),
    vsLastMonth: tr("vs last month"),
    firstMonth: tr("First month"),
    categories: tr("Categories"),
    people: tr("People"),
    evolution: tr("Evolution"),
    allHistory: tr("All history"),
    noMovements: tr("No movements yet."),
    paid: tr("Paid"),
    consumed: tr("Consumed"),
  };

  const paymentLabels = {
    title: tr("Edit payment"),
    whoPays: tr("Who pays whom"),
    whoReceives: tr("Who receives"),
    amount: tr("Amount"),
    date: tr("Date"),
    save: tr("Save"),
    cancel: tr("Cancel"),
    failed: tr("Save failed"),
    idempotencyConflict: tr("That save conflicts with an earlier attempt. Close the form and try again."),
  };

  const labels: MovementSectionLabels = {
    addExpense: tr("Add expense"),
    editExpense: tr("Edit expense"),
    description: tr("Description"),
    amount: tr("Amount"),
    date: tr("Date"),
    paidBy: tr("Paid by"),
    members: tr("Members"),
    split: tr("Equal or exact split"),
    splitEqually: tr("Split equally"),
    exactAmounts: tr("Exact amounts"),
    save: tr("Save expense"),
    cancel: tr("Cancel"),
    failed: tr("Save failed"),
    idempotencyConflict: tr("That save conflicts with an earlier attempt. Close the form and try again."),
    edit: tr("Edit"),
    noMovements: tr("No movements yet."),
    close: tr("Close"),
    loadMore: tr("Load more"),
    search: tr("Search"),
    category: tr("Category"),
    noCategory: tr("No category"),
    searchCategories: tr("Category search"),
    newCategory: tr("New category"),
    createCategory: tr("Create category"),
    categoryExists: tr("That category already exists."),
    categoryFailed: tr("Could not create the category. Try again."),
    payment: paymentLabels,
    deletion: {
      delete: tr("Delete"),
      title: tr("Delete movement"),
      note: tr("This movement leaves the history and the balances."),
      cancel: tr("Cancel"),
      failed: tr("Something went wrong. Try again."),
    },
    emoji: {
      insert: tr("Insert emoji"),
      home: tr("Home & cleaning"),
      kitchen: tr("Kitchen & shopping"),
      family: tr("Family & pets"),
      papers: tr("Papers & money"),
      health: tr("Health & sport"),
      travel: tr("Travel & fun"),
    },
  };

  const tone = balanceTone(detail.group.balanceMinor);
  const movements = movementRows(detail, user.id, locale, tr);
  // Remounts the activity when the server's first slice changes, so a refresh
  // drops any appended page and never shows a row twice.
  const movementsKey = `${movements.map((movement) => movement.id).join(",")}|${detail.movementsHasMore}`;

  return (
    <div className="app-page app-owe">
      <LiveRefresh enabled={liveEnabled} screen="owe-no" id={detail.group.id} />

      <OweGroupHeader
        groupId={detail.group.id}
        name={detail.group.name}
        sub={`${formatMemberCount(detail.group.members, tr)} · ${detail.group.currency}`}
        backHref="/app/owe-no"
        backLabel={tr("Back")}
        settingsLabel={tr("Group settings")}
      />

      <Link
        className="app-balance-strip"
        href={`/app/owe-no/${detail.group.id}?tab=balances`}
      >
        <span className={`app-balance app-balance--${tone}`}>
          {ownBalanceLabel(detail.group.balanceMinor, detail.group.currency, locale, tr)}
        </span>
        <Chevron />
      </Link>

      <OweGroupTabs
        groupId={detail.group.id}
        current={tab}
        labels={{
          sections: tr("Group sections"),
          activity: tr("Activity"),
          balances: tr("Balances"),
          members: tr("Members"),
          summary: tr("Summary"),
        }}
      />

      <GroupTabBody
        tab={tab}
        detail={detail}
        viewerMemberId={viewerMemberId}
        locale={locale}
        tr={tr}
        userId={user.id}
        settlement={settlement}
        transfers={transfers}
        paymentMembers={paymentMembers}
        formMembers={formMembers}
        currentMemberId={currentMemberId}
        categories={categories}
        movements={movements}
        movementsKey={movementsKey}
        monthTotal={monthTotal}
        openExpense={openExpense}
        labels={labels}
        summary={summary}
        summaryView={summaryView}
        summaryLabels={summaryLabels}
      />
    </div>
  );
}
