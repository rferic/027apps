import { notFound } from "next/navigation";
import { FocusRefresh } from "@/components/app/owe-no/focus-refresh";
import { OweGroupHeader, OweGroupTabs } from "@/components/app/owe-no/group-header";
import {
  MembersPanel,
  type MemberIdentity,
  type MemberRow,
  type MembersLabels,
} from "@/components/app/owe-no/members-panel";
import {
  addMemberAction,
  blockMemberAction,
  leaveGroupAction,
  linkMemberAction,
  revokeMemberAction,
  unblockMemberAction,
} from "@/app/app/owe-no/actions";import {
  balanceTone,
  formatMemberCount,
  memberBalanceLabel,
} from "@/lib/app/format";
import { loadOweGroupMembers, loadOweIdentities } from "@/lib/app/owe-no";
import { requireAppSession } from "@/lib/app/session";
import { pwaTranslator } from "@/lib/pwa/i18n";
import { requestLocale } from "@/lib/request-locale";
import type { Locale } from "@027apps/i18n/types.js";
import type { MemberView } from "@027apps/owe-no/domain/service.js";
import type { Translator } from "@/lib/app/types";

/** Reads the session, the locale, the group and its members per request. */
export const instant = false;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface MembersPageProps {
  params: Promise<{ id: string }>;
}

function memberStatus(member: MemberView, tr: Translator): string {
  if (member.blocked) return tr("Blocked");
  if (member.state === "invited") return tr("Invite pending");
  if (member.state === "left") return tr("Left");
  if (member.user_id === null) return tr("No account");
  return tr("Active");
}

/** Linking needs a name without an account, on a row the creator manages. */
function mayLink(manages: boolean, hasAccount: boolean, blocked: boolean): boolean {
  if (!manages || hasAccount) return false;
  return !blocked;
}

/** Blocking needs a registered account, active and with nothing pending. */
function mayBlock(manages: boolean, hasAccount: boolean, active: boolean, amount: number): boolean {
  if (!manages || !hasAccount || !active) return false;
  return amount === 0;
}

/** Removing needs no block and either a zero balance or an account to detach. */
function mayRevoke(
  manages: boolean,
  holder: { blocked: boolean; removable: boolean; amount: number; hasAccount: boolean },
): boolean {
  if (!manages || holder.blocked || !holder.removable) return false;
  return holder.amount === 0 || holder.hasAccount;
}

/**
 * The flags of one row: who may manage it and which actions the sheet offers.
 * Split out of the rows mapper so each rule reads on its own.
 */
function memberFlags(member: MemberView, amount: number, isCreator: boolean, isViewer: boolean) {
  const invited = member.state === "invited";
  const active = member.state === "active";
  const hasAccount = member.user_id !== null;
  const manages = isCreator && !isViewer && (member.blocked || member.state !== "removed");
  return {
    invited,
    hasAccount,
    canManage: manages,
    canLink: mayLink(manages, hasAccount, member.blocked),
    canBlock: mayBlock(manages, hasAccount, active, amount),
    canRevoke: mayRevoke(manages, {
      blocked: member.blocked,
      removable: invited || active,
      amount,
      hasAccount,
    }),
  };
}

function memberRows({
  members,
  balances,
  creatorId,
  viewerUserId,
  currency,
  locale,
  tr,
}: {
  members: readonly MemberView[];
  balances: ReadonlyMap<string, number>;
  creatorId: string | null;
  viewerUserId: string;
  currency: string;
  locale: Locale;
  tr: Translator;
}): MemberRow[] {
  const viewerMemberId = members.find((member) => member.user_id === viewerUserId)?.id ?? null;
  const isCreator = creatorId === viewerUserId;
  return members.map((member) => {
    const amount = balances.get(member.id) ?? 0;
    const isViewer = member.id === viewerMemberId;
    const status = memberStatus(member, tr);
    const flags = memberFlags(member, amount, isCreator, isViewer);
    return {
      id: member.id,
      name: `${member.display_name}${isViewer ? ` · ${tr("You")}` : ""}`,
      // The email goes under the name, as in the app; a member without one
      // shows its state instead, so the row always has a second line.
      subtitle: member.email ? `${member.email} · ${status}` : status,
      balance: memberBalanceLabel({
        name: member.display_name,
        amountMinor: amount,
        isViewer,
        currency,
        locale,
        tr,
      }),
      balanceMinor: amount,
      tone: balanceTone(amount),
      blocked: member.blocked,
      ...flags,
    };
  });
}

/**
 * Members of one group: every row names the person, the account email under
 * it and their balance. The creator can invite an account, add a name without
 * one, and revoke access; revoking never removes the expenses that person
 * paid or owes.
 */
export default async function OweNoMembersPage({ params }: MembersPageProps) {
  // Resolve the request first: `requireAppSession` waits for `connection()`.
  const user = await requireAppSession();
  const [{ id }, locale] = await Promise.all([params, requestLocale()]);
  if (!UUID.test(id)) notFound();

  const loaded = await loadOweGroupMembers(user.id, id);
  if (!loaded) notFound();

  const tr = pwaTranslator(locale);
  const isCreator = loaded.group.created_by === user.id;
  const identities: MemberIdentity[] = isCreator
    ? (await loadOweIdentities(user.id, id)).map((identity) => ({
        id: identity.id,
        display_name: identity.display_name,
        email: identity.email,
      }))
    : [];

  const labels: MembersLabels = {
    addPerson: tr("Add person"),
    addTitle: tr("Add person"),
    inviteAccount: tr("Invite an account"),
    searchAccounts: tr("Search accounts"),
    noResults: tr("No results."),
    addName: tr("Add a name without an account"),
    name: tr("Name"),
    save: tr("Add"),
    cancel: tr("Cancel"),
    close: tr("Close"),
    manage: tr("Manage member"),
    revoke: tr("Revoke access"),
    revokeTitle: tr("Remove from group"),
    cancelInvitation: tr("Cancel invitation"),
    keepExpenses: tr("They keep their expenses; only their access ends."),
    keepBalance: tr(
      "They keep their balance in the group as a person without an account.",
    ),
    settleFirst: tr("Settle their balance first."),
    block: tr("Block account"),
    blockTitle: tr("Block account"),
    blockNote: tr("They cannot be invited again, and you can unblock them later."),
    unblock: tr("Unblock account"),
    link: tr("Link to an account"),
    linkTitle: tr("Link to an account"),
    linkNote: tr("The balance and the history stay with that account."),
    leave: tr("Leave group"),
    leaveTitle: tr("Leave group"),
    leaveNote: tr("Your expenses stay in the group. You can only leave with a zero balance."),
    noOtherAccount: tr("Add another account before leaving."),
    already: tr("That account is already a member."),
    failed: tr("Something went wrong. Try again."),
    blocked: tr("That account is blocked in this group."),
    last: tr("A group needs at least one active member."),
  };

  const viewer = loaded.members.find((member) => member.user_id === user.id) ?? null;

  return (
    <div className="app-page app-owe">
      <FocusRefresh />
      <OweGroupHeader
        groupId={loaded.group.id}
        name={loaded.group.name}
        sub={`${formatMemberCount(loaded.group.members, tr)} · ${loaded.group.currency}`}
        backHref={`/app/owe-no/${loaded.group.id}`}
        backLabel={tr("Back")}
        settingsLabel={tr("Group settings")}
      />

      <OweGroupTabs
        groupId={loaded.group.id}
        current="members"
        labels={{
          sections: tr("Group sections"),
          activity: tr("Activity"),
          balances: tr("Balances"),
          members: tr("Members"),
          summary: tr("Summary"),
        }}
      />

      <MembersPanel
        groupId={loaded.group.id}
        isCreator={isCreator}
        canLeave={viewer !== null}
        rows={memberRows({
          members: loaded.members,
          balances: loaded.balances,
          creatorId: loaded.group.created_by,
          viewerUserId: user.id,
          currency: loaded.group.currency,
          locale,
          tr,
        })}
        identities={identities}
        labels={labels}
        addMember={addMemberAction}
        revokeMember={revokeMemberAction}
        blockMember={blockMemberAction}
        unblockMember={unblockMemberAction}
        linkMember={linkMemberAction}
        leaveGroup={leaveGroupAction}
      />
    </div>
  );
}
