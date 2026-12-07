import Link from "next/link";
import { notFound } from "next/navigation";
import { BalanceList, type BalanceRow } from "@/components/app/owe-no/balance-list";
import { LiveRefresh } from "@/components/app/live-refresh";
import { OweGroupHeader, OweGroupTabs } from "@/components/app/owe-no/group-header";
import {
  MovementSection,
  type MovementRow,
  type MovementSectionLabels,
} from "@/components/app/owe-no/movement-section";
import {
  amountInputValue,
  balanceTone,
  formatCalendarDate,
  formatMemberCount,
  formatMoney,
  memberBalanceLabel,
  ownBalanceLabel,
  todayISO,
} from "@/lib/app/format";
import { loadOweCategories, loadOweGroupDetail, type OweGroupDetail } from "@/lib/app/owe-no";
import { loadLiveUpdatesEnabled } from "@/lib/app/live-updates";
import {
  defaultPayerId,
  eligibleMembers,
  isEqualSplit,
  type OweFormMember,
} from "@/lib/app/owe-no-form";
import { requireAppSession } from "@/lib/app/session";
import { createCategoryForExpenseAction } from "@/app/app/owe-no/actions";
import type { Translator } from "@/lib/app/types";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";

/** Reads the session, the locale and one group per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface GroupPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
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

function movementRows(
  detail: OweGroupDetail,
  userId: string,
  locale: Locale,
  tr: Translator,
): MovementRow[] {
  const nameById = new Map(detail.members.map((member) => [member.id, member.display_name] as const));
  return detail.movements.map((movement) => {
    // An exact split (an import, typically) must be prefilled and preserved;
    // only a split that already matches the server's equal rule opens in equal
    // mode, because sending no amounts would reproduce it byte for byte.
    const equal = isEqualSplit(movement.amount_minor, movement.shares);
    const exactAmounts = equal
      ? {}
      : Object.fromEntries(
          movement.shares.map((share) => [
            share.memberId,
            amountInputValue(share.amount_minor, locale),
          ]),
        );
    return {
      id: movement.id,
      kind: movement.kind,
      description: movement.description,
      amountLabel: formatMoney(movement.amount_minor, movement.currency, locale),
      dateLabel: formatCalendarDate(movement.occurred_on, locale),
      payerLabel: tr("Paid by {name}", { name: nameById.get(movement.paid_by) ?? "" }),
      editable:
        movement.kind === "expense" &&
        (movement.created_by === userId || detail.group.created_by === userId),
      amountInput: amountInputValue(movement.amount_minor, locale),
      occurredOn: movement.occurred_on,
      paidById: movement.paid_by,
      participantIds: movement.shares.map((share) => share.memberId),
      split: equal ? ("equal" as const) : ("exact" as const),
      exactAmounts,
      categoryId: movement.category_id,
    };
  });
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

/**
 * One OweNo group: the balance strip, the activity (movements plus the expense
 * sheet) and the per-member balances. It is server-rendered; the browser only
 * revalidates on focus and when the live channel signals a change, and never
 * over a websocket or with a Supabase client.
 */
export default async function OweNoGroupPage({ params, searchParams }: GroupPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, query, locale] = await Promise.all([params, searchParams, requestLocale()]);
  if (!UUID.test(id)) notFound();

  const detail = await loadOweGroupDetail(user.id, id);
  if (!detail) notFound();
  const [categories, liveEnabled] = await Promise.all([
    loadOweCategories(user.id, id),
    loadLiveUpdatesEnabled(),
  ]);

  const tr = pwaTranslator(locale);
  const tab = query.tab === "balances" ? "balances" : "activity";
  const viewer = detail.members.find((member) => member.user_id === user.id) ?? null;

  const formMembers: OweFormMember[] = eligibleMembers(
    detail.members.map((member) => ({
      id: member.id,
      displayName: member.display_name,
      userId: member.user_id,
      state: member.state,
    })),
  );
  const currentMemberId = defaultPayerId(formMembers, user.id);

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
    edit: tr("Edit"),
    noMovements: tr("No movements yet."),
    close: tr("Close"),
    category: tr("Category"),
    noCategory: tr("No category"),
    searchCategories: tr("Category search"),
    newCategory: tr("New category"),
    createCategory: tr("Create category"),
    categoryExists: tr("That category already exists."),
    categoryFailed: tr("Could not create the category. Try again."),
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
        }}
      />

      {tab === "balances" ? (
        <BalanceList rows={balanceRows(detail, viewer?.id ?? null, locale, tr)} />
      ) : (
        <MovementSection
          groupId={detail.group.id}
          currency={detail.group.currency}
          locale={locale}
          currentMemberId={currentMemberId}
          members={formMembers.map((member) => ({
            id: member.id,
            displayName: member.displayName,
          }))}
          categories={categories.map((category) => ({
            id: category.id,
            name: category.name,
            archived: category.archived,
          }))}
          movements={movementRows(detail, user.id, locale, tr)}
          defaultDate={todayISO()}
          labels={labels}
          createCategory={createCategoryForExpenseAction}
        />
      )}
    </div>
  );
}
